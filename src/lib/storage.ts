import { isLinkedRole, restoreTransferGroups } from './transfer-group';
import { bump } from '../core/epoch';
import { KeyReadError } from './key-read-guard';
import {
  assertStandaloneWrite,
  assertLedgerWritable, commitMixedLedger, commitRecords, isLedgerLocked, lockLedger,
  markLedgerVerified, MIXED_LEDGER_PENDING_KEY, withLedgerWrite, withMixedLedgerRead,
} from './ledger-commit';
import { Platform } from 'react-native';
import { browserLedger, eraseWebKey } from './web-ledger';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Account, AppliedRate, Budget, Category, Currency, CurrencyRates, Debt, Goal, RateMarket, RatePoint, RateQuote, ReceiptRef, RecurringRule, Settings, Tx, TxSplit, DB } from './types';
import { CURRENCY_ORDER, assertMoneyMinor } from './money';
import { boundedBackupText, MAX_BACKUP_BYTES } from './backup-bounds';
import { normalizeThemePreference } from './theme';
import { normalizeBiometricPreference } from './biometric';
import {
  clearCryptState,
  decryptText,
  deleteSecureKeyAsync,
  encryptText,
  isEncryptedPayload,
  encryptRecovery,
  decryptRecovery,
  demoteToFallback,
  getRecoveryStorageKey,
  RECOVERY_STORAGE_KEY,
  setCryptProfileScope,
} from './guarded-crypt';
import { cleanupCacheDir, clearAllReceiptDirs } from './cleanup';
import { clearPin } from './pin-access';
import {
  getActiveProfileId,
  BundleValidationError,
  ACTIVE_PROFILE_KEY,
  listProfiles,
  profileDataKey,
  PROFILES_KEY,
} from './profiles';
import { loadBackups, saveDailyBackup, setBackupProfileScope } from './backups';
import { runIntegrityCheck, type IntegrityReport } from './analytics';
import {
  applyLanguagePrefsToSettings,
  isLanguageChosen,
} from './language-prefs';
import {
  LEDGER_SOURCE_KEY,
  LEGACY_LEDGER_SPACE,
  getLedgerSource,
  isLiveLedgerSupported,
  type LedgerSource,
} from './ledger-source';
import {
  activateLiveLedger,
  compareLedgers,
  commitLiveLedger,
  commitLiveLedgers,
  migrateLiveLedger,
  purgeAllLiveLedgers,
  readLiveLedger,
  restoreLiveLedgersSnapshot,
  rollbackLiveLedger,
  type LiveMigrationReport,
} from '../db/live-ledger';
import { ensureSpaceCryptoKeys } from '../db/sqlite-crypto';

/** مفتاح البيانات القديم (مستخدم واحد) — يبقى مصدر ترحيل أول شخصية */
export const LEGACY_KEY = 'mahfazati.db.v1';

/**
 * مفتاح البيانات النشط: مفتاح الشخصية الحالية إن وُجدت، وإلا المفتاح القديم.
 * يضبطه setProfileScope عند الإقلاع أو تبديل الشخصية قبل أي قراءة/كتابة.
 */
let activeKey = LEGACY_KEY;
let activeProfileId: string | null = null;
let scopeRevision = 0;

export function setProfileScope(profileId: string | null): void {
  if (activeProfileId !== profileId) {
    scopeRevision += 1;
    bump('space-switch');
  }
  activeProfileId = profileId;
  activeKey = profileId ? profileDataKey(profileId, 'db.v2') : LEGACY_KEY;
  setCryptProfileScope(profileId);
  setBackupProfileScope(profileId);
}

export function getProfileScope(): string | null {
  return activeProfileId;
}

export function getProfileStorageKey(baseKey: string): string {
  return activeProfileId ? profileDataKey(activeProfileId, baseKey) : `mahfazati.${baseKey}`;
}

export function getActiveDataKey(): string {
  return activeKey;
}

/** سقف المبلغ بأصغر وحدة: 10^15 = مليون مليار ليرة — يمنع الأرقام الخيالية */
export const MAX_AMOUNT_MINOR = 1_000_000_000_000_000;
/** سقف أجزاء تقسيم الحركة الواحدة — تقسيم واقعي لا يتحول لملف مفتوح */
const MAX_TX_SPLITS = 20;
/** سقف نقاط سجل أسعار الصرف المحفوظة (≈ سنة كاملة لخمس عملات وسوقين) */
export const MAX_RATE_POINTS = 3000;

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'cat-food', name: 'طعام', kind: 'expense', color: '#F97316', emoji: '🍽️' },
  { id: 'cat-transport', name: 'مواصلات', kind: 'expense', color: '#317058', emoji: '🚕' },
  { id: 'cat-bills', name: 'فواتير', kind: 'expense', color: '#8B5CF6', emoji: '🧾' },
  { id: 'cat-home', name: 'منزل', kind: 'expense', color: '#14B8A6', emoji: '🏠' },
  { id: 'cat-health', name: 'صحة', kind: 'expense', color: '#EF4444', emoji: '🩺' },
  { id: 'cat-study', name: 'تعليم', kind: 'expense', color: '#6366F1', emoji: '📚' },
  { id: 'cat-shopping', name: 'تسوق', kind: 'expense', color: '#EC4899', emoji: '🛍️' },
  { id: 'cat-fun', name: 'ترفيه', kind: 'expense', color: '#F59E0B', emoji: '🎬' },
  { id: 'cat-other', name: 'أخرى', kind: 'expense', color: '#64748B', emoji: '📦' },
  { id: 'cat-salary', name: 'راتب', kind: 'income', color: '#16A34A', emoji: '💼' },
  { id: 'cat-freelance', name: 'عمل حر', kind: 'income', color: '#10B981', emoji: '🛠️' },
  { id: 'cat-gift', name: 'هدية', kind: 'income', color: '#22C55E', emoji: '🎁' },
  { id: 'cat-other-in', name: 'أخرى', kind: 'income', color: '#0D9488', emoji: '➕' },
];

export function defaultRates(): Settings['rates'] {
  return {
    SYP: {
      parallel: { buy: 1, sell: 1, source: 'أصل', manual: true },
      official: { buy: 1, sell: 1, source: 'أصل', manual: true },
    },
  };
}

export function defaultDB(): DB {
  return {
    version: 2,
    accounts: [
      { id: 'acc-cash', name: 'نقداً', kind: 'cash', currency: 'SYP', opening: 0 },
      { id: 'acc-cash-usd', name: 'نقداً دولار', kind: 'cash', currency: 'USD', opening: 0 },
    ],
    txs: [],
    debts: [],
    goals: [],
    budgets: [],
    recurring: [],
    rateHistory: [],
    categories: DEFAULT_CATEGORIES,
    settings: {
      // 🎨 v3.9.2: التثبيت الجديد يتبع وضع الجهاز تلقائياً (فاتح/داكن).
      // اختيار المستخدم الصريح يُحفظ كما هو ولا يُغيَّر بأي ترحيل.
      theme: 'system',
      baseCurrency: 'SYP',
      preferredMarket: 'parallel',
      biometricPreference: 'auto',
      rates: defaultRates(),
      // تثبيت جديد = لم يختر لغته بعد → نافذة أول تشغيل تظهر مرة واحدة
      hasChosenLanguage: false,
    },
  };
}

/**
 * هل نافذة اختيار اللغة الأولى مطلوبة؟ (true = نعم)
 *
 * المنطق الوحيد المسموح: `true` إلا إذا كان `settings?.hasChosenLanguage === true`.
 * أي قيمة أخرى — `false` صريحة، أو `undefined`، أو `null`، أو إعدادات غائبة
 * أصلاً، أو قيمة فاسدة (نص/عدد) — تعني «اعرض النافذة». الفشل الآمن هنا مقصود:
 * عرض النافذة مرة واحدة أخفّ ضرراً من ترك مستخدم جديد أمام واجهة بلغة لم يخترها.
 *
 * دالة نقية بلا قراءة تخزين ولا React، حتى تُستدعى من البوابة أو من الاختبارات
 * بنفس النتيجة. لا تُغيّر سلوك `loadDB`/`mergeSettings`: ترقية المستخدم القائم
 * تتم هناك (`migrateSettings`) وتبقى كما هي.
 */
export function shouldShowLanguageFirstRun(
  settings: { hasChosenLanguage?: boolean } | null | undefined
): boolean {
  // 🈯 v3.9.1: العلم العالمي (مفتاح `mahfazati.locale.chosen.v1`) يُقرأ أيضاً، فمساحة
  // جديدة لم تُخزَّن لها إعدادات بعد لا تُعيد فتح النافذة إذا اختار المستخدم لغته سابقاً.
  if (isLanguageChosen()) return false;
  return settings?.hasChosenLanguage === true ? false : true;
}

/**
 * مخزون جديد لمساحة لم يُكتب لها شيء بعد: الافتراضي + تفضيلات اللغة العالمية.
 * الغرض: ألا تُسأل مساحة جديدة عن اللغة التي اختارها المستخدم مرة واحدة (v3.9.1).
 */
export function freshDB(): DB {
  const base = defaultDB();
  return { ...base, settings: applyLanguagePrefsToSettings(base.settings) };
}

/* ============ أدوات التحقق العميق (استيراد + تحميل) ============ */

function capAmount(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const v = Math.round(value);
  if (v < 0 || v > MAX_AMOUNT_MINOR) return null;
  return v;
}

/**
 * حارس الوحدات الصغرى **قبل أي كتابة على القرص**.
 *
 * يمشي على كل مبلغ في القاعدة (أرصدة افتتاحية، حركات، تحويلات، تقسيمات، ديون
 * ودفعاتها، أهداف، موازنات، قواعد متكرّرة) ويستدعي `assertMoneyMinor` — الذي يقبل
 * فقط `Number.isSafeInteger` داخل السقف ويرمي `RangeError` بوسم الحقل.
 *
 * الغاية: أن تبقى الحماية فعّالة **وقت التشغيل** لا في الاختبارات فقط. `saveDB` تستدعي هذا
 * الحارس أولاً، فقيمة كسرية أو خارج السقف لا تُشفَّر ولا تُكتب إطلاقاً (fail-closed)،
 * بينما البيانات المحمَّلة والمستوردة تمرّ أصلاً عبر `capAmount` فتُقرَّب قبل الحفظ.
 */
