// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * 💰 طبقة «ثروة المستخدم» وديونه عبر كل مساحاته (v3.9.1).
 *
 * المشكلة التي حُلّت:
 *  - الديون كانت تُقرأ من مخزون **المساحة النشطة** فقط (`db.debts`). فمن لديه ديون في
 *    «العمل» لا يراها وهو في «البيت»، وتُختفي عند تبديل المساحة — رغم أنها ديون
 *    **المستخدم** لا ديون المحفظة.
 *  - «إجمالي الثروة» كان يجمع أرصدة المساحة الحالية فقط، والديون لم تكن تدخل أي حساب.
 *
 * المعادلة المعتمدة (بلا ازدواجية محاسبية):
 *   إجمالي ثروة المستخدم = Σ(أرصدة حسابات كل مساحاته النشطة) + صافي ديونه **مرة واحدة**
 *   حيث صافي الديون = (لي عند الناس) − (عليّ للناس)، بعد استبعاد المؤرشف والمسدَّد.
 *
 * لماذا لا ازدواجية: تسجيل الدين نفسه لا يُنشئ حركة مالية (فلا أثر على الأرصدة).
 * وعند تسجيل دفعة، تُخفَّض بقية الدين بنفس المبلغ **وتُقيَّد حركة** على الحساب
 * (دخل عند التحصيل / مصروف عند السداد) — فأثر الأرصدة يُلغي أثر الدين تماماً.
 *
 * القراءة عبر `readSpaceDBSnapshot` (بلا تبديل النطاق العام) كي لا تتسابق مع الحفظ
 * التلقائي للمخزن. الكتابة عبر `writeSpaceDB` ثم `reloadActiveProfile` عند اللزوم.
 */
import type { Account, DB, Debt, Settings, Tx } from './types';
import { toSypMinor, snapshotRate } from './money';
import { accountBalance, todayISO } from './selectors';
import { getActiveUser, spacesOfUser, type ProfileMeta } from './profiles';
import { readSpaceDBSnapshot, writeSpaceDB, getProfileScope } from './storage';

/** مساحة ببياناتها — مدخل كل الحسابات أدناه */
export interface UserSpaceSnapshot {
  id: string;
  name: string;
  db: DB;
}

/** دين منسوب لمساحته — الشاشة تعرض اسم المساحة مع كل دين */
export interface UserDebtRef {
  debt: Debt;
  spaceId: string;
  spaceName: string;
  /** إعدادات مساحته — لتحويل العملة بسعرها الصحيح */
  settings: Settings;
}

/** حساب منسوب لمساحته — لاختيار الحساب عند تقييد دفعة دين */
export interface UserAccountRef {
  account: Account;
  spaceId: string;
  spaceName: string;
}

export interface SpaceWealthRow {
  id: string;
  name: string;
  /** رصيد المساحة بالليرة (أصغر وحدة) */
  balanceSyp: number;
}

export interface UserWealthSummary {
  /** صف لكل مساحة — للتفصيل البصري */
  spaces: SpaceWealthRow[];
  /** مجموع أرصدة كل المساحات (بلا ديون) */
  spacesTotalSyp: number;
  /** لي عند الناس */
  debtsOwedSyp: number;
  /** عليّ للناس */
  debtsOwingSyp: number;
  /** صافي الديون: موجب = لصالح المستخدم */
  debtsNetSyp: number;
  /** الإجمالي النهائي: الأرصدة + صافي الديون **مرة واحدة** */
  totalSyp: number;
  /** عدد ديون غير مؤرشفة وغير مسدَّدة (للعرض) */
  openDebts: number;
}

/** رصيد مساحة واحدة بالليرة: كل حساباتها غير المؤرشفة، كل عملة بسعرها */
export function spaceBalanceSyp(db: DB): number {
  let total = 0;
  for (const account of db.accounts) {
    if (account.archived) continue;
    total += toSypMinor(accountBalance(db, account.id), account.currency, db.settings);
  }
  return total;
}

/** يجمع ديون كل المساحات في قائمة واحدة مع نسبة كل دين لمساحته */
export function collectUserDebts(spaces: UserSpaceSnapshot[]): UserDebtRef[] {
  const out: UserDebtRef[] = [];
  for (const space of spaces) {
    for (const debt of space.db.debts) {
      out.push({
        debt,
        spaceId: space.id,
        spaceName: space.name,
        settings: space.db.settings,
      });
    }
  }
  // الأحدث أولاً — نفس ترتيب شاشة الديون القديمة
  return out.sort((a, b) => (a.debt.date < b.debt.date ? 1 : a.debt.date > b.debt.date ? -1 : 0));
}

