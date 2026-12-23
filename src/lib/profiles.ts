import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { commitRecords, markLedgerVerified, withLedgerWrite } from './ledger-commit';
import { boundedBackupText, MAX_BACKUP_BYTES } from './backup-bounds';

/** تعتمد وحدتا التشفير والتخزين على تعريفات المساحات. نحمّلهما عند تنفيذ العملية فقط. */
async function readProfileText(raw: string): Promise<string> {
  const { decryptText, isEncryptedPayload } = await import('./guarded-crypt');
  return isEncryptedPayload(raw) ? decryptText(raw) : raw;
}

/**
 * طبقتان على نفس الجهاز:
 *  - «مستخدم» (حساب) مجرد فهرس أسماء — لا يخزّن أي بيانات بنفسه.
 *  - «مساحة» داخل المستخدم = شخصية قديمة بنفس مفاتيحها المعزولة تماماً
 *    (`mahfazati.profile.<id>.db.v2` + مفاتيح الاسترجاع/النسخ/الإنقاذ).
 *
 * العزل مقصود: كل مساحة قاعدة بيانات مستقلة مشفّرة بمفتاح الجهاز، وحذف مساحة
 * يمحو كل مفاتيحها السبعة، فلا يمكن قراءة بقاياها من مساحة أخرى.
 *
 * الترحيل كسول ولا يرمي أبداً: إن وُجدت مساحات بلا فهرس مستخدمين، يُنشأ
 * «المستخدم الافتراضي» (u-default) ويُنسب إليه كل الملفات القديمة.
 */

/** مستخدم (حساب) — طبقة فهرسة فقط */
export interface UserMeta {
  id: string;
  name: string;
  createdAt: string;
  /**
   * مدير الجهاز: أول مستخدم أُنشئ على هذا الجهاز فقط.
   * اختياري كي تبقى السجلات القديمة مقروءة — الترحيل الكسول يضع العلم على الأقدم.
   */
  isAdmin?: boolean;
}

export interface ProfileMeta {
  id: string;
  name: string;
  createdAt: string;
  /** لقطة تصغيرية لآخر استخدام — للفرز في منتقي المساحات */
  lastUsedAt: string;
  /** المستخدم المالك — السجلات القديمة تُنسب للمستخدم الافتراضي عند القراءة */
  userId: string;
}

/** حزمة تصدير/استيراد مستخدم كامل بكل مساحاته (‎.mfz) */
export interface UserBundle {
  kind: 'mahfazati-user';
  version: 1;
  user: { id: string; name: string };
  exportedAt: string;
  spaces: Array<{ id: string; name: string; db: unknown }>;
}

export const PROFILES_KEY = 'mahfazati.profiles.v1';
export const ACTIVE_PROFILE_KEY = 'mahfazati.profile.active.v1';
/** فهرس المستخدمين — قائمة أسماء فقط، لا بيانات */
export const USERS_KEY = 'mahfazati.users.v1';
/**
 * علم «بوابة المستخدمين مطلوبة» — يُرفع بتسجيل الخروج ويُمسح بعد اختيار مستخدم.
 * مفتاح صغير مستقل تماماً عن بيانات المساحات: تسجيل الخروج لا يمحو شيئاً.
 */
export const USER_GATE_KEY = 'mahfazati.users.gate.v1';
/** معرّف المستخدم الافتراضي المولَّد بالترحيل الكسول */
export const DEFAULT_USER_ID = 'u-default';
/** المفتاح القديم للمستخدم الواحد — يُقرأ فقط لاستخراج الاسم عند الترحيل */
const LEGACY_KEY = 'mahfazati.db.v1';

/** بادئة مفاتيح بيانات المساحة الواحدة — يكملها storage.ts بكل مفاتيح قاعدة البيانات */
export const PROFILE_DATA_PREFIX = 'mahfazati.profile.';

/** كل مفاتيح مساحة واحدة — تُمسح معاً عند حذف المساحة */
export const SPACE_KEY_SUFFIXES = [
  'db.v2',
  'recovery.v1',
  'db.backups.v1',
  'db.rescue.v1',
  'db.pre-restore.v1',
  'migration.v2',
  'db.pre-migration.v1',
  'ledger.pre-migration.v1',
  'pre-ledger.v1',
] as const;