export function assertDbMoneyMinor(db: DB): void {
  for (const account of db.accounts) {
    assertMoneyMinor(account.opening, `account.opening:${account.id}`);
  }
  for (const tx of db.txs) {
    if (tx.transferFx?.commissionMinor !== undefined) {
      if (assertMoneyMinor(tx.transferFx.commissionMinor,'commission')<0) throw RangeError('negative-commission');
    }
    assertMoneyMinor(tx.amount, `tx.amount:${tx.id}`);
    if (tx.toAmount !== undefined) assertMoneyMinor(tx.toAmount, `tx.toAmount:${tx.id}`);
    if (tx.splits) {
      for (const split of tx.splits) {
        assertMoneyMinor(split.amount, `tx.split.amount:${tx.id}:${split.id}`);
      }
    }
  }
  for (const debt of db.debts) {
    assertMoneyMinor(debt.amount, `debt.amount:${debt.id}`);
    assertMoneyMinor(debt.paid, `debt.paid:${debt.id}`);
  }
  for (const goal of db.goals) {
    assertMoneyMinor(goal.target, `goal.target:${goal.id}`);
    assertMoneyMinor(goal.saved, `goal.saved:${goal.id}`);
  }
  for (const budget of db.budgets) {
    assertMoneyMinor(budget.capMinor, `budget.capMinor:${budget.id}`);
  }
  for (const rule of db.recurring) {
    assertMoneyMinor(rule.amount, `recurring.amount:${rule.id}`);
  }
}

function boundedString(value: unknown, min: number, max: number): string | null {
  if (typeof value !== 'string') return null;
  const s = value.trim();
  if (s.length < min || s.length > max) return null;
  return s;
}

export function isValidDueDate(value: string): boolean {
  const datePart = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return false;
  const [year, month, day] = datePart.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return false;
  }
  if (value.length === 10) return true;
  return (
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    !Number.isNaN(Date.parse(value))
  );
}

function isValidCurrency(value: unknown): value is Currency {
  return CURRENCY_ORDER.includes(value as Currency);
}

/** لقطة سعر مجمّدة داخل حركة — بلا كسور خيالية ولا قيم سالبة */
function sanitizeAppliedRate(raw: unknown): AppliedRate | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const buy = Number(r.buy);
  const sell = Number(r.sell);
  if (!Number.isFinite(buy) || !Number.isFinite(sell)) return null;
  if (buy <= 0 || sell <= 0 || buy > 1e9 || sell > 1e9) return null;
  const market: RateMarket = r.market === 'official' ? 'official' : 'parallel';
  const at = typeof r.at === 'string' ? boundedString(r.at, 4, 40) : null;
  return { buy, sell, market, at: at ?? new Date().toISOString() };
}

/**
 * أجزاء تقسيم الحركة — معرّفات فريدة، تصنيفات غير فارغة، مبالغ صحيحة موجبة،
 * بحد أقصى ٢٠ جزءاً. أي جزء تالف يُسقَط وحده ولا يُسقِط الحركة.
 */
function sanitizeSplits(raw: unknown): TxSplit[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: TxSplit[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const s = entry as Record<string, unknown>;
    const id = boundedString(s.id, 1, 64);
    const categoryId = boundedString(s.categoryId, 1, 64);
    const amount = capAmount(s.amount);
    if (!id || !categoryId || amount === null || amount <= 0) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    const split: TxSplit = { id, categoryId, amount };
    const note = s.note == null ? undefined : boundedString(s.note, 1, 300);
    if (note) split.note = note;
    out.push(split);
    if (out.length >= MAX_TX_SPLITS) break;
  }
  return out;
}

/** مرجع إيصال — اسم ملف مسطّح فقط (يمنع أي اجتياز مسار) */
function sanitizeReceipt(raw: unknown): ReceiptRef | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const fileName = boundedString(r.fileName, 1, 80);
  if (!fileName || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(fileName)) return null;
  if (fileName.includes('..')) return null;
  const mime = boundedString(r.mime, 3, 60) ?? 'image/jpeg';
  const bytes = capAmount(r.bytes ?? 0) ?? 0;
  const addedAt = typeof r.addedAt === 'string' ? boundedString(r.addedAt, 4, 40) : null;
  return { fileName, mime, bytes, addedAt: addedAt ?? new Date().toISOString() };
}

/** سجل أسعار الصرف: نقاط صالحة فقط، مرتّبة زمنياً، ومقصوصة على السقف */
function sanitizeRateHistory(raw: unknown): RatePoint[] {
  if (!Array.isArray(raw)) return [];
  const out: RatePoint[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    const day = boundedString(p.day, 10, 10);
    if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    if (!isValidCurrency(p.currency)) continue;
    const buy = Number(p.buy);
    const sell = Number(p.sell);
    if (!Number.isFinite(buy) || !Number.isFinite(sell)) continue;
    if (buy <= 0 || sell <= 0 || buy > 1e9 || sell > 1e9) continue;
    const market: RateMarket = p.market === 'official' ? 'official' : 'parallel';
    const at = typeof p.at === 'string' ? boundedString(p.at, 4, 40) : null;
    const source = typeof p.source === 'string' ? boundedString(p.source, 1, 120) : null;
    const point: RatePoint = {
      day,
      currency: p.currency,
      market,
      buy,
      sell,
      at: at ?? `${day}T00:00:00.000Z`,
    };
    if (source) point.source = source;
    out.push(point);
  }
  return out.slice(-MAX_RATE_POINTS);
}

function sanitizeAccount(raw: unknown): Account | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  const id = boundedString(a.id, 1, 64);
  const name = boundedString(a.name, 1, 120);
  const kind = a.kind === 'cash' || a.kind === 'bank' || a.kind === 'wallet' ? a.kind : null;
  const opening = capAmount(a.opening ?? 0);
  if (!id || !name || !kind || opening === null) return null;
  if (!isValidCurrency(a.currency)) return null;
  const account: Account = { id, name, kind, currency: a.currency, opening };
  if (typeof a.archived === 'boolean') account.archived = a.archived;
  return account;
}

function sanitizeTx(raw: unknown): Tx | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Record<string, unknown>;
  const id = boundedString(t.id, 1, 64);
  const kind = t.kind === 'expense' || t.kind === 'income' || t.kind === 'transfer' ? t.kind : null;
  const amount = capAmount(t.amount);
  const accountId = boundedString(t.accountId, 1, 64);
  const date = boundedString(t.date, 4, 40);
  if (!id || !kind || amount === null || !accountId || !date) return null;
  if (!isValidCurrency(t.currency)) return null;
  const note = t.note == null ? undefined : boundedString(t.note, 1, 300);
  const categoryId = t.categoryId == null ? undefined : boundedString(t.categoryId, 1, 64);
  const tx: Tx = { id, kind, amount, currency: t.currency, accountId, date };
  if (id.startsWith('payment-') || t.paymentDebtId || t.paymentSpaceId) {
    tx.paymentDebtId = boundedString(t.paymentDebtId, 1, 64) ?? undefined;
    tx.paymentSpaceId = boundedString(t.paymentSpaceId, 1, 64) ?? undefined;
  }
  if (note) tx.note = note;
  if (categoryId) tx.categoryId = categoryId;
  if (kind === 'transfer') {
    const toAccountId = boundedString(t.toAccountId, 1, 64);
    const toAmount = capAmount(t.toAmount);
    if (!toAccountId || toAmount === null || toAmount === 0) return null;
    if (toAccountId === accountId) return null;
    tx.toAccountId = toAccountId;
    tx.toAmount = toAmount;
    const fx = t.transferFx as Tx['transferFx'];
    if (fx && isValidCurrency(fx.currency) && fx.currency !== tx.currency &&
        Number.isFinite(fx.rate) && fx.rate > 0 && Number.isFinite(fx.referenceRate) && fx.referenceRate >= 0 &&
        Number.isSafeInteger(fx.referenceMinor) && fx.referenceMinor >= 0) {
      const commission=fx.commissionMinor;
      if (commission!==undefined && (!Number.isSafeInteger(commission) || commission<0 || commission>MAX_AMOUNT_MINOR))
        throw Error('invalid-commission');
      if(fx.referenceMinor>MAX_AMOUNT_MINOR) throw Error('invalid-reference');
      if(t.transferGroupId===id || commission) tx.transferGroupId=id;
      tx.transferFx = { ...(commission!==undefined ? {commissionMinor:commission}:{}), currency:fx.currency, rate:fx.rate, referenceRate:fx.referenceRate,
        referenceMinor:fx.referenceMinor, differenceMinor:fx.referenceMinor ? fx.referenceMinor - toAmount : 0 };
    }
  }
  if (Number.isNaN(new Date(date).getTime())) return null;
  const appliedRate = sanitizeAppliedRate(t.appliedRate);
  if (appliedRate) tx.appliedRate = appliedRate;
  const receipt = sanitizeReceipt(t.receipt);
  if (receipt) tx.receipt = receipt;
  // تقسيم الحركة ينجو من الحفظ/التحميل/الاستيراد — بدونه تفقد التقارير نسب التصنيفات
  if (kind!=='transfer' && (t.linkedTransferRole!==undefined || t.affectsBalance===false)) {
    const group=boundedString(t.transferGroupId,1,64);
    if (!isLinkedRole(t.linkedTransferRole) || !group || group===id || t.affectsBalance!==false) throw Error('invalid-linked-transfer');
    tx.transferGroupId=group;
    tx.linkedTransferRole=t.linkedTransferRole;
    tx.affectsBalance=false;
    delete tx.receipt;
    return tx;
  }
  const splits = sanitizeSplits(t.splits);
  if (splits.length) tx.splits = splits;
  return tx;
}

function sanitizeDebt(raw: unknown): Debt | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Record<string, unknown>;
  const id = boundedString(d.id, 1, 64);
  const person = boundedString(d.person, 1, 120);
  const amount = capAmount(d.amount);
  const paid = capAmount(d.paid ?? 0);
  const date = boundedString(d.date, 4, 40);
  const direction = d.direction === 'owed' || d.direction === 'owing' ? d.direction : null;
  if (!id || !person || !direction || amount === null || paid === null || !date) return null;
  if (!isValidCurrency(d.currency)) return null;
  if (paid > amount) return null;
  const debt: Debt = { id, direction, person, amount, paid, currency: d.currency, date };
  if (d.hasLinkedPayments === true) debt.hasLinkedPayments = true;
  const note = d.note == null ? undefined : boundedString(d.note, 1, 300);
  if (note) debt.note = note;
  if (typeof d.archived === 'boolean') debt.archived = d.archived;
  if (typeof d.dueDate === 'string') {
    const dueDate = boundedString(d.dueDate, 10, 40);
    if (dueDate && isValidDueDate(dueDate)) debt.dueDate = dueDate;
  }
  return debt;
}