/** الحسابات المتاحة لكل مساحات المستخدم (غير المؤرشفة) */
export function collectUserAccounts(spaces: UserSpaceSnapshot[]): UserAccountRef[] {
  const out: UserAccountRef[] = [];
  for (const space of spaces) {
    for (const account of space.db.accounts) {
      if (account.archived) continue;
      out.push({ account, spaceId: space.id, spaceName: space.name });
    }
  }
  return out;
}

/** الحسابات التي يمكن تقييد دفعة دين عليها: نفس عملة الدين فقط (لا تحويل صامت) */
export function accountsForDebt(
  spaces: UserSpaceSnapshot[],
  debt: Debt
): UserAccountRef[] {
  return collectUserAccounts(spaces).filter(
    (entry) => entry.account.currency === debt.currency
  );
}

/** صافي الديون: يعدّ الدين غير المؤرشف وغير المسدَّد فقط */
export function debtsNetSyp(
  debts: UserDebtRef[]
): { owedSyp: number; owingSyp: number; netSyp: number; open: number } {
  let owed = 0;
  let owing = 0;
  let open = 0;
  for (const entry of debts) {
    const debt = entry.debt;
    if (debt.archived) continue;
    const remaining = debt.amount - debt.paid;
    if (remaining <= 0) continue;
    const syp = toSypMinor(remaining, debt.currency, entry.settings);
    open += 1;
    if (debt.direction === 'owed') owed += syp;
    else owing += syp;
  }
  return { owedSyp: owed, owingSyp: owing, netSyp: owed - owing, open };
}

/**
 * الملخّص النهائي — دالة نقية بالكامل (تُختبر بلا تخزين).
 * الديون تُضاف **مرة واحدة** هنا ولا تُلمس أرصدة الحسابات.
 */
export function summarizeUserWealth(
  spaces: UserSpaceSnapshot[],
  debts: UserDebtRef[] = collectUserDebts(spaces)
): UserWealthSummary {
  const rows: SpaceWealthRow[] = spaces.map((space) => ({
    id: space.id,
    name: space.name,
    balanceSyp: spaceBalanceSyp(space.db),
  }));
  const spacesTotalSyp = rows.reduce((sum, row) => sum + row.balanceSyp, 0);
  const net = debtsNetSyp(debts);
  return {
    spaces: rows,
    spacesTotalSyp,
    debtsOwedSyp: net.owedSyp,
    debtsOwingSyp: net.owingSyp,
    debtsNetSyp: net.netSyp,
    totalSyp: spacesTotalSyp + net.netSyp,
    openDebts: net.open,
  };
}

/* ==================== القراءة الفعلية (غير نقية) ==================== */

/**
 * يقرأ كل مساحات المستخدم النشِط ببياناتها. لا يرمي أبداً:
 * مساحة يتعذّر فكّها تُستبعد (ok=false) ولا تُسقط الشاشة.
 */
export async function loadUserSpaces(userId?: string): Promise<UserSpaceSnapshot[]> {
  try {
    const owner = userId ?? (await getActiveUser())?.id ?? null;
    if (!owner) return [];
    const metas: ProfileMeta[] = await spacesOfUser(owner);
    if (metas.length === 0) return [];
    const out: UserSpaceSnapshot[] = [];
    const joined = new Set<string>();
    for (const meta of metas) {
      if (joined.has(meta.id)) continue;
      const { db, ok } = await readSpaceDBSnapshot(meta.id);
      if (!ok) continue;
      if (meta.id === metas[0].id) for (const id of db.ledgerSources ?? []) joined.add(id);
      out.push({ id: meta.id, name: meta.name, db });
    }
    return out;
  } catch {
    return [];
  }
}


/** ملخّص ثروة المستخدم الجاهز للعرض — null إذا تعذّرت القراءة كلياً */
export async function loadUserWealth(): Promise<UserWealthSummary | null> {
  try {
    const spaces = await loadUserSpaces();
    if (spaces.length === 0) return null;
    return summarizeUserWealth(spaces);
  } catch {
    return null;
  }
}

/* ==================== دفعة دين تُقيَّد على حساب مختار ==================== */

export interface DebtPaymentRequest {
  /** الدين نفسه (من لقطة القراءة) ومساحته */
  debt: Debt;
  debtSpaceId: string;
  /** الحساب المختار ومساحته */
  account: UserAccountRef;
  /** المبلغ بأصغر وحدة بعملة الدين */
  amountMinor: number;
  note?: string;
}

export type DebtPaymentResult =
  | { ok: true; paid: number; remaining: number }
  | { ok: false; error: string };