/** حدود الأسماء — تمنع أسماء ملفات/مستخدمين مفتعَلة ضخمة */
const MAX_NAME_LENGTH = 60;
/** سقف مفاتيح المساحة الواحدة عند الاستيراد — حماية من حزمة ضخمة */
const MAX_BUNDLE_SPACES = 50;
/** سقف طول نص الحزمة المقروء — يمنع تحليل ملفات خبيثة عملاقة */
const MAX_BUNDLE_CHARS = 32_000_000;

export function profileDataKey(profileId: string, baseKey: string): string {
  return `${PROFILE_DATA_PREFIX}${profileId}.${baseKey}`;
}

function nowISO(): string {
  return new Date().toISOString();
}

/**
 * شكل وحدة `expo-crypto` عند وجود `randomUUID` (موجود في الإنتاج، وغائب في
 * الـ mock المستعمل بالاختبارات). نُعلنه بدل `any` كي يبقى الملف صارم الأنواع.
 */
type CryptoWithUuid = typeof Crypto & { randomUUID?: () => unknown };

/** طول مقطع المعرّف بالبايت (16 بايت = 32 حرفاً hex) */
const ID_RANDOM_BYTES = 16;
/** صيغة مقطع المعرّف: hex صغير فقط بطول 32 (نفس شكل UUID v4 بلا فواصل) */
const ID_SEGMENT_RE = /^[0-9a-f]{32}$/;

/**
 * مقطع معرّف عشوائي **آمن تشفيرياً** — لا `Math.random` في هذا الملف إطلاقاً.
 *
 * المسار الإنتاجي: `Crypto.randomUUID()` (UUID v4 من مولّد عشوائي أصلي آمن)، ثم
 * نحذف الفواصل ونصغّر الحروف كي تتّحد صيغة المقطعين في كل المسارات.
 * المسار الاحتياطي (بيئة لا تعرّف `randomUUID` — الـ mock في Jest مثلاً):
 * ١٦ بايت من `Crypto.getRandomBytesAsync` ثم ترميزها hex. هذا احتياطي عشوائي
 * تشفيرياً أيضاً، وليس مولّداً ضعيفاً: الاحتياط يخصّ توفّر الدالة لا جودة العشوائية.
 */
async function randomIdSegment(): Promise<string> {
  const uuid = (Crypto as CryptoWithUuid).randomUUID;
  if (typeof uuid === 'function') {
    try {
      const value = uuid.call(Crypto);
      if (typeof value === 'string') {
        const hex = value.replace(/-/g, '').toLowerCase();
        // أي قيمة غير مطابقة للصيغة لا تُستعمل — نسقط للاحتياط بدل معرّف مشوّه
        if (ID_SEGMENT_RE.test(hex)) return hex;
      }
    } catch {
      // فشل المولّد الأصلي لا يُسقط العملية: الاحتياط أدناه آمن بنفس الدرجة
    }
  }
  const bytes = await Crypto.getRandomBytesAsync(ID_RANDOM_BYTES);
  let hex = '';
  for (let i = 0; i < ID_RANDOM_BYTES; i += 1) {
    hex += (bytes[i] ?? 0).toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * معرّف مساحة جديد: بادئة مقروءة `p-` + ١٦ بايت عشوائية (32 hex).
 * الصيغة ثابتة وقابلة للتشخيص في السجلات، والتصادم مستبعد عملياً (2^128).
 */
async function newProfileId(): Promise<string> {
  return `p-${await randomIdSegment()}`;
}

/** معرّف مستخدم جديد: بادئة مقروءة `u-` + نفس شكل المقطع العشوائي */
async function newUserId(): Promise<string> {
  return `u-${await randomIdSegment()}`;
}

/** اسم عرض منظّف — بلا فواصل أسطر ولا أطوال خيالية */
function boundedName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  // Intentional sanitization: profile names must not carry control characters.
  // eslint-disable-next-line no-control-regex -- the control range is the security boundary being removed
  const clean = raw.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return fallback;
  return clean.slice(0, MAX_NAME_LENGTH);
}

/** معرّف آمن من حزمة خارجية — لا يقبل حقن رموز مسار أو أطوالاً ضخمة */
function boundedId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.trim();
  if (!clean || clean.length > 64) return null;
  if (!/^[A-Za-z0-9._:-]+$/.test(clean)) return null;
  if (clean.includes('..')) return null;
  return clean;
}