function sanitizeGoal(raw: unknown): Goal | null {
  if (!raw || typeof raw !== 'object') return null;
  const g = raw as Record<string, unknown>;
  const id = boundedString(g.id, 1, 64);
  const name = boundedString(g.name, 1, 120);
  const target = capAmount(g.target);
  const saved = capAmount(g.saved ?? 0);
  if (!id || !name || target === null || saved === null) return null;
  if (!isValidCurrency(g.currency)) return null;
  const goal: Goal = { id, name, target, saved, currency: g.currency };
  const note = g.note == null ? undefined : boundedString(g.note, 1, 300);
  if (note) goal.note = note;
  return goal;
}

function sanitizeCategory(raw: unknown): Category | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Record<string, unknown>;
  const id = boundedString(c.id, 1, 64);
  const name = boundedString(c.name, 1, 60);
  const kind = c.kind === 'expense' || c.kind === 'income' ? c.kind : null;
  const color = boundedString(c.color, 1, 32) ?? '#317058';
  const emoji = boundedString(c.emoji, 1, 16) ?? '🏷️';
  if (!id || !name || !kind) return null;
  return { id, name, kind, color, emoji };
}

/** ترقية إعدادات النسخة ١ (rateBuy/rateSell) إلى جدول الأسعار الجديد */
function migrateSettings(rawSettings: Record<string, unknown>, base: Settings): Settings {
  const next: Settings = { ...base, ...(rawSettings as Partial<Settings>) };

  // نسخة ١: حقلان rateBuy/rateSell بسعر الدولار السودا — ننقلهما إلى جدول الأسعار
  const oldBuy = Number((rawSettings as { rateBuy?: number }).rateBuy);
  const oldSell = Number((rawSettings as { rateSell?: number }).rateSell);
  const hasOldUsd = Number.isFinite(oldBuy) && oldBuy > 0 && Number.isFinite(oldSell) && oldSell > 0;

  if (!next.rates || typeof next.rates !== 'object') next.rates = {};
  if (hasOldUsd && !next.rates.USD) {
    next.rates.USD = {
      parallel: {
        buy: Number(oldBuy.toFixed(2)),
        sell: Number(oldSell.toFixed(2)),
        source: 'ترقية من النسخة السابقة',
        manual: true,
      },
      official: { buy: 0, sell: 0, manual: true },
    };
  }

  // ضمان وجود الليرة 1/1 دائماً
  if (!next.rates.SYP) next.rates.SYP = defaultRates().SYP;

  next.baseCurrency = 'SYP';
  next.preferredMarket = next.preferredMarket === 'official' ? 'official' : 'parallel';
  /**
   * 🎨 v3.9.2: التفضيل الصريح (`light`/`dark`) يبقى حرفياً — لا ترحيل يغيّر اختيار
   * المستخدم. أي قيمة أخرى (غياب في نسخة قديمة أو محتوى فاسد) تصير `system`
   * فيتبع التطبيق وضع الجهاز بدل تثبيت الداكن عليه.
   */
  next.theme = normalizeThemePreference(next.theme);
  // إعدادات الأمان إجبارياً منطقية صحيحة
  next.lockEnabled = next.lockEnabled === true;
  next.biometricEnabled = next.lockEnabled && next.biometricEnabled === true;
  next.pinLockEnabled = next.lockEnabled && (next.pinLockEnabled !== false || !next.biometricEnabled);
  next.biometricPreference = normalizeBiometricPreference(next.biometricPreference);
  next.hideAmounts = next.hideAmounts === true;
  // بطاقة الأسعار مطويّة افتراضياً في v3.6.0: الغياب يعني مطويّة، فلا ترحيل مطلوب
  next.rateCardCollapsed = next.rateCardCollapsed !== false;
  next.welcomed = next.welcomed === true;
  if (typeof next.userName !== 'string' || next.userName.length > 80) next.userName = undefined;

  /**
   * 🈯 لغة أول تشغيل — `hasChosenLanguage` (نافذة الاختيار تظهر **مرة واحدة** في عمر التثبيت).
   *
   * ⚠️ نقرأ القيمة من `rawSettings` الخام لا من `next` المدموج: `base` (من `defaultDB()`)
   * يحمل أصلاً `false` لأن التثبيت الجديد يحتاج النافذة، فلو قرأنا `next` لظهر الحقل
   * منطقياً `false` دائماً — بما في ذلك للمستخدم القديم، فيُقفل عليه التطبيق بنافذة
   * لم يرها في حياته. الحقل الصريح في المخزون المحفوظ هو الحقيقة الوحيدة.
   *
   * ثلاث حالات:
   *  - قيمة صريحة `true`/`false` محفوظة → تُحترم كما هي (اختيار المستخدم واختياره فقط).
   *  - إعدادات محفوظة موجودة (وليست فارغة) بلا الحقل = نسخة قديمة سبق له العمل بالتطبيق
   *    → `true` فلا يُسأل عن لغة كان يعمل بها ضمناً، ولا يُحبَس أمام شاشة جديدة.
   *  - إعدادات فارغة تماماً = تثبيت جديد → `false` فتظهر النافذة قبل أي تنقّل.
   */
  const freshInstall = Object.keys(rawSettings ?? {}).length === 0;
  const rawHasChosenLanguage = (rawSettings as { hasChosenLanguage?: unknown })?.hasChosenLanguage;
  if (typeof rawHasChosenLanguage === 'boolean') {
    next.hasChosenLanguage = rawHasChosenLanguage; // احترام القيمة الصريحة
  } else {
    next.hasChosenLanguage = !freshInstall;
  }
  return next;
}

function sanitizeRates(rates: Settings['rates']): Settings['rates'] {
  const clean: Settings['rates'] = {};
  for (const code of CURRENCY_ORDER) {
    const entry = rates[code];
    if (!entry || typeof entry !== 'object') continue;
    const asQuote = (q: unknown): RateQuote | undefined => {
      if (!q || typeof q !== 'object') return undefined;
      const { buy, sell } = q as { buy?: number; sell?: number };
      const b = Number(buy);
      const s = Number(sell);
      if (!Number.isFinite(b) || !Number.isFinite(s)) return undefined;
      if (b < 0 || b > 1e9 || s < 0 || s > 1e9) return undefined;
      return { ...(q as RateQuote), buy: b, sell: s };
    };
    const parallel = asQuote((entry as CurrencyRates).parallel);
    const official = asQuote((entry as CurrencyRates).official);
    if (parallel || official) {
      clean[code] = {
        parallel: parallel ?? { buy: 0, sell: 0, manual: true },
        official: official ?? { buy: 0, sell: 0, manual: true },
      };
    }
  }
  if (!clean.SYP) clean.SYP = defaultRates().SYP;
  return clean;
}

function sanitize(raw: unknown): DB {
  const base = defaultDB();
  if (!raw || typeof raw !== 'object') return base;
  const db = raw as Partial<DB>;
  const rawSettings = (db.settings ?? {}) as Record<string, unknown>;
  // 🈯 v3.9.1: تفضيلات اللغة العالمية تُدمج بعد الترقية — فكل مساحة (قديمة أو جديدة)
  // ترى اختيار المستخدم الواحد، ولا تعود النافذة عند التنقل بين المساحات.
  const settings = applyLanguagePrefsToSettings(migrateSettings(rawSettings, base.settings));
  settings.rates = sanitizeRates(settings.rates);
  const accounts = (Array.isArray(db.accounts) ? db.accounts : [])
    .map(sanitizeAccount)
    .filter((a): a is Account => a !== null);
  return {
    version: 2,
    ledgerSources: Array.isArray(db.ledgerSources) ? db.ledgerSources.filter(id=>typeof id==='string') : undefined,
    accounts: accounts.length ? accounts : base.accounts,
    budgets: (Array.isArray(db.budgets) ? db.budgets : [])
      .map(sanitizeBudget)
      .filter((b): b is Budget => b !== null),
    recurring: (Array.isArray(db.recurring) ? db.recurring : [])
      .map(sanitizeRecurring)
      .filter((r): r is RecurringRule => r !== null),
    rateHistory: sanitizeRateHistory(db.rateHistory),
    // لا نقتطع سجل الحركات الصالحة عند التحميل أو الاستعادة أو الاستيراد.
    txs: restoreTransferGroups((Array.isArray(db.txs) ? db.txs : [])
      .map(sanitizeTx)
      .filter((t): t is Tx => t !== null)),
    debts: (Array.isArray(db.debts) ? db.debts : [])
      .map(sanitizeDebt)
      .filter((d): d is Debt => d !== null),
    goals: (Array.isArray(db.goals) ? db.goals : [])
      .map(sanitizeGoal)
      .filter((g): g is Goal => g !== null),
    categories: (() => {
      const cats = (Array.isArray(db.categories) ? db.categories : [])
        .map(sanitizeCategory)
        .filter((c): c is Category => c !== null);
      return cats.length ? cats : base.categories;
    })(),
    settings,
  };
}

/** سقف الميزانية الشهرية: من فلس حتى مليار مليار ليرة */
function sanitizeBudget(raw: unknown): Budget | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as Record<string, unknown>;
  const id = boundedString(b.id, 1, 64);
  const categoryId = boundedString(b.categoryId, 1, 64);
  const month = boundedString(b.month, 7, 7);
  const cap = capAmount(b.capMinor);
  if (!id || !categoryId || !month || !/^\d{4}-\d{2}$/.test(month) || !cap) return null;
  return { id, categoryId, month, capMinor: cap };
}

function sanitizeRecurring(raw: unknown): RecurringRule | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = boundedString(r.id, 1, 64);
  const name = boundedString(r.name, 1, 120);
  const kind = r.kind === 'expense' || r.kind === 'income' ? r.kind : null;
  const amount = capAmount(r.amount);
  const accountId = boundedString(r.accountId, 1, 64);
  if (!id || !name || !kind || !amount || !accountId) return null;
  if (!isValidCurrency(r.currency)) return null;
  const dayOfMonth =
    typeof r.dayOfMonth === 'number' && Number.isInteger(r.dayOfMonth) && r.dayOfMonth >= 1 && r.dayOfMonth <= 31
      ? r.dayOfMonth
      : null;
  const lastRun = typeof r.lastRun === 'string' ? boundedString(r.lastRun, 1, 40) : null;
  const note = r.note == null ? undefined : boundedString(r.note, 1, 300) ?? undefined;
  const categoryId = r.categoryId == null ? undefined : boundedString(r.categoryId, 1, 64) ?? undefined;
  return { id, kind, name, amount, currency: r.currency, accountId, categoryId, dayOfMonth, lastRun, note };
}

export interface LoadResult {
  error?: 'space-forbidden' | 'snapshot-unavailable';
  db: DB;
  /** false = البيانات المحفوظة تالفة/غير قابلة للقراءة — نمنع الحفظ فوقها تلقائياً */
  ok: boolean;
}

/** يضمن أن تنظيف الكاش يحدث مرة واحدة فقط في الجلسة (لا وسط عملية حفظ/قراءة جارية) */
let bootCacheCleanupStarted = false;

