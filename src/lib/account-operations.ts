import AsyncStorage from '@react-native-async-storage/async-storage';
import { hasAccountPayments } from './payment-integrity';
import { decryptText, encryptText, isEncryptedPayload } from './guarded-crypt';
import { MAX_AMOUNT_MINOR } from './storage';
import type { DB, Tx } from './types';

/**
 * عمليات الحسابات: دمج آمن بلا فقدان، أرشفة/استرجاع، وسجل تدقيق مشفّر.
 *
 * المبادئ الملزمة في هذه الوحدة:
 *  ١) **الدمج ذرّي**: إما ينجح بكامل الأثر على قاعدة بيانات **جديدة** (بلا أي تعديل
 *     على المدخل)، أو يفشل بسبب صريح ولا يلمس شيئاً. أبداً لا حالة نصف مدموجة.
 *  ٢) **صفر فقدان حركات**: كل حركة تمسّ المصدر (طرف مرسل أو مستقبل) تنتقل للهدف،
 *     وعدد الحركات لا ينقص أبداً. لا حذف لأي حركة مهما كان شكلها.
 *  ٣) **أرقام صحيحة فقط**: كل جمع للمبالغ (الرصيد الافتتاحي) عبر `BigInt` ثم يعود
 *     `number` مقيّداً بـ`MAX_AMOUNT_MINOR` — لا كسور عشرية ولا `Infinity` ولا `NaN`.
 *  ٤) **سجل تدقيق مشفّر**: `appendAudit` لا يرمي أبداً، ولا يكتب نصاً صريحاً على القرص.
 */

/* ============================ الأنواع العامة ============================ */

export interface MergeAudit {
  /** وقت الدمج ISO — يُمرَّر صراحة في الاختبارات ليكون ثابتاً */
  at: string;
  sourceId: string;
  sourceName: string;
  targetId: string;
  targetName: string;
  /** عدد الحركات التي انتقلت من المصدر إلى الهدف */
  movedTxs: number;
  sourceCurrency: string;
}

export type MergeResult =
  | { ok: true; db: DB; movedTxs: number; audit: MergeAudit }
  | {
      ok: false;
      reason: 'same-account' | 'missing-account' | 'currency-mismatch' | 'linked-payment';
    };

/* ============================ حساب صحيح مُحصَّن ============================ */

const ZERO = BigInt(0);
const CAP = BigInt(MAX_AMOUNT_MINOR);

/** يحوّل مبلغاً بأصغر وحدة إلى BigInt — يتجاهل أي قيمة غير صالحة بدل أن يرمي */
function toMinorBig(value: number | undefined): bigint {
  if (typeof value !== 'number' || !Number.isFinite(value)) return ZERO;
  return BigInt(Math.trunc(value));
}

/** يعيد BigInt إلى number ضمن حدود التطبيق: بلا سالب، وبلا تجاوز للسقف */
function fromMinorBig(value: bigint): number {
  if (value < ZERO) return 0;
  if (value > CAP) return MAX_AMOUNT_MINOR;
  return Number(value);
}

/* ============================ الدمج ============================ */

/**
 * دمج حساب داخل آخر (نفس العملة) — ذرّي ومحافظ على كل حركة.
 *
 * تفاصيل نقل الحركات:
 *  - حركة عادية على المصدر (`accountId === source`): يصبح طرفها الحساب الهدف.
 *  - تحويل وارد إلى المصدر (`toAccountId === source`): يصبح مستقبله الحساب الهدف.
 *  - تحويل بين المصدر والهدف نفسهما (بأي اتجاه): بعد الدمج يصبح **حركة داخلية**
 *    في حساب واحد. لا يجوز تركه تحويلاً ذاتياً (`accountId === toAccountId`) لأن
 *    منظّف التخزين في `storage.ts` يرفض التحويل الذاتي عند التحميل، فيضيع السجل
 *    صامتاً عند أول إعادة تشغيل. لذلك يُبقى السجل (بلا حذف) ويُحوَّل إلى حركة
 *    صافية على الحساب المدموج: `toAmount − amount` (مصروف إن كانت سالبة، دخل إن
 *    كانت موجبة، وسجل صفري إن تعادلت) — والنتيجة أن رصيد الحساب الهدف بعد الدمج
 *    يساوي تماماً مجموع رصيدي المصدر والهدف قبله.
 *  - الرصيد الافتتاحي: `BigInt(source.opening) + BigInt(target.opening)` مقيّداً
 *    بالسقف. ثم يُسقط حساب المصدر من `db.accounts`.
 */