/* ==================== قراءة/كتابة فهرس المستخدمين ==================== */

async function readUsers(strict = false): Promise<UserMeta[]> {
  try {
    const raw = await AsyncStorage.getItem(USERS_KEY);
    if (raw === null || (!strict && !raw)) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      if (strict) throw new Error('users-index-invalid');
      return [];
    }
    const seen = new Set<string>();
    const out: UserMeta[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') {
        if (strict) throw new Error('users-index-invalid');
        continue;
      }
      const id = boundedId((item as { id?: unknown }).id);
      if (!id) {
        if (strict) throw new Error('users-index-invalid');
        continue;
      }
      if (seen.has(id)) {
        if (strict) throw new Error('users-index-invalid');
        continue;
      }
      seen.add(id);
      const record = item as { name?: unknown; createdAt?: unknown; isAdmin?: unknown };
      out.push({
        id,
        name: boundedName(record.name, 'User'),
        createdAt:
          typeof record.createdAt === 'string' && record.createdAt ? record.createdAt : nowISO(),
        // العلم لا يُقرأ إلا صريحاً true — أي شكل آخر يعني «ليس مديراً»
        ...(record.isAdmin === true ? { isAdmin: true } : {}),
      });
    }
    return out;
  } catch (error) {
    if (strict) throw error;
    return [];
  }
}

async function writeUsers(users: UserMeta[]): Promise<void> {
  await AsyncStorage.setItem(USERS_KEY, JSON.stringify(users));
}

/* ==================== قراءة/كتابة فهرس المساحات ==================== */

/**
 * قراءة متسامحة مع السجلات القديمة: أي مساحة بلا `userId` صالح تُنسب
 * للمستخدم الافتراضي، فلا تنكسر `boot.ts`/`store.tsx` القديمة.
 */
export async function listProfiles(): Promise<ProfileMeta[]> {
  return readProfiles(false);
}

async function readProfiles(strict: boolean): Promise<ProfileMeta[]> {
  try {
    const raw = await AsyncStorage.getItem(PROFILES_KEY);
    if (raw === null) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) throw Error('profiles-index-invalid');
    const out: ProfileMeta[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const p = item as {
        id?: unknown;
        name?: unknown;
        createdAt?: unknown;
        lastUsedAt?: unknown;
        userId?: unknown;
      };
      if (typeof p.id !== 'string' || typeof p.name !== 'string') continue;
      const createdAt = String(p.createdAt ?? nowISO());
      out.push({
        id: String(p.id),
        name: String(p.name),
        createdAt,
        lastUsedAt: String(p.lastUsedAt ?? createdAt),
        userId: boundedId(p.userId) ?? DEFAULT_USER_ID,
      });
    }
    if (strict && (out.length !== parsed.length || new Set(out.map(row => row.id)).size !== out.length ||
        out.some(row => boundedId(row.id) !== row.id))) throw Error('profiles-index-invalid');
    return out;
  } catch (error) {
    if (strict) throw error;
    return [];
  }
}

async function writeProfiles(profiles: ProfileMeta[]): Promise<void> {
  await AsyncStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
}

export async function getActiveProfileId(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(ACTIVE_PROFILE_KEY);
  } catch {
    return null;
  }
}

export async function setActiveProfileId(id: string): Promise<void> {
  await AsyncStorage.setItem(ACTIVE_PROFILE_KEY, id);
  const profiles = await listProfiles();
  const stamp = nowISO();
  await writeProfiles(profiles.map((p) => (p.id === id ? { ...p, lastUsedAt: stamp } : p)));
}

/* ==================== الترحيل الكسول لطبقة المستخدمين ==================== */