/**
 * تسجيل دفعة/تحصيل:
 *  ١) تخفيض `paid` داخل مساحة الدين (كتابة مباشرة على مفتاحها المشفّر).
 *  ٢) تقييد حركة مالية على الحساب المختار في مساحته (دخل للتحصيل، مصروف للسداد).
 * كلتا العمليتين كتابة محلية على مفتاح مشفّر واحد لكل مساحة — لا تبديل نطاق عام،
 * فالكتابة لا تتسابق مع الحفظ التلقائي.
 */
export async function recordDebtPayment(req: DebtPaymentRequest): Promise<DebtPaymentResult> {
  const amount = Math.round(Number(req.amountMinor));
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: 'invalid-amount' };
  if (req.account.account.currency !== req.debt.currency) {
    return { ok: false, error: 'currency-mismatch' };
  }
  const remaining = Math.max(0, req.debt.amount - req.debt.paid);
  if (amount > remaining) return { ok: false, error: 'exceeds-remaining' };

  const debtSpace = await readSpaceDBSnapshot(req.debtSpaceId);
  if (!debtSpace.ok) return { ok: false, error: 'debt-space-unreadable' };
  const targetDebt = debtSpace.db.debts.find((debt) => debt.id === req.debt.id);
  if (!targetDebt) return { ok: false, error: 'debt-missing' };
  const currentRemaining = Math.max(0, targetDebt.amount - targetDebt.paid);
  if (amount > currentRemaining) return { ok: false, error: 'exceeds-remaining' };

  const nextPaid = targetDebt.paid + amount;
  try {
    await writeSpaceDB(req.debtSpaceId, {
      ...debtSpace.db,
      debts: debtSpace.db.debts.map((debt) =>
        debt.id === req.debt.id ? { ...debt, paid: nextPaid } : debt
      ),
    });
  } catch {
    return { ok: false, error: 'debt-write-failed' };
  }

  // الحركة المالية: التحصيل دخل، والسداد مصروف — على الحساب المختار حصراً
  const accountSpace = await readSpaceDBSnapshot(req.account.spaceId);
  if (!accountSpace.ok) return { ok: false, error: 'account-space-unreadable' };
  if (!accountSpace.db.accounts.some((account) => account.id === req.account.account.id)) {
    return { ok: false, error: 'account-missing' };
  }

  const kind: Tx['kind'] = req.debt.direction === 'owed' ? 'income' : 'expense';
  const categoryId = kind === 'income' ? 'cat-other-in' : 'cat-other';
  const tx: Tx = {
    id: `tx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    kind,
    amount,
    currency: req.debt.currency,
    accountId: req.account.account.id,
    categoryId,
    note:
      req.note ??
      `${req.debt.person} · ${kind === 'income' ? 'debt collection' : 'debt payment'}`,
    date: todayISO(),
  };
  const appliedRate = snapshotRate(accountSpace.db.settings, req.debt.currency);
  if (appliedRate) tx.appliedRate = appliedRate;

  try {
    await writeSpaceDB(req.account.spaceId, {
      ...accountSpace.db,
      txs: [tx, ...accountSpace.db.txs],
    });
  } catch {
    // الدين خُفِّض فعلاً — نُبلّغ بفشل تقييد الحركة بدل ادّعاء النجاح الكامل
    return { ok: false, error: 'tx-write-failed' };
  }

  return { ok: true, paid: nextPaid, remaining: Math.max(0, targetDebt.amount - nextPaid) };
}

/** هل الكتابة الأخيرة طالت المساحة النشطة؟ (تحتاج إعادة تحميل للمخزن) */
export function touchesActiveSpace(...spaceIds: string[]): boolean {
  const active = getProfileScope();
  if (!active) return false;
  return spaceIds.includes(active);
}

/**
 * تعديل دين داخل مساحته **مهما كانت** (تذكير/أرشفة/إرجاع/ملاحظة).
 * للدين النشِط تستعمل الشاشة `updateDebt` من المخزن مباشرة (أسرع وأحدث)، وهذا
 * المسار للمساحات الأخرى. يعيد false عند أي فشل قراءة/كتابة — بلا رمي.
 */
export async function updateDebtInSpace(
  spaceId: string,
  debtId: string,
  patch: Partial<Debt>
): Promise<boolean> {
  try {
    const snapshot = await readSpaceDBSnapshot(spaceId);
    if (!snapshot.ok) return false;
    const exists = snapshot.db.debts.some((debt) => debt.id === debtId);
    if (!exists) return false;
    await writeSpaceDB(spaceId, {
      ...snapshot.db,
      debts: snapshot.db.debts.map((debt) =>
        debt.id === debtId ? { ...debt, ...patch } : debt
      ),
    });
    return true;
  } catch {
    return false;
  }
}