/**
 * تنظيف مرة واحدة عند الإقلاع: نسخ المستندات/الصور المؤقتة في الكاش لا تتراكم.
 * fire-and-forget مقصود: بطء الملفات أو فشلها لا يؤخر ظهور البيانات ولا يمنع الإقلاع
 * (وحدة cleanup لا ترمي أبداً، فالمؤجل لا ينتج عنه رفض غير معالَج).
 */
function scheduleBootCacheCleanup(): void {
  if (bootCacheCleanupStarted) return;
  bootCacheCleanupStarted = true;
  void cleanupCacheDir();
}

/* ==================== فحص سلامة قاعدة البيانات (أفضل جهد) ==================== */

/** آخر تقرير سلامة في هذه الجلسة — تقرأه لوحة التشخيص/الاختبارات */
let lastIntegrityReport: IntegrityReport | null = null;
/** الفحص يُجدول مرة واحدة لكل جلسة، فلا يتكرر مع كل تحميل */
let bootIntegrityChecked = false;

export function getLastIntegrityReport(): IntegrityReport | null {
  return lastIntegrityReport;
}

/**
 * فحص سلامة **مؤجَّل** على البيانات المحمَّلة أصلاً — لا قراءة ثانية ولا تعديل.
 *
 * قواعد التصميم:
 *  - يُجدول مرة واحدة فقط (علم `bootIntegrityChecked`) فلا تكلفة متكررة عند تبديل الشاشات.
 *  - يعمل داخل وعد مؤجل، فلا يؤخر أول رسم ولا يحجب `loadDB`.
 *  - مغلَّف بـtry/catch كاملاً: فشل الفحص (بيانات غريبة، ذاكرة) لا يمنع الإقلاع ولا يرمي.
 *  - لا يُشغَّل على مخزون استُعيد من نسخة تالفة (`ok === false`): أرقامه غير موثوقة
 *    أصلاً، والمستخدم بحاجة لرسالة الاستعادة لا لإنذار سلامة إضافي.
 *  - لا يعدّل شيئاً: التقرير يُخزَّن للعرض فقط، والبيانات تبقى كما هي.
 */
function scheduleBootIntegrityCheck(db: DB, ok: boolean): void {
  if (!ok || bootIntegrityChecked) return;
  bootIntegrityChecked = true;
  void Promise.resolve()
    .then(() => {
      try {
        const report = runIntegrityCheck(db);
        lastIntegrityReport = report;
        if (!report.ok) {
          // تشخيص فقط — لا شيء يُصلَح تلقائياً ولا يُحذف
          console.warn(`[mahfazati] integrity: ${report.issues.length} issue(s)`);
        }
      } catch {
        // الفحص لا يعطّل التطبيق أبداً
      }
    })
    .catch(() => {});
}

/**
 * فحص سلامة عند الطلب: يقرأ المخزون عبر `loadDB` نفسها (بلا أي أثر جانبي على نطاق
 * الشخصية — لا `setProfileScope` ولا كتابة) ثم يفحص النتيجة بمحرّك `analytics`.
 *
 * يُستعمل من لوحة التشخيص/الاختبارات، وليس على مسار الواجهة الحرج.
 * لا يرمي أبداً: أي فشل قراءة يتحول إلى تقرير `ok: false` واحد.
 */
export async function runDatabaseIntegrityCheck(): Promise<IntegrityReport> {
  try {
    const { db, ok } = await loadDB();
    const report = runIntegrityCheck(db);
    if (!ok) {
      report.issues.unshift(
        'storage: the database could not be read and a fallback was loaded (corrupt or unreadable payload)'
      );
      report.ok = false;
    }
    lastIntegrityReport = report;
    return report;
  } catch {
    const report: IntegrityReport = {
      ok: false,
      issues: ['storage: the integrity check could not read the database'],
      accountsChecked: 0,
      txCount: 0,
    };
    lastIntegrityReport = report;
    return report;
  }
}

export async function loadDB(options: { explicitReload?: boolean } = {}): Promise<LoadResult> {
  const scope = getProfileScope();
  const revision = scopeRevision;
  try {
    return await withMixedLedgerRead(async () => {
      if (revision !== scopeRevision || (isLedgerLocked(scope) && !options.explicitReload)) {
        return { db: freshDB(), ok: false, error: 'snapshot-unavailable' };
      }
      let result = await loadDBInner();
      if (result.ok && scope && revision === scopeRevision) result = await joinOwnedLedger(result, scope);
      if (revision !== scopeRevision) return { db: freshDB(), ok: false, error: 'snapshot-unavailable' };
      if (!result.ok) lockLedger(scope);
      else if (options.explicitReload) markLedgerVerified(scope);
      scheduleBootIntegrityCheck(result.db, result.ok);
      return result;
    });
  } catch {
    if (revision === scopeRevision) lockLedger(scope);
    return { db: freshDB(), ok: false, error: 'snapshot-unavailable' };
  }
}

async function joinOwnedLedger(initial:LoadResult, primary:string): Promise<LoadResult> {
  try {
    const profiles = await listProfiles();
    const owner = profiles.find(row=>row.id === primary)?.userId;
    if (!owner) return initial;
    const siblings = profiles.filter(row=>row.userId === owner);
    if (siblings.length < 2) return initial;
    if (siblings[0].id !== primary || !await ownsSpace(primary)) throw Error('ledger-owner');
    let db = initial.db;
    for (const other of siblings.slice(1)) {
      if (db.ledgerSources?.includes(other.id)) continue;
      if (!await AsyncStorage.getItem(profileDataKey(other.id,'db.v2'))) continue;
      const snapshot = await readSpaceDBSnapshotInner(other.id);
      if (!snapshot.ok || activeProfileId !== primary) throw Error('ledger-unavailable');
      const { mergeLedger } = await import('./unified-ledger');
      const { copyLedgerReceipt } = await import('./receipts');
      db = mergeLedger(db, snapshot.db, other.id, (tx,nextId) => tx.receipt
        ? copyLedgerReceipt(tx.receipt,other.id,primary,nextId) : undefined);
    }
    if (db !== initial.db) {
      // Preserve the exact encrypted original before the first combined write.
      const key = profileDataKey(primary,'pre-ledger.v1');
      const original = await AsyncStorage.getItem(profileDataKey(primary,'db.v2'));
      if (original && !await AsyncStorage.getItem(key)) {
        const protectedCopy = isEncryptedPayload(original) ? original : await encryptText(original);
        if (!isEncryptedPayload(protectedCopy)) throw Error('ledger-copy');
        await AsyncStorage.setItem(key,protectedCopy);
        if (await AsyncStorage.getItem(key) !== protectedCopy) throw Error('ledger-copy');
      }
      if (activeProfileId !== primary || !await ownsSpace(primary)) throw Error('ledger-owner');
      assertDbMoneyMinor(db);
    }
    return {db,ok:true};
  } catch {
    return {db:initial.db,ok:false,error:'snapshot-unavailable'};
  }
}

async function loadDBInner(): Promise<LoadResult> {
  scheduleBootCacheCleanup();
  const liveSpace = getProfileScope() ?? LEGACY_LEDGER_SPACE;
  try {
    if (await isSqliteLedgerActive(liveSpace)) {
      const db = await readLiveLedger(liveSpace, { resolveKeys: ensureSpaceCryptoKeys });
      if (!db) return { db: freshDB(), ok: false, error: 'snapshot-unavailable' };
      return { db, ok: true };
    }
  } catch {
    // Never fall back to a stale payload if routing or SQLite itself is unreadable.
    return { db: freshDB(), ok: false, error: 'snapshot-unavailable' };
  }
  try {
    const raw = await AsyncStorage.getItem(activeKey);
    if (raw === null && !isLedgerLocked(getProfileScope())) return { db: freshDB(), ok: true };
    if (!raw) throw Error('ledger-missing');
    let text = raw;
    if (isEncryptedPayload(raw)) {
      try {
        text = await decryptText(raw);
      } catch (error) {
        if (error instanceof KeyReadError) throw error;
        // خدعة شاومي: مفتاح Keystore ضاع بعد إعادة التشغيل — نحاول بطاقة الاسترجاع
        // (مشفرة دائماً بالمفتاح المحلي المشتق) ثم ننتقل هادئاً لوضع fallback
        const recRaw = await AsyncStorage.getItem(getRecoveryStorageKey());
        if (recRaw) {
          const recText = await decryptRecovery(recRaw);
          const db = parseStoredLedger(recText);
          await demoteToFallback();
          return { db, ok: true };
        }
        throw new Error('المخزون المشفر غير قابل للقراءة وبلا بطاقة استرجاع');
      }
    }
    // غير مشفرة (نسخة قديمة) = تُقرأ كنص وتُشفَّر تلقائياً عند أول حفظ
    return { db: parseStoredLedger(text), ok: true };
  } catch (error) {
    if (error instanceof KeyReadError) return { db: freshDB(), ok: false };
    // حماية من الفقد: نحاول أولاً النسخ الداخلية اليومية، ثم صندوق الإنقاذ؛
    // لا نسمح بالحفظ فوق المخزون التالف إلا بعد نجاح الاستعادة أو تأكيد المستخدم
    // Keep the original and the last rescue snapshot intact while recovering.
    const restored = await tryRestoreFromBackups();
    if (restored) return { db: restored, ok: true };
    return { db: freshDB(), ok: false };
  }
}

/** محاولة استعادة من النسخ الداخلية اليومية ثم صندوق الإنقاذ — تستعمل للنجاة من مخزون تالف */async function tryRestoreFromBackups(): Promise<DB | null> {
  const candidates: Array<() => Promise<unknown>> = [
    async () => {
      const backups = await loadBackups();
      for (const entry of backups) {
        if (entry?.data && Array.isArray(entry.data.txs)) return entry.data;
      }
      return null;
    },
    async () => {
      const rescue = await AsyncStorage.getItem(getProfileStorageKey('db.rescue.v1'));
      if (!rescue) return null;
      const text = isEncryptedPayload(rescue) ? await decryptText(rescue) : rescue;
      return JSON.parse(text);
    },
  ];
  for (const get of candidates) {
    try {
      const parsed = await get();
      if (parsed && typeof parsed === 'object' && 'txs' in parsed && Array.isArray(parsed.txs)) {
        const db = isLedgerLocked(getProfileScope()) ? parseBundleLedger(parsed) : sanitize(parsed);
        // Only publish recovered data after the entire load (including sibling ledgers) succeeds.
        return db;
      }
    } catch {
      continue;
    }
  }
  return null;
}

