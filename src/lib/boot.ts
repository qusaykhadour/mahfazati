import AsyncStorage from '@react-native-async-storage/async-storage';
import { lockLedger, withLedgerWrite } from './ledger-commit';
import { defaultDB, loadDB, setProfileScope, LEGACY_KEY } from './storage';
import { backfillLanguageChosenFrom, hydrateLanguagePrefs } from './language-prefs';
import { RECOVERY_STORAGE_KEY } from './crypt';
import { listProfiles, createProfile, setActiveProfileId, getActiveProfileId, profileDataKey, type ProfileMeta } from './profiles';
import { saveDailyBackup } from './backups';
import type { DB } from './types';

export interface BootResult {
  error?: 'space-forbidden' | 'snapshot-unavailable';
  db: DB;
  /** false = المخزون تالف ولم تُستعد أي نسخة — يُمنع الحفظ التلقائي فوقه */
  ok: boolean;
  profileCount: number;
}

/**
 * مسار الإقلاع الموحّد: تهيئة الشخصيات (مع ترحيل المستخدم الواحد) ثم تحميل قاعدة البيانات.
 * لا يرمي أبداً — أي فشل يعيد defaultDB مع ok:false — حتى تُستدعى setReady(true) دائماً
 * ولا يبقى التطبيق معلقاً على شاشة البداية أبداً.
 */
export async function bootstrap(): Promise<BootResult> {
  let profileCount = 0;
  // Repair profile indexes before selecting the active user or starting autosave.
  try {
    await withLedgerWrite(async () => undefined);
    // 🈯 v3.9.1: تفضيلات اللغة العالمية تُقرأ **قبل** أي تحميل مخزون، فيرث كل مخزون
    // (بما فيه مساحة أُنشئت للتو) اختيار المستخدم ولا تعود نافذة اللغة إطلاقاً.
    await hydrateLanguagePrefs();
    let profiles: ProfileMeta[] = await listProfiles();
    const activeId = await getActiveProfileId();
    if (profiles.length === 0 && (await AsyncStorage.getItem(LEGACY_KEY))) {
      // ترحيل المستخدم الواحد: ننسخ حمولة المخزون القديم إلى مفتاح الشخصية
      // قبل تفعيل نطاقها — وإلا يقرأ loadDB شخصية فارغة وتضيع البيانات
      const first = await createProfile('User 1');
      const legacy = await AsyncStorage.getItem(LEGACY_KEY);
      if (legacy) {
        await AsyncStorage.setItem(profileDataKey(first.id, 'db.v2'), legacy);
      }
      const recovery = await AsyncStorage.getItem(RECOVERY_STORAGE_KEY);
      if (recovery) {
        await AsyncStorage.setItem(profileDataKey(first.id, 'recovery.v1'), recovery);
      }
      for (const suffix of [
        'db.backups.v1',
        'db.pre-restore.v1',
        'db.rescue.v1',
        'db.pre-migration.v1',
      ]) {
        const key = `mahfazati.${suffix}`;
        const stored = await AsyncStorage.getItem(key);
        if (stored) await AsyncStorage.setItem(profileDataKey(first.id, suffix), stored);
      }
      profiles = [first];
    }
    if (profiles.length > 0) {
      const owner = (profiles.find(p => p.id === activeId) ?? profiles[0]).userId;
      const target = profiles.find(p=>p.userId===owner)!.id;
      setProfileScope(target);
      await setActiveProfileId(target);
    } else {
      setProfileScope(null);
    }
    profileCount = profiles.length;
  } catch {
    setProfileScope(null);
    lockLedger(null);
    return { db: defaultDB(), ok: false, error: 'snapshot-unavailable', profileCount };
  }
  const res = await loadDB();
  // 🈯 ترقية مستخدم v3.9.0: العلم موجود في مساحته لكن المفتاح العالمي لم يوجد بعد،
  // فنرفعه الآن كي لا تُسأل مساحاته الجديدة عن اللغة مرة ثانية.
  await backfillLanguageChosenFrom(res.db.settings);
  // النسخة اليومية لا تُكتب إلا لبيانات حقيقية — لا نكتب defaultDB فوق النسخ عند فشل التحميل
  if (res.ok) {
    try {
      await saveDailyBackup(res.db);
    } catch {
      // فشل النسخ اليومي لا يوقف الإقلاع
    }
  }
  return { error: res.error, db: res.db ?? defaultDB(), ok: res.ok, profileCount };
}