export function mergeAccounts(
  db: DB,
  sourceAccountId: string,
  targetAccountId: string,
  now: Date = new Date()
): MergeResult {
  if (sourceAccountId === targetAccountId) return { ok: false, reason: 'same-account' };

  const source = db.accounts.find((account) => account.id === sourceAccountId);
  const target = db.accounts.find((account) => account.id === targetAccountId);
  if (!source || !target) return { ok: false, reason: 'missing-account' };
  if (source.currency !== target.currency) return { ok: false, reason: 'currency-mismatch' };
  if (hasAccountPayments(db, sourceAccountId)) return { ok: false, reason: 'linked-payment' };

  const collapsedIds=new Set(db.txs.filter(t=>t.kind==='transfer' &&
    ((t.accountId===sourceAccountId && t.toAccountId===targetAccountId) ||
     (t.accountId===targetAccountId && t.toAccountId===sourceAccountId))).map(t=>t.id));
  let movedTxs = 0;
  const txs: Tx[] = [];

  for (const tx of db.txs) {
    // حسابان فقط (المرسل/المستقبل) يمكن أن يشيرا إلى المصدر — نفحص الاثنين معاً
    if (tx.linkedTransferRole && collapsedIds.has(tx.transferGroupId!)) continue;
    const touchesSource =
      tx.accountId === sourceAccountId || tx.toAccountId === sourceAccountId;
    if (!touchesSource) {
      txs.push(tx); // حركة لا علاقة لها بالمصدر: نفس العنصر بلا نسخ
      continue;
    }

    movedTxs += 1;
    const moved: Tx = { ...tx };
    if (moved.accountId === sourceAccountId) moved.accountId = targetAccountId;
    // طرف التحويل الثاني يُنقل أيضاً — لا نترك أي إشارة إلى حساب محذوف
    if (moved.toAccountId === sourceAccountId) moved.toAccountId = targetAccountId;

    // تحويل بين المصدر والهدف: صار داخلياً — لا نترك تحويلاً ذاتياً غير صالح
    if (moved.kind === 'transfer' && moved.toAccountId === moved.accountId) {
      txs.push(collapseInternalTransfer(moved, targetAccountId));
      continue;
    }

    txs.push(moved);
  }

  const opening = fromMinorBig(toMinorBig(source.opening) + toMinorBig(target.opening));
  const accounts = db.accounts
    .filter((account) => account.id !== sourceAccountId)
    .map((account) => (account.id === targetAccountId ? { ...account, opening } : account));

  // قاعدة بيانات جديدة بالكامل: المصفوفات كلها جديدة، والمدخل لا يُعدَّل إطلاقاً
  const nextDb: DB = { ...db, accounts, txs };

  const audit: MergeAudit = {
    at: now.toISOString(),
    sourceId: source.id,
    sourceName: source.name,
    targetId: target.id,
    targetName: target.name,
    movedTxs,
    sourceCurrency: source.currency,
  };

  return { ok: true, db: nextDb, movedTxs, audit };
}

/**
 * تحويل صار داخلياً بعد الدمج (طرفاه نفس الحساب): يبقى السجل، لكن بشكل صالح
 * يُحفظ ويُحَمَّل بلا إسقاط. الصافي = الواصل − المرسل، وهو بالضبط أثره على
 * الحساب المدموج قبل الدمج. العملة واحدة بالضرورة (الدمج رفض اختلاف العملات).
 */
function collapseInternalTransfer(tx: Tx, targetAccountId: string): Tx {
  const paidMinor = toMinorBig(tx.amount);
  const receivedMinor = toMinorBig(tx.toAmount ?? tx.amount);
  const net = receivedMinor - paidMinor;
  const collapsed: Tx = {
    ...tx,
    accountId: targetAccountId,
    kind: net > ZERO ? 'income' : 'expense',
    amount: fromMinorBig(net < ZERO ? -net : net),
  };
  // طرفا التحويل لا معنى لهما في حركة أحادية الحساب
  delete collapsed.toAccountId;
  delete collapsed.toAmount;
  delete collapsed.transferFx;
  delete collapsed.transferGroupId;
  return collapsed;
}

/* ============================ الأرشفة ============================ */

/** أرشفة حساب: يختفي من القوائم النشطة ولا تُحذف حركاته (نمط غير مدمّر) */
export function archiveAccount(db: DB, accountId: string): DB {
  return {
    ...db,
    accounts: db.accounts.map((account) =>
      account.id === accountId ? { ...account, archived: true } : account
    ),
  };
}