const backupWarnings = new Set<string | null>();
const backupListeners = new Set<() => void>();
export function subscribeBackupWarning(listener: () => void) {
  backupListeners.add(listener);
  return () => { backupListeners.delete(listener); };
}
export function hasBackupWarning() { return backupWarnings.has(getProfileScope()); }
function noteBackupResult(scope: string | null, failed: boolean) {
  if (failed) backupWarnings.add(scope);
  else backupWarnings.delete(scope);
  for (const listener of backupListeners) listener();
}

async function ownsSpace(spaceId: string): Promise<boolean> {
  if (!spaceId) return false;
  const [active, profiles] = await Promise.all([getActiveProfileId(), listProfiles()]);
  if (!active || (activeProfileId && active !== activeProfileId)) return false;
  const owner = profiles.find(row => row.id === active)?.userId;
  return !!owner && profiles.some(row => row.id === spaceId && row.userId === owner);
}

/** هل الدفتر الحي لهذه المساحة على SQLite؟ (الويب يبقى دائماً على المحوّل الحالي) */
async function isSqliteLedgerActive(spaceId: string): Promise<boolean> {
  if (!isLiveLedgerSupported()) return false;
  return (await getLedgerSource(spaceId)) === 'sqlite';
}

/**
 * نسخ احتياطية ثانوية (مفتاح الاسترجاع + اللقطة اليومية) للمسار الصفّي.
 * تُنفَّذ **بعد** التزام SQLite وخارج معاملته في سلسلة خلفية لا تحجب نجاح الحفظ،
 * مع الاحتفاظ بنفس الصيغة القانونية وتحذير الفشل المستقل.
 */
const liveSecondaryQueues = new Map<string, Promise<void>>();

function scheduleLiveSecondaryBackup(
  spaceId: string,
  profileId: string | null,
  recoveryKey: string,
  snapshot: DB
): void {
  if (!isLiveLedgerSupported()) return;
  const previous = liveSecondaryQueues.get(spaceId) ?? Promise.resolve();
  const next = previous
    .then(async () => {
      try {
        const json = JSON.stringify(snapshot);
        await AsyncStorage.setItem(recoveryKey, await encryptRecovery(json));
      } catch {
        noteBackupResult(profileId, true);
      }
      try {
        await saveDailyBackup(snapshot, profileId);
      } catch {
        noteBackupResult(profileId, true);
      }
    })
    .catch(() => undefined);
  liveSecondaryQueues.set(spaceId, next);
  void next.then(() => {
    if (liveSecondaryQueues.get(spaceId) === next) liveSecondaryQueues.delete(spaceId);
  });
}

/** ينتظر اكتمال النسخ الاحتياطية الخلفية — للاختبارات والمسح الشامل */
export async function flushLiveSecondaryBackups(): Promise<void> {
  await Promise.all([...liveSecondaryQueues.values()]);
}

export async function saveDB(db: DB): Promise<void> {
  const scope = getProfileScope();
  const revision = scopeRevision;
  assertLedgerWritable(scope);
  return withLedgerWrite(async () => {
    if (revision !== scopeRevision) throw Error('space-changed');
    assertLedgerWritable(scope);
    await persistDB(db, revision);
  });
}

async function persistDB(db: DB, revision: number): Promise<void> {
  // Fail-Closed على المال: مبلغ كسري أو خارج السقف يوقف الكتابة قبل التشفير
  assertDbMoneyMinor(db);
  // Fail-Closed: التشفير شرط للكتابة. إذا تعذّر التشفير (وضع locked) لا نكتب شيئاً
  const dataKey = activeKey;
  const profileId = activeProfileId;
  const recoveryKey = getRecoveryStorageKey();
  const liveSpace = profileId ?? LEGACY_LEDGER_SPACE;
  if (await isSqliteLedgerActive(liveSpace)) {
    if (profileId && !(await ownsSpace(profileId))) throw Error('space-forbidden');
    if (revision !== scopeRevision) throw Error('space-changed');
    // المسار الصفّي: لا تسلسل ولا تشفير للدفتر كاملاً هنا — فرق واحد داخل معاملة.
    await commitLiveLedger(liveSpace, db, { resolveKeys: ensureSpaceCryptoKeys });
    // النسخ اليومي/بطاقة الاسترجاع تُصدَّر من الذاكرة بعد الالتزام، خارج المعاملة.
    scheduleLiveSecondaryBackup(liveSpace, profileId, recoveryKey, db);
    return;
  }
  // A queued autosave can predate a payment committed from another screen.
  const raw = await AsyncStorage.getItem(dataKey);
  if (raw !== null) {
    const text = isEncryptedPayload(raw) ? await decryptText(raw) : raw;
    const current = parseStoredLedger(text);
    const joined = db.ledgerSources?.some(id => !current.ledgerSources?.includes(id));
    assertStandaloneWrite(current, db, joined);
  }
  if (revision !== scopeRevision) throw Error('space-changed');
  const json = JSON.stringify(db);
  const payload = await encryptText(json);
  if (revision !== scopeRevision) throw Error('space-changed');
  await AsyncStorage.setItem(dataKey, payload);
  let partial = false;
  try {
    await AsyncStorage.setItem(recoveryKey, await encryptRecovery(json));
  } catch { partial = true; }
  try {
    await saveDailyBackup(db, profileId);
  } catch { partial = true; }
  noteBackupResult(profileId, partial);
}

/** فشل النسخة الثانوية يملك تنبيهه المستقل، ولا يعني فشل الكتابة الأساسية. */
export type AutoSaveError = 'primary-save-failed' | 'web-key-unavailable';

export async function autoSaveDB(db: DB): Promise<
  { ok: true } | { ok: false; error: AutoSaveError }
> {
  try {
    await saveDB(db);
    return { ok: true };
  } catch (error) {
    // لا تسجّل رسالة النظام أو المكدّس، فقد يتضمنان بيانات من المحفظة.
    // The persistent web notice owns this state. Logging it as an error also opens Expo's overlay.
    if (Platform.OS === 'web' && error instanceof Error && error.message.startsWith('crypto-locked:')) {
      return { ok: false, error: 'web-key-unavailable' };
    }
    const kind = error instanceof RangeError ? 'RangeError'
      : error instanceof TypeError ? 'TypeError'
      : error instanceof Error ? 'Error' : 'Unknown';
    console.error('[storage] primary-save-failed', kind);
    return { ok: false, error: 'primary-save-failed' };
  }
}

/* ============ M3: ترحيل الدفتر الحي إلى SQLite (بعلم ميزة) ============ */

/** المصدر الفعّال للمساحة النشطة (async افتراضياً، sqlite بعد ترحيل متحقَّق) */
export async function getActiveLedgerSource(): Promise<LedgerSource> {
  return getLedgerSource(getProfileScope() ?? LEGACY_LEDGER_SPACE);
}

async function writeEncryptedPreMigrationBackup(scope: string | null, raw: string): Promise<string> {
  const encrypted = isEncryptedPayload(raw);
  const payload = encrypted ? raw : await encryptText(raw);
  if (!isEncryptedPayload(payload) || (!encrypted && await decryptText(payload) !== raw)) {
    throw Error('pre-migration-backup-unverified');
  }
  for (let index = 0; ; index += 1) {
    const suffix = `ledger.pre-migration${index === 0 ? '' : `.${index}`}.v1`;
    const key = scope ? profileDataKey(scope, suffix) : `mahfazati.${suffix}`;
    const existing = await AsyncStorage.getItem(key);
    if (existing === payload || (!encrypted && existing && isEncryptedPayload(existing) &&
      await decryptText(existing).catch(() => null) === raw)) return key;
    if (existing !== null) continue; // Never replace a previous emergency copy.
    await AsyncStorage.setItem(key, payload);
    if (await AsyncStorage.getItem(key) !== payload) throw Error('pre-migration-backup-unverified');
    return key;
  }
}

/** Only prefer defaults for collections absent from old formats, never for lost financial rows. */
async function reconciledMigrationSource(raw: string): Promise<DB> {
  const text = isEncryptedPayload(raw) ? await decryptText(raw) : raw;
  const parsed = JSON.parse(text);
  if (!parsed || ![1, 2].includes(parsed.version) || !Array.isArray(parsed.accounts) || !Array.isArray(parsed.txs)) {
    throw Error('source-parity-mismatch');
  }
  const original: DB = {
    debts: [], goals: [], budgets: [], categories: [], recurring: [], rateHistory: [], ...parsed, version: 2,
  };
  assertDbMoneyMinor(original);
  const clean = sanitize(parsed);
  // An empty array has no rows to clean. Do not manufacture default accounts/categories.
  if (original.accounts.length === 0) clean.accounts = [];
  if (original.categories.length === 0) clean.categories = [];
  // Settings go through the existing preference migration. Compare original financial rows,
  // currency totals, ordering, references and ledger sources independently of those defaults.
  if (!compareLedgers({ ...original, settings: clean.settings }, clean).ok) {
    throw Error('source-parity-mismatch');
  }
  return clean;
}

/**
 * ترحيل المساحة النشطة من حمولة AsyncStorage المشفّرة إلى الدفتر الصفّي.
 * لا يقلب علم الميزة: التفعيل خطوة منفصلة تشترط حالة `verified` وبصمة مصدر مطابقة.
 * يرمي فقط عند فشل الكتابة غير المتوقع — النتيجة العادية `ok:false` مع سبب.
 */
export async function migrateActiveSpaceToSqliteLedger(): Promise<LiveMigrationReport> {
  const scope = getProfileScope();
  const dataKey = activeKey;
  const revision = scopeRevision;
  const spaceId = scope ?? LEGACY_LEDGER_SPACE;
  const blocked = (reason: string): LiveMigrationReport => ({
    ok: false,
    phase: 'blocked',
    reason,
    resumed: false,
    sourceHash: '',
    batchSize: 500,
    batches: 0,
    backupKey: null,
  });
  if (!isLiveLedgerSupported()) return blocked('sqlite-ledger-web-unsupported');
  return withLedgerWrite(async () => {
    if (await isSqliteLedgerActive(spaceId)) return blocked('already-sqlite');
    if (scope && !await ownsSpace(scope)) return blocked('space-forbidden');
    if (revision !== scopeRevision) return blocked('space-changed');
    let raw: string | null;
    try { raw = await AsyncStorage.getItem(dataKey); } catch { return blocked('source-unreadable'); }
    if (raw === null) return blocked('source-unreadable');

    let backupKey: string;
    try {
      backupKey = await writeEncryptedPreMigrationBackup(scope, raw);
    } catch {
      return { ...blocked('backup-failed'), phase: 'failed' };
    }
    let source: DB;
    try { source = await reconciledMigrationSource(raw); } catch {
      return { ...blocked('source-parity-mismatch'), backupKey };
    }
    const profile = scope ? (await listProfiles()).find(row => row.id === scope) : undefined;
    const current = await AsyncStorage.getItem(dataKey);
    if (current !== raw || revision !== scopeRevision) {
      return { ...blocked('migration-source-changed'), backupKey };
    }
    return migrateLiveLedger({
      spaceId,
      source,
      resolveKeys: ensureSpaceCryptoKeys,
      writeEmergencyBackup: async () => backupKey,
      userId: profile?.userId ?? `u-${spaceId}`,
      spaceName: profile?.name ?? spaceId,
    });
  });
}