/** اسم المستخدم الافتراضي من مخزون المستخدم الواحد القديم — قراءة بسيطة فقط */
async function legacyUserName(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(LEGACY_KEY);
    if (!raw || raw.length > MAX_BUNDLE_CHARS) return null;
    const text = await readProfileText(raw);
    const parsed = JSON.parse(text) as { settings?: { userName?: unknown } } | null;
    const name = parsed?.settings?.userName;
    return typeof name === 'string' && name.trim() ? boundedName(name, 'User') : null;
  } catch {
    return null;
  }
}

/**
 * يضمن وجود مدير واحد للجهاز (ترحيل كسول، idempotent):
 * إن لم يحمل أي مستخدم علم `isAdmin` يُمنح لأقدم مستخدم (بـ createdAt ثم الترتيب).
 * لا يرمي أبداً — فشل الكتابة يُعيد القائمة كما قرأناها.
 */
async function ensureAdminFlag(users: UserMeta[]): Promise<UserMeta[]> {
  if (users.length === 0) return users;
  if (users.some((user) => user.isAdmin === true)) return users;
  let earliest = 0;
  for (let index = 1; index < users.length; index += 1) {
    const current = Date.parse(users[index].createdAt);
    const best = Date.parse(users[earliest].createdAt);
    if (Number.isFinite(current) && (!Number.isFinite(best) || current < best)) earliest = index;
  }
  const migrated = users.map((user, index) => (index === earliest ? { ...user, isAdmin: true } : user));
  try {
    await writeUsers(migrated);
  } catch {
    return users;
  }
  return migrated;
}

/**
 * يضمن وجود فهرس مستخدمين متسق مع المساحات القائمة (ترحيل كسول، idempotent).
 * لا يرمي أبداً: أي فشل يعيد [] ويُترك التطبيق يعمل كالمعتاد.
 */
export async function ensureUserLayer(): Promise<UserMeta[]> {
  try {
    const users = await readUsers();
    const spaces = await listProfiles();

    if (users.length === 0) {
      if (spaces.length === 0) return [];
      const name = (await legacyUserName()) ?? 'User';
      // أول مستخدم على هذا الجهاز = مدير الجهاز
      const user: UserMeta = { id: DEFAULT_USER_ID, name, createdAt: nowISO(), isAdmin: true };
      await writeUsers([user]);
      // كل مساحة قديمة بلا مالك صريح تصبح مساحة المستخدم الافتراضي
      // Legacy rows without an owner already resolve to DEFAULT_USER_ID.
      // Never reassign an explicit owner after an index read failure.
      return [user];
    }

    // فهرس موجود: ضمان وجود مدير واحد (يُكتب مرة واحدة فقط ثم يصبح no-op)
    const knownUsers = await ensureAdminFlag(users);

    // Explicit ownership must survive a missing or incomplete user index.
    return knownUsers;
  } catch {
    return [];
  }
}

export async function listUsers(): Promise<UserMeta[]> {
  return ensureUserLayer();
}

export async function createUser(name: string): Promise<UserMeta> {
  const users = await readUsers();
  const user: UserMeta = {
    id: await newUserId(),
    name: boundedName(name, 'User'),
    createdAt: nowISO(),
    // أول مستخدم على الجهاز = مدير؛ كل من يُنشأ بعده ليس مديراً
    ...(users.length === 0 ? { isAdmin: true } : {}),
  };
  await writeUsers([...users, user]);
  return user;
}

export async function renameUser(id: string, name: string): Promise<void> {
  const users = await readUsers();
  await writeUsers(
    users.map((user) => (user.id === id ? { ...user, name: boundedName(name, user.name) } : user))
  );
}

/** المستخدم صاحب المساحة النشِطة — أو أول مستخدم إن لم توجد مساحة نشِطة */
async function activeUserIdFrom(users: UserMeta[]): Promise<string | null> {
  const [spaces, activeId] = await Promise.all([listProfiles(), getActiveProfileId()]);
  const active = spaces.find((space) => space.id === activeId);
  if (active) return active.userId;
  return users[0]?.id ?? null;
}