/** تأخير «الدخول التلقائي الصامت» مع تعدّد المستخدمين (بلا أي واجهة عدّاد) */
const SILENT_AUTO_DELAY_MS = 800;

/** مدخلات قرار «الدخول التلقائي» — أعداد وأعلام فقط، فلا تعتمد الدالة على أي تخزين */
export interface AutoEntryPlanInput {
  /** عدد المستخدمين على الجهاز */
  userCount: number;
  /** عدد مساحات المستخدم الحالي */
  spaceCount: number;
  /** هل المستخدم/المساحة الأساسية محمية برمز PIN؟ */
  pinProtected: boolean;
}

/** قرار «الدخول التلقائي» كما يراه الإقلاع وبوابة المستخدمين */
export interface AutoEntryPlan {
  /** instant = دخول مباشر بلا انتظار؛ silent-auto = مؤقّت صامت؛ manual = انتظار اختيار يدوي */
  mode: 'instant' | 'silent-auto' | 'manual';
  /** تأخير قبل الدخول بالمللي ثانية — صفر في الدخول الفوري */
  delayMs: number;
  /** هل يُعرض عدّاد مرئي؟ — دائماً false في هذا الإصدار */
  visibleCountdown: boolean;
}

/**
 * قرار الدخول التلقائي — دالة نقية بلا آثار جانبية (تُختبر مباشرة):
 *  - **مستخدم واحد** (أو لا مستخدم): دخول فوري بلا انتظار مهما كان عدد المساحات
 *    (١ أو أكثر أو صفراً). عدد المساحات لم يعد يضيف شاشة ولا تأخيراً.
 *  - **عدة مستخدمين**: مؤقّت صامت خلف الواجهة يدخل بالمستخدم الأساسي. المحمي بـ PIN
 *    يُطلب رمزه فوراً (تأخير صفر) كي لا يبقى الجهاز مكشوفاً بلا تحقق.
 * لا حالة تُعيد `visibleCountdown: true` — لا عدّاد مرئي في هذا الإصدار إطلاقاً.
 */
export function autoEntryPlan(input: AutoEntryPlanInput): AutoEntryPlan {
  const userCount = Number.isFinite(input.userCount) ? input.userCount : 0;
  if (userCount <= 1) {
    return { mode: 'instant', delayMs: 0, visibleCountdown: false };
  }
  return {
    mode: 'silent-auto',
    delayMs: input.pinProtected ? 0 : SILENT_AUTO_DELAY_MS,
    visibleCountdown: false,
  };
}

/**
 * وجهة الإقلاع بعد جاهزية المتجر — قرار واحد مشترك بين الشاشات.
 *
 * اختيار المستخدم انتقل بالكامل إلى بوابة المستخدمين (`UserGate` داخل `LockGate`)،
 * وعدد المساحات لم يعد يوجّه الإقلاع: مستخدم واحد بمساحتين يدخل أول مساحة افتراضية
 * فوراً، والتبديل بين المساحات من داخل التطبيق فقط. لذلك لا تُعيد هذه الدالة
 * `'/profiles'` إطلاقاً — ولا شاشة عدّاد تبديل مساحات عند الإقلاع.
 *
 * التوقيع يُبقى كما هو (`profileCount`) كي لا تنكسر النداءات الثلاثة القائمة
 * (`_layout.tsx`، `index.tsx`، `pending-route.ts`) — والوسيط مُهمَل عمداً.
 */
export function bootTarget(db: DB, profileCount: number): string {
  void profileCount;
  if (db.settings.welcomed !== true) return '/onboarding';
  return '/';
}