/**
 * يفعّل SQLite للمساحة النشطة بعد نجاح الترحيل والمطابقة فقط، ثم تبدأ القراءة
 * والكتابة الصفّية في الاستدعاءات التالية. لا يُغيّر الحالة إن فشل التحقق.
 * ملاحظة: بعد النجاح يجب إعادة تحميل المخزن (`reloadActiveProfile`) كي يحمل
 * نفس شكل التواريخ/الكائنات الذي يقرأه المسار الصفّي؛ لا تُستدعى تلقائياً هنا.
 */
export async function activateSqliteLedgerAfterVerification(): Promise<{
  ok: boolean;
  reason?: string;
}> {
  const scope = getProfileScope();
  const spaceId = scope ?? LEGACY_LEDGER_SPACE;
  const dataKey = activeKey;
  const revision = scopeRevision;
  if (!isLiveLedgerSupported()) return { ok: false, reason: 'sqlite-ledger-web-unsupported' };
  return withLedgerWrite(async () => {
    if (scope && !await ownsSpace(scope)) return { ok: false, reason: 'space-forbidden' };
    if (revision !== scopeRevision) return { ok: false, reason: 'space-changed' };
    if (await isSqliteLedgerActive(spaceId)) {
      return revision === scopeRevision ? { ok: true } : { ok: false, reason: 'space-changed' };
    }
    let raw: string | null;
    try { raw = await AsyncStorage.getItem(dataKey); } catch { return { ok: false, reason: 'source-unreadable' }; }
    if (raw === null) return { ok: false, reason: 'source-unreadable' };
    // A verified marker from an older build may not have retained the pre-sanitization bytes.
    try { await writeEncryptedPreMigrationBackup(scope, raw); } catch { return { ok: false, reason: 'backup-failed' }; }
    let source: DB;
    try { source = await reconciledMigrationSource(raw); } catch { return { ok: false, reason: 'source-parity-mismatch' }; }
    const { ok, reason } = await activateLiveLedger(spaceId, source, {
      resolveKeys: ensureSpaceCryptoKeys,
      confirmSource: async () => (scope === null || await ownsSpace(scope)) &&
        (await AsyncStorage.getItem(dataKey)) === raw && revision === scopeRevision,
    });
    return { ok, reason };
  });
}

/**
 * الرجوع الآمن إلى حمولة AsyncStorage دون أي فقدان بيانات:
 * عند نشاط SQLite يُقرأ أحدث دفتر منها ويُشفَّر ويُكتب إلى `db.v2` مع قراءة تحقق
 * قبل قلب العلم إلى `async`. لا يُطلب تبديل العلم عند غياب اللقطة أو فشل التحقق منها.
 * يجب أن يعقبه إعادة تحميل المخزن (`reloadActiveProfile`) ليطابق المصدر النشط.
 */
export async function rollbackSqliteLedgerToAsync(): Promise<{
  ok: boolean;
  synced: boolean;
  reason?: string;
}> {
  const scope = getProfileScope();
  const spaceId = scope ?? LEGACY_LEDGER_SPACE;
  const dataKey = activeKey;
  const recoveryKey = getRecoveryStorageKey();
  return withLedgerWrite(async () => {
    if (scope !== getProfileScope()) return { ok: false, synced: false, reason: 'space-changed' };
    try {
      if (!(await isSqliteLedgerActive(spaceId))) return { ok: true, synced: false };
      if (scope && !(await ownsSpace(scope))) return { ok: false, synced: false, reason: 'space-forbidden' };
      await liveSecondaryQueues.get(spaceId);
      const { synced } = await rollbackLiveLedger(spaceId, {
        resolveKeys: ensureSpaceCryptoKeys,
        syncToLegacy: async (latest) => {
          if (dataKey !== activeKey) throw Error('space-changed');
          const json = JSON.stringify(latest);
          // Validate the full snapshot without replacing it with a sanitized version.
          parseBundleLedger(JSON.parse(json));
          const payload = await encryptText(json);
          if (!isEncryptedPayload(payload) || (await decryptText(payload)) !== json) {
            throw Error('rollback-payload-unverified');
          }
          if (dataKey !== activeKey) throw Error('space-changed');
          await AsyncStorage.setItem(dataKey, payload);
          if ((await AsyncStorage.getItem(dataKey)) !== payload) {
            throw Error('rollback-write-unverified');
          }
          let partial = false;
          try {
            await AsyncStorage.setItem(recoveryKey, await encryptRecovery(json));
          } catch { partial = true; }
          try {
            await saveDailyBackup(latest, scope);
          } catch { partial = true; }
          noteBackupResult(scope, partial);
          if (dataKey !== activeKey) throw Error('space-changed');
        },
      });
      return synced ? { ok: true, synced } : { ok: false, synced, reason: 'ledger-source-changed' };
    } catch (error) {
      return {
        ok: false,
        synced: false,
        reason: error instanceof Error ? error.message : 'rollback-failed',
      };
    }
  });
}

/* ============ مساحة أخرى بلا تغيير النطاق العام (v3.9.1) ============ */

/**
 * 📖 يقرأ مخزون مساحة **أخرى** (أو الحالية) بلا لمس `setProfileScope` إطلاقاً.
 *
 * السبب: شاشة الديون تعرض ديون **المستخدم كلها** عبر مساحاته، والقراءة عبر تبديل
 * النطاق العالمي كانت ستتسابق مع الحفظ التلقائي للمخزن (كتابة قاعدة في مفتاح مساحة
 * أخرى = تلف بيانات). هنا نقرأ المفتاح المشفّر مباشرة: مفتاح التشفير على مستوى
 * الجهاز (`decryptText`) لا علاقة له بنطاق المساحة — النطاق يحدّد **اسم المفتاح** فقط.
 *
 * لا يرمي أبداً: أي فشل يعيد `ok: false` مع مخزون افتراضي، فتُستبعد المساحة من الجمع
 * بدل إسقاط الشاشة.
 */
export async function readSpaceDBSnapshot(spaceId: string): Promise<LoadResult> {
  try {
    return await withMixedLedgerRead(() => readSpaceDBSnapshotInner(spaceId));
  } catch {
    return { db: freshDB(), ok: false, error: 'snapshot-unavailable' };
  }
}

async function readSpaceDBSnapshotInner(spaceId: string): Promise<LoadResult> {
  if (typeof spaceId !== 'string' || !spaceId) return { db: freshDB(), ok: false };
  try {
    if (!await ownsSpace(spaceId)) return {db:freshDB(),ok:false,error:'space-forbidden'};
    if (await isSqliteLedgerActive(spaceId)) {
      const db = await readLiveLedger(spaceId, { resolveKeys: ensureSpaceCryptoKeys });
      if (!db) return { db: freshDB(), ok: false, error: 'snapshot-unavailable' };
      return { db, ok: true };
    }
    const raw = await AsyncStorage.getItem(profileDataKey(spaceId, 'db.v2'));
    if (!raw) return { db: freshDB(), ok: true };
    const text = isEncryptedPayload(raw) ? await decryptText(raw) : raw;
    if (!await ownsSpace(spaceId)) return {db:freshDB(),ok:false,error:'space-forbidden'};
    return { db: sanitize(JSON.parse(text)), ok: true };
  } catch {
    return { db: freshDB(), ok: false, error: 'snapshot-unavailable' };
  }
}

/**
 * ✍️ يكتب مخزون مساحة **أخرى** مباشرة (دفعة دين مثلاً) مع بطاقة الاسترجاع الخاصة بها.
 * يرمي عند فشل التشفير أو الكتابة — المستدعي يعرض فشلاً صريحاً ولا يدّعي نجاحاً.
 * لا يُشغّل نسخة يومية للمساحة الهدف: أول حفظ طبيعي داخلها سيكتبها.
 */
export async function writeSpaceDB(spaceId: string, next: DB): Promise<void> {
  assertLedgerWritable(spaceId);
  return withLedgerWrite(async () => {
    if (await isSqliteLedgerActive(spaceId)) {
      assertLedgerWritable(spaceId);
      if (typeof spaceId !== 'string' || !spaceId) throw Error('space-id-missing');
      if (!await ownsSpace(spaceId)) throw Error('space-forbidden');
      assertDbMoneyMinor(next);
      await commitLiveLedger(spaceId, next, { resolveKeys: ensureSpaceCryptoKeys });
      scheduleLiveSecondaryBackup(spaceId, spaceId, profileDataKey(spaceId, 'recovery.v1'), next);
    } else {
      await persistSpaceDB(spaceId, next);
    }
  });
}

/** Call inside withLedgerWrite after reading both current snapshots. */
export async function commitPaymentSpaces(spaces: Map<string, DB>): Promise<void> {
  const scope = getProfileScope();
  const revision = scopeRevision;
  const liveSpaces = new Map<string, DB>();
  const asyncSpaces = new Map<string, DB>();
  for (const [id, db] of spaces) {
    if (await isSqliteLedgerActive(id)) liveSpaces.set(id, db);
    else asyncSpaces.set(id, db);
  }
  if (liveSpaces.size > 0) {
    for (const [id, db] of liveSpaces) {
      assertLedgerWritable(id);
      if (!await ownsSpace(id)) throw Error('space-forbidden');
      assertDbMoneyMinor(db);
    }
  }
  // جهّز وشفّر مساحات AsyncStorage قبل أي كتابة على SQLite حتى تفشل الأخطاء مبكراً.
  const writes = new Map<string, string>();
  const recovery = new Map<string, string>();
  for (const [id, db] of asyncSpaces) {
    assertLedgerWritable(id);
    if (!await ownsSpace(id)) throw Error('space-forbidden');
    assertDbMoneyMinor(db);
    const json = JSON.stringify(db);
    writes.set(profileDataKey(id, 'db.v2'), await encryptText(json));
    recovery.set(profileDataKey(id, 'recovery.v1'), await encryptRecovery(json));
  }
  if (revision !== scopeRevision) throw Error('space-changed');
  const records = new Map([...writes, ...recovery]);
  if (liveSpaces.size > 0 && asyncSpaces.size > 0) {
    if ([...writes.values()].some(payload => !isEncryptedPayload(payload))) throw Error('mixed-ledger-payload-invalid');
    const previous = new Map<string, DB>();
    for (const id of liveSpaces.keys()) {
      const snapshot = await readLiveLedger(id, { resolveKeys: ensureSpaceCryptoKeys });
      if (!snapshot) throw Error('snapshot-unavailable');
      previous.set(id, snapshot);
    }
    await commitMixedLedger(id => {
      if (revision !== scopeRevision) throw Error('space-changed');
      return commitLiveLedgers(liveSpaces, {
        resolveKeys: ensureSpaceCryptoKeys,
        mixedIntent: { id, writes: records },
      });
    }, id => restoreLiveLedgersSnapshot(previous, { resolveKeys: ensureSpaceCryptoKeys, discardMixedIntent: id }),
    scope, [...asyncSpaces.keys()]);
  } else if (liveSpaces.size > 0) {
    // كل المساحات على SQLite ⇒ COMMIT واحد ذرّي عبر كل الصفوف.
    await commitLiveLedgers(liveSpaces, { resolveKeys: ensureSpaceCryptoKeys });
  } else if (asyncSpaces.size > 0) {
    await commitRecords(records, [...asyncSpaces.keys()]);
  }
  for (const [id, db] of liveSpaces) {
    scheduleLiveSecondaryBackup(id, id, profileDataKey(id, 'recovery.v1'), db);
  }
}