export async function getActiveUser(): Promise<UserMeta | null> {
  try {
    const users = await ensureUserLayer();
    if (users.length === 0) return null;
    const [spaces, activeId] = await Promise.all([listProfiles(), getActiveProfileId()]);
    const active = spaces.find((space) => space.id === activeId);
    if (active) {
      const owner = users.find((user) => user.id === active.userId);
      if (owner) return owner;
    }
    return users[0] ?? null;
  } catch {
    return null;
  }
}

/** تفعيل مستخدم: يفعّل أول مساحة له إن وُجدت، ولا ينشئ مساحة بنفسه */
export async function setActiveUser(id: string): Promise<UserMeta | null> {
  try {
    const users = await ensureUserLayer();
    const user = users.find((item) => item.id === id) ?? null;
    if (!user) return null;
    const spaces = (await listProfiles()).filter((space) => space.userId === user.id);
    if (spaces.length > 0) await setActiveProfileId(spaces[0].id);
    return user;
  } catch {
    return null;
  }
}

export async function spacesOfUser(userId: string): Promise<ProfileMeta[]> {
  const profiles = await listProfiles();
  return profiles.filter((space) => space.userId === userId);
}

/* ==================== الهوية النشِطة وبوابة المستخدمين ==================== */

/**
 * جلسة المستخدم في هذه العملية فقط (لا تُحفظ): null = لم يُختر مستخدم بعد هذا الإقلاع.
 * في الذاكرة عمداً — فإعادة تشغيل JS (إقلاع بارد) مع وجود مستخدمين اثنين فأكثر
 * تُعيد عرض بوابة الاختيار، بينما التنقّل داخل نفس العملية لا يعيدها.
 */
let sessionUserId: string | null = null;

/** مستمعو بوابة المستخدمين (داخل الوحدة) — يُطلقهم `logoutToUserGate` */
const gateListeners = new Set<() => void>();

/**
 * يشترك في حدث «البوابة مطلوبة» (تسجيل خروج). يُعيد دالة إلغاء الاشتراك.
 * لا يرمي أبداً: مستمع غير صالح يُتجاهل.
 */
export function subscribeUserGate(listener: () => void): () => void {
  if (typeof listener !== 'function') return () => undefined;
  gateListeners.add(listener);
  return () => {
    gateListeners.delete(listener);
  };
}

/** إشعار المستمعين — فشل أحدهم لا يمنع الباقين ولا يرمي للمستدعي */
function emitUserGate(): void {
  for (const listener of Array.from(gateListeners)) {
    try {
      listener();
    } catch {
      // مستمع تالف لا يُسقط بقية المستمعين
    }
  }
}

/** هل المستخدم النشِط الحالي مدير الجهاز؟ (فشل القراءة = ليس مديراً) */
export async function isCurrentUserAdmin(): Promise<boolean> {
  try {
    const user = await getActiveUser();
    return user?.isAdmin === true;
  } catch {
    return false;
  }
}

/**
 * دخول مستخدم: يفعّله ويجعل أول مساحة له هي النشِطة، ويُعيد معرّف المساحة.
 * null = مستخدم غير معروف أو بلا مساحات (المستدعي يتعامل معها كحالة فارغة).
 */
export async function signInUser(userId: string): Promise<string | null> {
  try {
    const user = await setActiveUser(userId);
    if (!user) return null;
    const spaces = await spacesOfUser(user.id);
    if (spaces.length === 0) return null;
    const firstSpaceId = spaces[0].id;
    await setActiveProfileId(firstSpaceId);
    sessionUserId = user.id;
    return firstSpaceId;
  } catch {
    return null;
  }
}

/**
 * تسجيل خروج إلى بوابة المستخدمين: يرفع علم «البوابة مطلوبة» في التخزين ويُطلق
 * المستمعين، **بلا أي حذف** — البيانات والمساحات تبقى كما هي.
 */
export async function logoutToUserGate(): Promise<void> {
  sessionUserId = null;
  try {
    await AsyncStorage.setItem(USER_GATE_KEY, '1');
  } catch {
    // فشل الحفظ لا يمنع إظهار البوابة في هذه العملية
  }
  emitUserGate();
}

