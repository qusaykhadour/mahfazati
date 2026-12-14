// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * 🔢 عدّاد الحسابات الحقيقي (v3.9.2) — منطق نقي بلا React.
 *
 * العطل الميداني: بطاقة الرصيد في الشاشة الرئيسية كانت تعرض «٢ حساب» عند تثبيت
 * جديد لا توجد فيه أي حركة ولا أي رصيد. السبب أن `defaultDB()` تزرع حسابين
 * افتراضيين («نقداً» و«نقداً دولار») لتسهيل تسجيل أول حركة، والعدّاد كان يعدّ كل
 * صفوف `db.accounts` غير المؤرشفة.
 *
 * القاعدة المعتمدة هنا: الحساب **بذرة** لا يُعدّ «حساباً فعلياً» إلا إذا تحقّق فيه
 * شرط واحد على الأقل يدلّ على أن المستخدم يستعمله فعلاً:
 *  ١) رصيده الافتتاحي ليس صفراً، أو
 *  ٢) هناك حركة واحدة على الأقل تشير إليه (كمصدر أو كهدف تحويل)، أو
 *  ٣) غيّر المستخدم اسمه الافتراضي.
 *
 * كل ما عدا ذلك (حساب منشأ من المستخدم، أو حساب بذرة صار له نشاط) يُعدّ حساباً
 * فعلياً. المؤرشف يُستبعد دائماً. النتيجة: تثبيت جديد ⇒ `0`، ومساحة فيها حسابان
 * حقيقيان ⇒ `2`.
 */
import { isUntouchedDefault } from './default-names';
import type { Account, DB, Tx } from './types';

/** الحسابات الافتراضية التي تُزرع في التثبيت الجديد (معرّفات ثابتة في `defaultDB`) */
export const SEED_ACCOUNT_IDS: readonly string[] = ['acc-cash', 'acc-cash-usd'] as const;

/** هل هذا معرّف حساب بذرة؟ */
export function isSeedAccountId(id: unknown): boolean {
  return typeof id === 'string' && SEED_ACCOUNT_IDS.includes(id);
}

/** هل هذه الحركة تشير إلى الحساب (كمصدر أو كهدف تحويل)؟ */
function touchesAccount(tx: Tx, accountId: string): boolean {
  return tx.accountId === accountId || tx.toAccountId === accountId;
}

/**
 * هل الحساب «فعلي» (يستعمله المستخدم فعلاً)؟
 * الدالة نقية وتعتمد القراءة فقط — لا تعديل ولا كتابة.
 */
export function isRealAccount(account: Account, db: Pick<DB, 'txs'> | null | undefined): boolean {
  if (!account || typeof account.id !== 'string') return false;
  if (account.archived === true) return false;
  // حساب أنشأه المستخدم بنفسه: معرّفه ليس معرّف بذرة ⇒ حساب فعلي بلا شروط
  if (!isSeedAccountId(account.id)) return true;
  // حساب بذرة: يُعدّ فعلياً عند أول أثر حقيقي من المستخدم
  if (Number.isFinite(account.opening) && account.opening !== 0) return true;
  // اسم معدَّل = الحساب صار ملك المستخدم (غياب الاسم أو قيمته الفاسدة لا يُعدّ تعديلاً)
  const storedName = typeof account.name === 'string' ? account.name.trim() : '';
  if (storedName.length > 0 && !isUntouchedDefault(account.id, storedName)) return true;
  const txs = Array.isArray(db?.txs) ? db!.txs : [];
  return txs.some((tx) => touchesAccount(tx, account.id));
}

/**
 * عدد الحسابات النشطة الفعلي: بلا المؤرشف وبلا حسابات البذرة غير المستعملة.
 * تُستعمل في الشاشة الرئيسية (بطاقة الرصيد) بدل `accounts.filter(...).length`.
 */
export function countActiveAccounts(db: DB | null | undefined): number {
  const accounts = Array.isArray(db?.accounts) ? db!.accounts : [];
  return accounts.filter((account) => isRealAccount(account, db)).length;
}