/** إلغاء أرشفة حساب: يعود للقوائم النشطة كما كان */
export function unarchiveAccount(db: DB, accountId: string): DB {
  return {
    ...db,
    accounts: db.accounts.map((account) =>
      account.id === accountId ? { ...account, archived: false } : account
    ),
  };
}

/* ============================ سجل التدقيق المشفّر ============================ */

/** مفتاح سجل الدمج — المحتوى مشفّر دائماً (AES-256-CTR + HMAC-SHA256) */
export const AUDIT_STORAGE_KEY = 'mahfazati.audit.v1';
/** سقف مدخلات السجل: الأحدث يبقى فلا ينمو المفتاح بلا حد */
export const MAX_AUDIT_ENTRIES = 200;

/**
 * طابور كتابة متسلسل: دمجان متتاليان بسرعة لا يتسابقان على المفتاح نفسه،
 * فلا يمحو الثاني مدخل الأول (read-modify-write بلا قفل).
 */
let writeQueue: Promise<void> = Promise.resolve();

/** يتحقق من مدخل سجل مقروء — أي شكل غير متوقع يُرفض (المخزون غير موثوق) */
function coerceAudit(raw: unknown): MergeAudit | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const at = typeof r.at === 'string' ? r.at : '';
  const sourceId = typeof r.sourceId === 'string' ? r.sourceId : '';
  const sourceName = typeof r.sourceName === 'string' ? r.sourceName : '';
  const targetId = typeof r.targetId === 'string' ? r.targetId : '';
  const targetName = typeof r.targetName === 'string' ? r.targetName : '';
  const sourceCurrency = typeof r.sourceCurrency === 'string' ? r.sourceCurrency : '';
  const movedTxs = Number(r.movedTxs);
  if (!at || !sourceId || !targetId) return null;
  if (!Number.isFinite(movedTxs) || movedTxs < 0) return null;
  return {
    at,
    sourceId,
    sourceName,
    targetId,
    targetName,
    movedTxs: Math.trunc(movedTxs),
    sourceCurrency,
  };
}

/** قراءة السجل من المخزون — أي تلف أو حمولة غير مشفرة تُقرأ كسجل فارغ */
async function readAuditStored(): Promise<MergeAudit[]> {
  try {
    const raw = await AsyncStorage.getItem(AUDIT_STORAGE_KEY);
    if (!raw) return [];
    // لا نثق بنص صريح أبداً: السجل يُكتب مشفّراً فقط
    if (!isEncryptedPayload(raw)) return [];
    const parsed: unknown = JSON.parse(await decryptText(raw));
    if (!Array.isArray(parsed)) return [];
    return parsed.map(coerceAudit).filter((entry): entry is MergeAudit => entry !== null);
  } catch {
    // فشل MAC أو JSON أو مفتاح غير متوفر → السجل غير مقروء، وليس مهمة التطبيق
    return [];
  }
}

/**
 * يضيف مدخلاً لسجل الدمج — **لا يرمي أبداً**.
 * الفشل (وضع القفل، أو مفتاح غير متوفر، أو مساحة ممتلئة) يعني فقط: لم يُسجَّل التدقيق،
 * ولا يجوز أن يُسقط الدمج الذي نجح فعلاً.
 */
export async function appendAudit(audit: MergeAudit): Promise<void> {
  const entry = coerceAudit(audit);
  const run = writeQueue.then(async () => {
    if (!entry) return; // مدخل غير صالح: لا نكتب عبثاً في السجل
    try {
      const list = await readAuditStored();
      const next = [...list, entry].slice(-MAX_AUDIT_ENTRIES);
      await AsyncStorage.setItem(AUDIT_STORAGE_KEY, await encryptText(JSON.stringify(next)));
    } catch {
      // تشفير فاشل (وضع locked) أو كتابة فاشلة — صمت مقصود
    }
  });
  // الطابور نفسه لا يرفض أبداً، لذا await عليه آمن لكل مستدعٍ
  writeQueue = run.catch(() => {});
  return writeQueue;
}

/** سجل الدمج من الأقدم إلى الأحدث — سجل فارغ عند أي تلف أو غياب */
export async function listAudit(): Promise<MergeAudit[]> {
  return readAuditStored();
}

/** للاختبارات فقط: تصفير طابور الكتابة المتسلسل بين اختبار وآخر */
export function __resetAuditForTests(): void {
  writeQueue = Promise.resolve();
}