/**
 * هل يجب عرض بوابة اختيار المستخدم الآن؟
 * نعم فقط عند وجود مستخدمين اثنين فأكثر، و(العلم مرفوع أو لا جلسة مستخدم في هذه العملية).
 * مستخدم واحد = بلا بوابة إطلاقاً (السلوك القديم كما هو).
 */
export async function isUserGateRequired(): Promise<boolean> {
  // A failed or malformed index is not proof that only one user exists. Let the
  // caller preserve the privacy cover and offer an explicit retry instead.
  const users = await readUsers(true);
  if (users.length < 2) return false;
  if (sessionUserId === null || !users.some((user) => user.id === sessionUserId)) return true;
  const flag = await AsyncStorage.getItem(USER_GATE_KEY);
  return flag === '1';
}

/** مسح علم البوابة بعد اختيار مستخدم ناجح (لا يمسّ الجلسة في الذاكرة) */
export async function clearUserGate(): Promise<void> {
  try {
    await AsyncStorage.removeItem(USER_GATE_KEY);
  } catch {
    // مسح فاشل = ستظهر البوابة مرة أخرى في الإقلاع القادم فقط
  }
}

/** المستخدم المالك للمساحة الجديدة افتراضياً: النشِط، وإلا الافتراضي */
async function ownerForNewSpace(): Promise<string> {
  try {
    const user = await getActiveUser();
    if (user) return user.id;
  } catch {
    // الهبوط إلى الافتراضي أدناه
  }
  return DEFAULT_USER_ID;
}

export async function createSpace(name: string, userId?: string): Promise<ProfileMeta> {
  const owner = userId ?? (await ownerForNewSpace());
  const stamp = nowISO();
  const space: ProfileMeta = {
    id: await newProfileId(),
    name: boundedName(name, 'Space'),
    createdAt: stamp,
    lastUsedAt: stamp,
    userId: boundedId(owner) ?? DEFAULT_USER_ID,
  };
  const profiles = await listProfiles();
  await writeProfiles([...profiles, space]);
  return space;
}

export async function renameSpace(id: string, name: string): Promise<void> {
  const profiles = await listProfiles();
  await writeProfiles(
    profiles.map((space) => (space.id === id ? { ...space, name: boundedName(name, space.name) } : space))
  );
}

/**
 * حذف مساحة: يزيل فهرسها وكل مفاتيح بياناتها السبعة.
 * إن كانت هي النشِطة نفعّل مساحة أخرى لنفس المستخدم، وإلا نمسح مفتاح النشاط
 * كي لا يبقى مؤشر إلى مساحة محذوفة.
 */
export async function deleteSpace(id: string): Promise<void> {
  try {
    const profiles = await listProfiles();
    const victim = profiles.find((space) => space.id === id) ?? null;
    const remaining = profiles.filter((space) => space.id !== id);
    await writeProfiles(remaining);
    await Promise.all(
      SPACE_KEY_SUFFIXES.map((suffix) => AsyncStorage.removeItem(profileDataKey(id, suffix)))
    );
    const active = await getActiveProfileId();
    if (active !== id) return;
    const next =
      (victim ? remaining.find((space) => space.userId === victim.userId) : undefined) ??
      remaining[0];
    if (next) await setActiveProfileId(next.id);
    else await AsyncStorage.removeItem(ACTIVE_PROFILE_KEY);
  } catch {
    // فشل الحذف لا يرمي: الشاشة تبقى قابلة للاستعمال
  }
}

/** حذف مستخدم: يحذف مساحاته كلها ثم فهرسه، وينقل النشاط لمستخدم آخر */
export async function deleteUser(id: string): Promise<void> {
  try {
    const users = await readUsers();
    const spaces = (await listProfiles()).filter((space) => space.userId === id);
    const active = await getActiveProfileId();
    const activeInside = !!active && spaces.some((space) => space.id === active);

    for (const space of spaces) await deleteSpace(space.id);

    await AsyncStorage.removeItem('mahfazati.user-lock.v1.' + id);
    const remainingUsers = users.filter((user) => user.id !== id);
    await writeUsers(remainingUsers);

    if (!activeInside) return;
    const all = await listProfiles();
    let nextId: string | null = null;
    for (const user of remainingUsers) {
      const first = all.find((space) => space.userId === user.id);
      if (first) {
        nextId = first.id;
        break;
      }
    }
    if (nextId) await setActiveProfileId(nextId);
    else await AsyncStorage.removeItem(ACTIVE_PROFILE_KEY);
  } catch {
    // لا نرمي: الحذف الجزئي أسوأ من لا حذف
  }
}