async function persistSpaceDB(spaceId: string, next: DB): Promise<void> {
  assertLedgerWritable(spaceId);
  if (typeof spaceId !== 'string' || !spaceId) throw new Error('space-id-missing');
  if (!await ownsSpace(spaceId)) throw Error('space-forbidden');
  const current = await readSpaceDBSnapshot(spaceId);
  if (!current.ok) throw Error('snapshot-unavailable');
  assertStandaloneWrite(current.db, next);
  const initiatingSpace = getProfileScope();
  // نفس حارس المال قبل أي كتابة على أي مساحة
  assertDbMoneyMinor(next);
  const json = JSON.stringify(next);
  const payload = await encryptText(json);
  if (!await ownsSpace(spaceId)) throw Error('space-forbidden');
  await AsyncStorage.setItem(profileDataKey(spaceId, 'db.v2'), payload);
  try {
    await AsyncStorage.setItem(profileDataKey(spaceId, 'recovery.v1'), await encryptRecovery(json));
  } catch {
    noteBackupResult(initiatingSpace, true);
  }
}

export async function clearDB(): Promise<void> {
  const scope = getProfileScope();
  const revision = scopeRevision;
  const key = activeKey;
  assertLedgerWritable(scope);
  await withLedgerWrite(async () => {
    if (revision !== scopeRevision) throw Error('space-changed');
    assertLedgerWritable(scope);
    await AsyncStorage.removeItem(key);
  });
}

/* ============ المسح الشامل: تعداد كامل + تحقق بعد الحذف ============ */

/**
 * بادئة كل مفتاح يكتبه التطبيق في AsyncStorage — بلا استثناء.
 * المسح يعتمد على البادئة لا على قائمة أسماء، فأي مفتاح جديد (تخزين SQLite، سجل أسعار،
 * إعدادات) يُمسح تلقائياً بلا تعديل هنا.
 */
export const STORAGE_KEY_PREFIX = 'mahfazati.';

/** حجم الدفعة في `multiRemove`: متجر ضخم يُمسح بدفعات ٢٠٠ فلا تتجمد الجلسة ولا تنتهي مهلتها */
export const PURGE_BATCH_SIZE = 200;

/**
 * مفاتيح تبقى عمداً بعد «المسح الشامل».
 *
 * القائمة **فارغة عن قصد** في v3.5.0: المسح شامل، ولا يبقى مفتاح `mahfazati.*` واحد —
 * لا قاعدة البيانات، ولا النسخ الداخلية، ولا صندوق الإنقاذ، ولا بذرة المفاتيح، ولا عدّاد
 * المحاولات، ولا فهرس المساحات. وجود هذه المجموعة هو **العقد**: أي مفتاح مستقبلي يُراد
 * إبقاؤه (تفضيل واجهة غير حسّاس مثلاً) يجب أن يُدرج هنا صراحةً مع سبب مكتوب، وإلا فسيُمسح.
 */
const PURGE_PRESERVED_KEYS: ReadonlySet<string> = new Set<string>([]);

/**
 * أسماء المفاتيح المعروفة اليوم — **مسار احتياطي فقط** حين يتعذّر تعداد المتجر عبر
 * `getAllKeys` (منصة بلا تعداد، أو فشل قراءة الفهرس). المسار الأساسي هو التعداد + البادئة،
 * فالقائمة لا تحتاج ملاحقة كل مفتاح جديد: وجودها شبكة أمان لا مصدر حقيقة.
 */
const PURGE_KNOWN_KEYS: readonly string[] = [
  LEGACY_KEY,
  PROFILES_KEY,
  ACTIVE_PROFILE_KEY,
  'mahfazati.db.backups.v1',
  'mahfazati.db.pre-restore.v1',
  'mahfazati.db.pre-migration.v1',
  'mahfazati.db.rescue.v1',
  'mahfazati.crypt.mode.v1',
  'mahfazati.crypt.fallback.seed.v1',
  'mahfazati.crypt.fallback.compat.v1',
  // عدد دورات PBKDF2 للبذرة المحلية — بذرة بلا دورات تبقى قابلة للاشتقاق، فتُمسح معها
  'mahfazati.crypt.kdf.rounds.v2',
  'mahfazati.pin.attempts.v1',
  'mahfazati.folder.uri.v1',
  'mahfazati.audit.v1',
  'mahfazati.lock.state.v1',
  'mahfazati.locale.v1',
  'mahfazati.users.v1',
  'mahfazati.users.gate.v1',
  'mahfazati.rates.autofetch.v1',
  'mahfazati.update.lastcheck.v1',
  'mahfazati.update.auto.v1',
  LEDGER_SOURCE_KEY,
  MIXED_LEDGER_PENDING_KEY,
];

/** لواحق مفاتيح المساحة الواحدة — تُستعمل في المسار الاحتياطي فقط */
const PURGE_PROFILE_SUFFIXES: readonly string[] = [
  'pre-ledger.v1',
  'db.v2',
  'db.rescue.v1',
  'recovery.v1',
  'db.backups.v1',
  'db.pre-restore.v1',
  'migration.v2',
  'db.pre-migration.v1',
  'ledger.pre-migration.v1',
];

/** سبب فشل التحقق بعد المسح — يفرّق بين بقاء مفاتيح وتعذّر التحقق أصلاً */
export type PurgeFailureReason = 'leftover-keys' | 'unverifiable' | 'repository-purge-failed';

/**
 * خطأ التحقق بعد المسح: يُرمى فقط حين **لا يمكن الجزم** بأن كل شيء مُسح.
 * الغاية صريحة: ألا تعرض الواجهة «تم المسح» على مخزون ما زال قائماً. المستدعي يقرأ
 * `leftoverKeys` ليعرف ما بقي، و`failures` للأسباب الجزئية.
 */
export class PurgeVerificationError extends Error {
  readonly reason: PurgeFailureReason;
  readonly leftoverKeys: readonly string[];
  readonly failures: readonly string[];

  constructor(
    reason: PurgeFailureReason,
    leftoverKeys: readonly string[] = [],
    failures: readonly string[] = []
  ) {
    super(
      reason === 'leftover-keys'
        ? `purge-incomplete: ${leftoverKeys.length} key(s) survived`
        : `purge-${reason}`
    );
    this.name = 'PurgeVerificationError';
    this.reason = reason;
    this.leftoverKeys = [...leftoverKeys];
    this.failures = [...failures];
    // هدف ES5 مع Babel/Hermes يفقد سلسلة prototype للأخطاء الموروثة
    Object.setPrototypeOf(this, PurgeVerificationError.prototype);
  }
}

/** توقيع خطّاف المستودع: مسح بيانات مساحة واحدة في طبقة التخزين الجديدة (SQLite) */
export type PurgeRepositoryHook = (spaceId: string | null) => Promise<void>;

let purgeRepositoryHook: PurgeRepositoryHook | null = null;

/**
 * يسجّل خطّاف مسح طبقة المستودعات (SQLite في v3.5.0) أو يلغيه بـ`null`.
 *
 * العقد مقصود: **هذا الملف لا يستورد `src/db` إطلاقاً**. الحزمة الجديدة تسجّل مسحها
 * بنفسها عند التهيئة، فيبقى `storage.ts` صالحاً قبل وجود SQLite وبعده، وبلا اعتمادية
 * دائرية بين الطبقتين.
 */
export function setPurgeRepositoryHook(fn: PurgeRepositoryHook | null): void {
  purgeRepositoryHook = typeof fn === 'function' ? fn : null;
}

export function getPurgeRepositoryHook(): PurgeRepositoryHook | null {
  return purgeRepositoryHook;
}

/**
 * يشغّل مسح المستودع إن كان مسجَّلاً.
 * **لا يرمي حين لا يوجد خطّاف** (الحالة الافتراضية في الاختبارات وفي أي بناء بلا SQLite)،
 * وإن كان مسجَّلاً فخطؤه يظهر للمستدعي بدل أن يُكتم صامتاً.
 */
export async function runRepositoryPurge(
  spaceId: string | null = activeProfileId
): Promise<void> {
  const hook = purgeRepositoryHook;
  if (!hook) return;
  await hook(spaceId);
}

/** مفاتيح التطبيق الباقية فعلاً في AsyncStorage (بلا مفاتيح محفوظة عمداً) */
async function listAppKeys(): Promise<string[]> {
  const keys = await AsyncStorage.getAllKeys();
  if (!Array.isArray(keys)) throw new Error('purge-key-enumeration-failed');
  return keys.filter(
    (key) =>
      typeof key === 'string' &&
      key.startsWith(STORAGE_KEY_PREFIX) &&
      !PURGE_PRESERVED_KEYS.has(key)
  );
}

/**
 * حذف المفاتيح بدفعات. الفشل الفردي يُسجَّل في `failures` ويستمر الباقي:
 * مفتاح واحد معطوب لا يمنع مسح ألف مفتاح.
 */
async function removeAppKeys(keys: readonly string[], failures: string[]): Promise<void> {
  for (let offset = 0; offset < keys.length; offset += PURGE_BATCH_SIZE) {
    const batch = keys.slice(offset, offset + PURGE_BATCH_SIZE);
    let batchRemoved = false;
    try {
      if (typeof AsyncStorage.multiRemove === 'function') {
        await AsyncStorage.multiRemove(batch);
        batchRemoved = true;
      }
    } catch {
      // فشل جماعي: ننزل للمحاولة الفردية حتى لا يسقط مفتاح بسبب جاره
    }
    if (batchRemoved) continue;
    for (const key of batch) {
      try {
        await AsyncStorage.removeItem(key);
      } catch {
        failures.push(key);
      }
    }
  }
}

