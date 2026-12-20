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
import { addMinor, toSypMinor, snapshotRate } from './money';
import { accountBalance, todayISO } from './selectors';
import { getActiveUser, spacesOfUser, type ProfileMeta } from './profiles';
import { readSpaceDBSnapshot, writeSpaceDB, commitPaymentSpaces, getProfileScope } from './storage';
import { assertLedgerWritable, withLedgerWrite } from './ledger-commit';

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
    total = addMinor(total, toSypMinor(accountBalance(db, account.id), account.currency, db.settings));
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
    if (debt.direction === 'owed') owed = addMinor(owed, syp);
    else owing = addMinor(owing, syp);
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
  const spacesTotalSyp = rows.reduce((sum, row) => addMinor(sum, row.balanceSyp), 0);
  const net = debtsNetSyp(debts);
  return {
    spaces: rows,
    spacesTotalSyp,
    debtsOwedSyp: net.owedSyp,
    debtsOwingSyp: net.owingSyp,
    debtsNetSyp: net.netSyp,
    totalSyp: addMinor(spacesTotalSyp, net.netSyp),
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
  paymentId: string;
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

/** No optimistic mutation. The transaction id survives save, reload and backup. */
export async function recordDebtPayment(req: DebtPaymentRequest): Promise<DebtPaymentResult> {
  try {
    return await withLedgerWrite(() => commitDebtPayment(req));
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'payment-write-failed' };
  }
}

async function commitDebtPayment(req: DebtPaymentRequest): Promise<DebtPaymentResult> {
  const { amountMinor: amount, debtSpaceId, paymentId } = req;
  const accountSpaceId = req.account.spaceId;
  assertLedgerWritable(debtSpaceId);
  assertLedgerWritable(accountSpaceId);
  if (!Number.isSafeInteger(amount) || amount <= 0) return { ok: false, error: 'invalid-amount' };
  if (!/^[a-zA-Z0-9_-]{1,56}$/.test(paymentId)) return { ok: false, error: 'invalid-payment-id' };
  const source = await readSpaceDBSnapshot(debtSpaceId);
  if (!source.ok) return { ok: false, error: 'debt-space-unreadable' };
  const target = accountSpaceId === debtSpaceId ? source : await readSpaceDBSnapshot(accountSpaceId);
  if (!target.ok) return { ok: false, error: 'account-space-unreadable' };
  const debt = source.db.debts.find(d => d.id === req.debt.id);
  if (!debt) return { ok: false, error: 'debt-missing' };
  const account = target.db.accounts.find(a => a.id === req.account.account.id);
  if (!account || account.archived) return { ok: false, error: 'account-missing' };
  if (account.currency !== debt.currency || debt.currency !== req.debt.currency) {
    return { ok: false, error: 'currency-mismatch' };
  }
  const id = 'payment-' + paymentId;
  const kind = debt.direction === 'owed' ? 'income' : 'expense';
  const existing = target.db.txs.find(tx => tx.id === id);
  if (existing) {
    if (existing.accountId !== account.id || existing.amount !== amount || existing.kind !== kind ||
        existing.paymentDebtId !== debt.id || existing.paymentSpaceId !== debtSpaceId) {
      return { ok: false, error: 'payment-conflict' };
    }
    return { ok: true, paid: debt.paid, remaining: debt.amount - debt.paid };
  }
  if (debt.paid !== req.debt.paid) return { ok: false, error: 'stale-debt' };
  if (amount > debt.amount - debt.paid) return { ok: false, error: 'exceeds-remaining' };
  const paid = debt.paid + amount;
  const tx: Tx = {
    id, kind, amount, currency: debt.currency, accountId: account.id,
    paymentDebtId: debt.id, paymentSpaceId: debtSpaceId,
    categoryId: kind === 'income' ? 'cat-other-in' : 'cat-other',
    note: req.note ?? `${debt.person} · ${kind === 'income' ? 'debt collection' : 'debt payment'}`,
    date: todayISO(),
  };
  const rate = snapshotRate(target.db.settings, debt.currency);
  if (rate) tx.appliedRate = rate;
  const updated = { ...source.db, debts: source.db.debts.map(d => d.id === debt.id ? { ...d, paid } : d) };
  const changes = new Map([[debtSpaceId, updated]]);
  // Account balances are derived from transactions, never incremented separately.
  changes.set(accountSpaceId, { ...(changes.get(accountSpaceId) ?? target.db), txs: [tx, ...target.db.txs] });
  await commitPaymentSpaces(changes);
  return { ok: true, paid, remaining: debt.amount - paid };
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