/* ==================== توافق خلفي (API قديم) ==================== */

/** إنشاء مساحة للمستخدم النشِط — الاسم القديم محفوظ للتوافق */
export async function createProfile(name: string): Promise<ProfileMeta> {
  return createSpace(name);
}

export async function renameProfile(id: string, name: string): Promise<void> {
  await renameSpace(id, name);
}

/**
 * حذف شخصية قديم الطراز: يزيل فهرسها والمفاتيح التي يمررها المستدعي فقط
 * (اختبارات/مسار قديم). الحذف الكامل صار عبر `deleteSpace`.
 */
export async function deleteProfile(id: string, dataKeys: string[]): Promise<void> {
  const profiles = await listProfiles();
  await writeProfiles(profiles.filter((p) => p.id !== id));
  await Promise.all(dataKeys.map((k) => AsyncStorage.removeItem(k)));
  const active = await getActiveProfileId();
  if (active === id) await AsyncStorage.removeItem(ACTIVE_PROFILE_KEY);
}

/* ==================== حزمة المستخدم (‎.mfz) ==================== */

/**
 * يصدّر مستخدماً كاملاً: اسمه + كل مساحاته ببياناتها المفكوكة (تُشفَّر من جديد
 * عند الاستيراد بمفتاح الجهاز الهدف).
 */
export async function exportUserBundle(userId?: string): Promise<UserBundle | null> {
  return withLedgerWrite(() => readExportSnapshot(userId)).catch(() => null);
}

async function readExportSnapshot(userId?: string): Promise<UserBundle | null> {
  try {
    const users = await ensureUserLayer();
    if (users.length === 0) return null;
    const targetId = userId ?? (await activeUserIdFrom(users));
    if (!targetId) return null;
    const user = users.find((item) => item.id === targetId);
    if (!user) return null;
    const spaces = (await listProfiles()).filter((space) => space.userId === user.id);
    if (!spaces.length || spaces.length > MAX_BUNDLE_SPACES) return null;
    const exported: UserBundle['spaces'] = [];
    const { parseBundleLedger } = await import('./storage');
    let remaining = MAX_BACKUP_BYTES;
    for (const space of spaces) {
      try {
        const raw = await AsyncStorage.getItem(profileDataKey(space.id, 'db.v2'));
        if (!raw) return null;
        const text = await readProfileText(raw);
        if (!boundedBackupText(text, remaining)) return null;
        remaining -= text.length;
        const db = JSON.parse(text);
        parseBundleLedger(db);
        exported.push({ id: space.id, name: space.name, db });
      } catch {
        return null;
        // مساحة تالفة أو غير قابلة للفك — نتجاوزها بدل إفشال التصدير كله
      }
    }
    if (exported.length === 0) return null;
    const snapshot: UserBundle = {
      kind: 'mahfazati-user',
      version: 1,
      user: { id: user.id, name: user.name },
      exportedAt: nowISO(),
      spaces: exported,
    };
    validateBundle(snapshot);
    return snapshot;
  } catch {
    return null;
  }
}

export class BundleValidationError extends Error {
  constructor(public readonly reason: 'too-many-spaces' | 'invalid-ledger') {
    super(reason);
  }
}

const ledgerArrays = ['accounts', 'txs', 'debts', 'goals', 'categories', 'budgets', 'recurring', 'rateHistory'] as const;