/** المسار الاحتياطي: أسماء صريحة لكل مفتاح معروف (تعداد المتجر متعذّر) */
async function knownAppKeys(): Promise<string[]> {
  const keys = new Set<string>(PURGE_KNOWN_KEYS);
  // نقرأ مفتاح الاسترجاع القديم عند المسح فقط، بعد اكتمال تهيئة التشفير.
  keys.add(RECOVERY_STORAGE_KEY);
  keys.add(activeKey);
  if (activeProfileId) keys.add(profileDataKey(activeProfileId, 'db.v2'));
  try {
    const profiles = await listProfiles();
    for (const profile of profiles) {
      for (const suffix of PURGE_PROFILE_SUFFIXES) keys.add(profileDataKey(profile.id, suffix));
    }
  } catch {
    // فهرس المساحات تالف — القائمة الثابتة تبقى أفضل ما يمكن فعله
  }
  return [...keys].filter(
    (key) => key.startsWith(STORAGE_KEY_PREFIX) && !PURGE_PRESERVED_KEYS.has(key)
  );
}

/**
 * مسح شامل بوعي المستخدم — **يرمي `PurgeVerificationError` إن لم يُثبت المسح**.
 *
 * الترتيب:
 *  (٠) خطّاف المستودع (SQLite) إن سُجّل — قبل حذف المفاتيح، فالتخزين الجديد لا يعتمد عليها.
 *  (١) تعداد **كل** مفاتيح `mahfazati.*` وحذفها بدفعات (٢٠٠ لكل نداء) لا بقائمة ثابتة،
 *      مع الاستمرار عند أي فشل فردي وجمع الفاشلة. تعذّر التعداد ← القائمة الصريحة.
 *  (٢) **تحقق بعد الحذف**: إعادة تعداد المفاتيح، وأي مفتاح بقي يُحذف مرة ثانية (محاولة
 *      واحدة)، ثم يُعاد التعداد و**يُرمى الخطأ** إن بقي شيء — لا شاشة «تم المسح» كاذبة.
 *  (٣) `purgeResidualArtifacts()` بترتيبه الحالي: مفتاح Keystore، رمز القفل وعدّاداته،
 *      جذور الإيصالات لكل المساحات، الكاش المؤقت، وتصفير مفاتيح الذاكرة.
 *
 * لا يُلتقط الخطأ هنا ولا يُحوَّل إلى نجاح: المستدعي وحده يقرر كيف يعرض الفشل.
 */
export async function purgeAll(): Promise<void> {
  const failures: string[] = [];
  const spaceId = activeProfileId;

  let repositoryFailed = false;
  // انتظار النسخ الخلفية للدفتر الصفّي كي لا تكتب مفاتيح بعد المسح
  try {
    await flushLiveSecondaryBackups();
  } catch {
    // أفضل جهد — التحقق أدناه هو الحكم
  }
  try {
    await runRepositoryPurge(spaceId);
  } catch {
    repositoryFailed = true;
    failures.push('repository-purge');
  }
  if (isLiveLedgerSupported()) {
    try {
      await purgeAllLiveLedgers();
    } catch {
      repositoryFailed = true;
      failures.push('repository-purge');
    }
  }

  try {
    await removeAppKeys(await listAppKeys(), failures);
  } catch {
    // تعداد المتجر متعذّر: نمسح القائمة الصريحة المعروفة، والتحقق أدناه هو الحكم
    try {
      await removeAppKeys(await knownAppKeys(), failures);
    } catch {
      failures.push('known-keys');
    }
  }

  // التحقق بعد الحذف — محاولة ثانية واحدة قبل إعلان الفشل
  let leftover: string[] | null = null;
  try {
    leftover = await listAppKeys();
    if (leftover.length > 0) {
      await removeAppKeys(leftover, failures);
      leftover = await listAppKeys();
    }
  } catch {
    leftover = null;
  }

  // بقايا القرص والذاكرة تُمسح دائماً: حتى لو فشل التحقق، وحتى لو تعذّر التعداد
  await purgeResidualArtifacts();

  // القاعدة: التحقق هو الحكم. بلا تعداد سليم للقراءة الثانية لا يمكن ادّعاء أي شيء
  if (leftover === null) throw new PurgeVerificationError('unverifiable', [], failures);
  if (leftover.length > 0) throw new PurgeVerificationError('leftover-keys', leftover, failures);
  if (browserLedger()) {
    try { await eraseWebKey(); } catch { throw new PurgeVerificationError('unverifiable', [], ['web-key']); }
  }
  if (repositoryFailed) throw new PurgeVerificationError('repository-purge-failed', [], failures);
  // `enumerationFailed` وحده لا يفشل المسح: القراءة الثانية أثبتت غياب كل مفتاح تطبيق
}

/**
 * المسح العميق بعد AsyncStorage: مفتاح Keystore + رمز القفل وعدّاداته + ملفات الإيصالات
 * لكل الشخصيات + الكاش المؤقت + مفاتيح الذاكرة. أفضل جهد بالكامل (نمط allSettled): فشل
 * مسار واحد (Keystore معطّل، ملف مقفل، وحدة أصلية غائبة) لا يوقف البقية.
 *
 * لا يرمي أبداً: `purgeAll` هي من تُبلّغ عن الفشل، بعد أن تكون هذه الخطوة قد حاولت كل شيء.
 */
export async function purgeResidualArtifacts(): Promise<void> {
  try {
    await Promise.allSettled([
      deleteSecureKeyAsync(),
      // رمز القفل وعدّاد المحاولات يعيشان في SecureStore لا في AsyncStorage،
      // فمسح مفاتيح `mahfazati.*` لا يصل إليهما. `clearPin` يمسح السجل والعدّادين
      // (v1 القديم وv2 الجديد) — بلا هذا يبقى رمز مسروق/قديم فعّالاً بعد «المسح الشامل».
      clearPin(),
      clearAllReceiptDirs(),
      cleanupCacheDir(),
    ]);
  } catch {
    // تجاهل: أقصى ما يمكن فعله هو المحاولة
  }
  // لا مفاتيح مشتقة تبقى في الذاكرة بعد مسح القرص — تُعاد الاشتقاق لاحقاً عند الحاجة
  clearCryptState();
}

function parseStoredLedger(text: string): DB {
  return isLedgerLocked(getProfileScope()) ? parseBundleLedger(JSON.parse(text)) : parseImportedDB(text);
}

/** MFZ has a complete v2 ledger. Legacy JSON imports retain their own migration rules. */
export function parseBundleLedger(raw: unknown): DB {
  const input = raw as DB;
  try {
    if (input.version !== 2 || !input.settings || typeof input.settings !== 'object' ||
        Array.isArray(input.settings)) throw Error('invalid-ledger');
    for (const field of ['lockEnabled', 'pinLockEnabled', 'biometricEnabled', 'hideAmounts'] as const) {
      if (input.settings[field] !== undefined && typeof input.settings[field] !== 'boolean') throw Error('bad-setting');
    }
    const rates = input.settings.rates;
    if (rates !== undefined) {
      if (!rates || typeof rates !== 'object' || Array.isArray(rates)) throw Error('bad-rates');
      for (const [code, pair] of Object.entries(rates)) {
        if (!isValidCurrency(code) || !pair || (!pair.official && !pair.parallel)) throw Error('bad-rate');
        for (const quote of [pair.official, pair.parallel]) {
          if (quote === undefined) continue;
          if (!quote || ![quote.buy,quote.sell].every(v => Number.isFinite(v) && v >= 0 && v <= 1e9)) throw Error('bad-rate');
        }
      }
    }
    assertDbMoneyMinor(input);
    const clean = sanitize(input);
    // An empty collection is intentional, not a request for sample accounts or categories.
    if (!input.accounts.length) clean.accounts = [];
    if (!input.categories.length) clean.categories = [];
    for (const field of ['accounts', 'txs', 'debts', 'goals', 'categories', 'budgets', 'recurring'] as const) {
      const ids = new Set(input[field].map(row => row.id));
      if (ids.size !== input[field].length || clean[field].length !== ids.size ||
          clean[field].some(row => !ids.has(row.id))) throw Error('invalid-rows');
    }
    if (clean.rateHistory.length !== input.rateHistory.length) throw Error('invalid-rate-history');
    const txs = new Map(clean.txs.map(tx => [tx.id, tx]));
    const accounts = new Map(clean.accounts.map(a => [a.id, a.currency]));
    for (const tx of input.txs) {
      if (!Number.isFinite(Date.parse(tx.date)) || tx.amount <= 0 ||
          accounts.get(tx.accountId) !== tx.currency ||
          (tx.kind === 'transfer' && (!tx.toAccountId || !accounts.has(tx.toAccountId)))) throw Error('bad-tx');
      if (tx.appliedRate && !txs.get(tx.id)?.appliedRate) throw Error('bad-frozen-rate');
      if (tx.splits !== undefined && (!Array.isArray(tx.splits) ||
          tx.splits.length !== (txs.get(tx.id)?.splits?.length ?? 0) ||
          new Set(tx.splits.map(split => split.id)).size !== tx.splits.length ||
          (tx.splits.length && tx.splits.reduce((sum, split) => sum + BigInt(split.amount), 0n) !== BigInt(tx.amount)))) {
        throw Error('invalid-splits');
      }
    }
    return clean;
  } catch {
    throw new BundleValidationError('invalid-ledger');
  }
}

/** Only external files use this strict path. Keep historical in-memory migrations compatible. */
export function parseExternalLedger(text: string): DB {
  try {
    if (!boundedBackupText(text, MAX_BACKUP_BYTES)) throw Error('size');
    const data = JSON.parse(text);
    if (!data || ![1, 2].includes(data.version) || !Array.isArray(data.accounts) || !Array.isArray(data.txs)) {
      throw Error('schema');
    }
    return parseBundleLedger({
      categories: [], debts: [], budgets: [], goals: [], recurring: [], rateHistory: [], settings: {},
      ...data, version: 2,
    });
  } catch {
    throw new BundleValidationError('invalid-ledger');
  }
}

export function parseImportedDB(text: string): DB {
  const parsed = JSON.parse(text);
  const db = sanitize(parsed);
  const raw = parsed as DB;
  const looksLikeWallet =
    Array.isArray(raw?.accounts) || Array.isArray(raw?.txs) || Array.isArray(raw?.debts);
  if (!looksLikeWallet) throw new Error('الملف لا يحتوي بيانات صالحة');
  return db;
}