function validateBundle(bundle: UserBundle) {
  const invalid = () => { throw new BundleValidationError('invalid-ledger'); };
  if (!bundle || bundle.kind !== 'mahfazati-user' || bundle.version !== 1 ||
      !Array.isArray(bundle.spaces) || !bundle.spaces.length) invalid();
  if (bundle.spaces.length > MAX_BUNDLE_SPACES) throw new BundleValidationError('too-many-spaces');
  const validName = (name: unknown) => typeof name === 'string' && name.trim().length > 0 &&
    name.length <= MAX_NAME_LENGTH && !Array.from(name).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);
  if (!boundedId(bundle.user?.id) || boundedId(bundle.user.id) !== bundle.user.id ||
      !validName(bundle.user.name) || typeof bundle.exportedAt !== 'string' ||
      bundle.exportedAt.length > 40 || !Number.isFinite(Date.parse(bundle.exportedAt))) invalid();
  const ids = new Set<string>();
  for (const space of bundle.spaces) {
    const id = boundedId(space?.id);
    if (!id || id !== space.id || ids.has(id) || !validName(space.name)) return invalid();
    ids.add(id);
    const db = space.db as Record<string, unknown>;
    if (!db || db.version !== 2 || !db.settings || typeof db.settings !== 'object' ||
        Array.isArray(db.settings)) invalid();
    for (const field of ledgerArrays) {
      const rows = db[field];
      if (!Array.isArray(rows) || rows.some(row => !row || typeof row !== 'object' || Array.isArray(row))) invalid();
    }
  }
}

export function parseUserBundle(text: string): UserBundle | null {
  if (!boundedBackupText(text, MAX_BACKUP_BYTES)) return null;
  try {
    const bundle = JSON.parse(text) as UserBundle;
    validateBundle(bundle);
    return bundle;
  } catch (error) {
    if (error instanceof BundleValidationError) throw error;
    return null;
  }
}

/** Validate and encrypt everything before touching the destination or its backups. */
export async function importUserBundle(bundle: UserBundle) {
  validateBundle(bundle);
  if (!boundedBackupText(JSON.stringify(bundle), MAX_BACKUP_BYTES)) throw new BundleValidationError('invalid-ledger');
  const { parseBundleLedger } = await import('./storage');
  const { encryptText } = await import('./guarded-crypt');
  const ledgers = bundle.spaces.map(space => ({ ...space, db: parseBundleLedger(space.db) }));
  return withLedgerWrite(async () => {
    const users = await readUsers(true);
    const userId = boundedId(bundle.user.id)!;
    const name = boundedName(bundle.user.name, 'User');
    const existing = users.find(user => user.id === userId);
    if (existing) existing.name = name;
    else users.push({ id: userId, name, createdAt: nowISO() });

    const profiles = new Map((await readProfiles(true)).map(space => [space.id, space]));
    const writes = new Map<string, string>();
    const cleanup: string[] = [];
    const restoredIds: string[] = [];
    let firstSpaceId = '';
    for (const space of ledgers) {
      let id = space.id;
      if (profiles.has(id) && profiles.get(id)?.userId !== userId) {
        id = await newProfileId();
        if (profiles.has(id) || ledgers.some(item => item.id === id)) throw Error('space-id-conflict');
      }
      const stamp = nowISO();
      const previous = profiles.get(id);
      profiles.set(id, {
        id, userId, name: boundedName(space.name, previous?.name ?? 'Space'),
        createdAt: previous?.createdAt ?? stamp, lastUsedAt: stamp,
      });
      if (!firstSpaceId) firstSpaceId = id;
      restoredIds.push(id);
      writes.set(profileDataKey(id, 'db.v2'), await encryptText(JSON.stringify(space.db)));
      for (const suffix of ['recovery.v1', 'db.backups.v1', 'db.rescue.v1', 'db.pre-restore.v1']) {
        cleanup.push(profileDataKey(id, suffix));
      }
    }
    writes.set(USERS_KEY, JSON.stringify(users));
    writes.set(PROFILES_KEY, JSON.stringify([...profiles.values()]));
    writes.set(ACTIVE_PROFILE_KEY, firstSpaceId);
    await commitRecords(writes, restoredIds, cleanup);
    restoredIds.forEach(markLedgerVerified);
    return { userId, spaces: ledgers.length, firstSpaceId };
  });
}
