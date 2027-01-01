import type { Account, AppliedRate, Category, Currency, Settings, Tx, TxKind } from './types';
import {
  CURRENCIES,
  CURRENCY_LABELS_EN,
  CURRENCY_ORDER,
  normalizeDigits,
  parseAmount,
  snapshotRate,
} from './money';
import { normalizeSearch } from './tx-filter';
import { localDayKey } from './date-time';

/* ============================ قراءة ملف CSV ============================ */

export interface ParsedCsv {
  header: string[];
  rows: string[][];
  delimiter: string;
}

/** الفواصل المدعومة بترتيب الأفضلية عند التساوي */
const DELIMITERS = [',', ';', '\t'] as const;

/** يقتطع أول سطر «منطقي» (خارج علامات الاقتباس) — لاكتشاف الفاصل */
function firstLogicalLine(text: string): string {
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        i += 1;
        continue;
      }
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && (ch === '\n' || ch === '\r')) return text.slice(0, i);
  }
  return text;
}

/** يعدّ رمزاً داخل سطر، مع تجاهل ما بداخل علامات الاقتباس عند الطلب */
function countOutsideQuotes(line: string, delimiter: string): number {
  let count = 0;
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        i += 1;
        continue;
      }
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && ch === delimiter) count += 1;
  }
  return count;
}

/** عدد الرمز في السطر بلا اعتبار للاقتباس */
function countRaw(line: string, delimiter: string): number {
  let count = 0;
  for (let i = 0; i < line.length; i += 1) if (line[i] === delimiter) count += 1;
  return count;
}

/**
 * الفاصل هو الأكثر تكراراً في أول سطر منطقي (خارج الاقتباس أولاً)،
 * وإن كان العنوان كله مقتَبساً `"a";"b"` نرجع لعدّ الرمز خاماً، والافتراضي فاصلة.
 */
function detectDelimiter(text: string): string {
  const line = firstLogicalLine(text);
  let best = ',';
  let bestCount = 0;
  for (const delimiter of DELIMITERS) {
    const count = countOutsideQuotes(line, delimiter);
    if (count > bestCount) {
      best = delimiter;
      bestCount = count;
    }
  }
  if (bestCount > 0) return best;
  for (const delimiter of DELIMITERS) {
    const count = countRaw(line, delimiter);
    if (count > bestCount) {
      best = delimiter;
      bestCount = count;
    }
  }
  return bestCount > 0 ? best : ',';
}

/**
 * تقسيم RFC4180: الاقتباس المزدوج "" هروب، والفواصل والأسطر داخل الاقتباس محفوظة حرفياً،
 * ويُعامَل \r\n و\r و\n كفاصل سطر واحد.
 */
function splitRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      // اقتباس يفتح الحقل فقط في بدايته — وإلا فهو حرف عادي (تسامح مع ملفات إكسل الفوضوية)
      if (field.trim() === '') {
        field = '';
        inQuotes = true;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }
    if (ch === delimiter) {
      row.push(field);
      field = '';
      i += 1;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
      i += ch === '\r' && text[i + 1] === '\n' ? 2 : 1;
      continue;
    }
    field += ch;
    i += 1;
  }
  row.push(field);
  rows.push(row);
  return rows;
}

/**
 * يقرأ نص CSV (يقبل BOM و CRLF وعلامات الاقتباس والأسطر المتعددة داخل الاقتباس)
 * ويكتشف الفاصل , ; أو tab. الخلايا تُقصّ أطرافها من الفراغات الزائدة.
 */
export function parseCsv(text: string): ParsedCsv {
  const raw = typeof text === 'string' ? text : '';
  const body = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  if (!body.trim()) return { header: [], rows: [], delimiter: ',' };

  const delimiter = detectDelimiter(body);
  const grid = splitRows(body, delimiter).map((cells) => cells.map((cell) => cell.trim()));

  // الأسطر الفارغة تماماً في النهاية تُهمل (ذيل ملفات إكسل)
  while (grid.length > 0 && grid[grid.length - 1].every((cell) => cell === '')) grid.pop();
  if (grid.length === 0) return { header: [], rows: [], delimiter };

  return { header: grid[0], rows: grid.slice(1), delimiter };
}

/* ============================ خريطة الأعمدة ============================ */

export interface CsvColumnMap {
  date: number;
  kind?: number | null;
  amount?: number | null;
  currency?: number | null;
  account?: number | null;
  category?: number | null;
  note?: number | null;
}

type ColumnField = 'date' | 'amount' | 'kind' | 'currency' | 'account' | 'category' | 'note';

/** ترتيب الحسم: التاريخ أولاً ثم المبلغ، حتى لا يخطف عنوان مشترك حقلاً أساسياً */
const FIELD_ORDER: ColumnField[] = ['date', 'amount', 'kind', 'currency', 'account', 'category', 'note'];

/** مرادفات العناوين عربي/إنجليزي (تُطبَّع بنفس مُطبِّع البحث) */
const HEADER_SYNONYMS: Record<ColumnField, string[]> = {
  date: ['date', 'تاريخ', 'التاريخ', 'day', 'اليوم', 'تاريخ الحركة', 'transaction date', 'dt'],
  amount: ['amount', 'المبلغ', 'مبلغ', 'value', 'قيمة', 'القيمة', 'total', 'الإجمالي', 'sum'],
  kind: ['kind', 'النوع', 'نوع', 'type', 'direction', 'الاتجاه', 'نوع الحركة', 'transaction type'],
  currency: ['currency', 'العملة', 'عملة', 'curr', 'cur'],
  account: ['account', 'الحساب', 'حساب', 'account_name', 'account name', 'الحساب المالي', 'from account'],
  category: [
    'category',
    'التصنيف',
    'تصنيف',
    'category_name',
    'category name',
    'فئة',
    'الفئة',
    'البند',
  ],
  note: ['note', 'notes', 'ملاحظات', 'ملاحظة', 'description', 'الوصف', 'وصف', 'details', 'البيان', 'بيان', 'memo'],
};

/** مفتاح مطابقة العنوان: تطبيع عربي + حذف كل ما ليس حرفاً أو رقماً */
function headerKey(raw: string): string {
  return normalizeSearch(raw).replace(/[^a-z0-9\u0621-\u064a]+/g, '');
}

const EXACT_HEADERS = new Map<string, ColumnField>();
const PARTIAL_HEADERS: Array<[string, ColumnField]> = [];
for (const field of FIELD_ORDER) {
  for (const synonym of HEADER_SYNONYMS[field]) {
    const key = headerKey(synonym);
    if (!key) continue;
    if (!EXACT_HEADERS.has(key)) EXACT_HEADERS.set(key, field);
    // المطابقة الجزئية للمرادفات الطويلة فقط — تفادياً لالتقاط «day» داخل كلمات أخرى
    if (key.length >= 4) PARTIAL_HEADERS.push([key, field]);
  }
}

/**
 * تخمين خريطة الأعمدة من العناوين (عربي/إنجليزي، غير حسّاس للحالة والتشكيل).
 * بلا عمود تاريخ لا يمكن بناء حركة صالحة — نعيد null أيضاً لو وُجد المبلغ وحده،
 * لأن حقل date في الخريطة إلزامي.
 */
export function guessColumnMap(header: string[]): CsvColumnMap | null {
  const keys = (Array.isArray(header) ? header : []).map((cell) => headerKey(cell ?? ''));
  const found = new Map<ColumnField, number>();
  const used = new Set<number>();

  // 1) مطابقة تامة
  for (let index = 0; index < keys.length; index += 1) {
    const field = EXACT_HEADERS.get(keys[index]);
    if (!field || found.has(field) || used.has(index)) continue;
    found.set(field, index);
    used.add(index);
  }
  // 2) مطابقة جزئية لعناوين مثل «المبلغ بالليرة» أو «Account Name (optional)»
  for (const [key, field] of PARTIAL_HEADERS) {
    if (found.has(field)) continue;
    const index = keys.findIndex((candidate, i) => !used.has(i) && candidate !== '' && candidate.includes(key));
    if (index >= 0) {
      found.set(field, index);
      used.add(index);
    }
  }

  const date = found.get('date');
  if (date === undefined) return null;

  const map: CsvColumnMap = { date };
  for (const field of ['kind', 'amount', 'currency', 'account', 'category', 'note'] as const) {
    const index = found.get(field);
    map[field] = index === undefined ? null : index;
  }
  return map;
}

/* ============================ تحويل التواريخ ============================ */

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** تحويل الأرقام العربية/الفارسية فقط — بلا حذف الفواصل أو الفراغات */
function convertDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)));
}

// Preserve the existing ISO timestamp for date-only imports whenever UTC
// midnight falls on the requested local day. Otherwise use local midnight.
function toIsoDate(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (year < 1900 || year > 2200) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null; // تاريخ مستحيل مثل 2026-02-30
  }
  if (date.getDate() === day) return date.toISOString();
  const local = new Date(year, month - 1, day);
  return local.getDate() === day ? local.toISOString() : null;
}

/**
 * يقبل YYYY-MM-DD و YYYY/MM/DD و DD/MM/YYYY و DD-MM-YYYY و MM/DD/YYYY،
 * مع بادئة وقت ملتصقة. القاعدة سوريا أولاً: في «01/02/2026» اليوم أولاً (١ شباط)،
 * ولا يُقرأ شهراً أولاً إلا إذا تجاوز الجزء الثاني ١٢ (مثل 03/15/2026 أمريكي).
 */
function parseDateCell(raw: string): string | null {
  const text = convertDigits(typeof raw === 'string' ? raw : '').trim();
  if (!text) return null;
  // نأخذ الجزء التاريخي فقط من أي طابع زمني أو لاحقة
  const datePart = text.split(/[T\s]+/)[0];
  if (!datePart) return null;
  const cleaned = datePart.replace(/[./]/g, '-');

  const yearFirst = cleaned.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (yearFirst) return toIsoDate(Number(yearFirst[1]), Number(yearFirst[2]), Number(yearFirst[3]));

  const dayFirst = cleaned.match(/^(\d{1,2})-(\d{1,2})-(\d{2,4})$/);
  if (dayFirst) {
    const first = Number(dayFirst[1]);
    const second = Number(dayFirst[2]);
    let year = Number(dayFirst[3]);
    if (dayFirst[3].length === 2) year = year >= 70 ? 1900 + year : 2000 + year;
    // الجزء الثاني فوق ١٢ لا يكون شهراً ⇒ الملف أمريكي الشكل (MM/DD/YYYY)
    if (second > 12 && first <= 12) return toIsoDate(year, first, second);
    return toIsoDate(year, second, first);
  }
  return null;
}

/* ============================ تحويل المبالغ ============================ */

type AmountSign = 'negative' | 'positive' | 'none';

/** يقرأ المبلغ: يزيل العملة والفواصل، ويستنتج الإشارة (سالب/موجب/بلا إشارة) */
function parseAmountCell(raw: string, currency: Currency): { minor: number; sign: AmountSign } | null {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text) return null;
  // normalizeDigits يزيل الفواصل والفراغات ويحوّل الأرقام العربية
  const normalized = normalizeDigits(text);
  if (!normalized) return null;
  const accountingNegative = /\(/.test(normalized); // سالب محاسبي (1,000)
  const numeric = normalized.replace(/[^0-9.+-]/g, '');
  if (!numeric) return null;
  const sign: AmountSign = /-/.test(numeric) || accountingNegative ? 'negative' : /^\+/.test(numeric) ? 'positive' : 'none';
  const value = parseAmount(numeric.replace(/[+-]/g, ''), currency);
  if (!Number.isFinite(value) || value <= 0) return null;
  return { minor: value, sign };
}

/* ============================ مطابقة العملة ============================ */

const CURRENCY_ALIASES: Record<Currency, string[]> = {
  SYP: ['ليرة', 'ليره', 'ل.س', 'سوري', 'syrian pound', 'sp'],
  USD: ['دولار', 'دولار أمريكي', 'دولار امريكي', '$', 'us dollar', 'dollar'],
  EUR: ['يورو', '€', 'euro'],
  TRY: ['ليرة تركية', 'ليره تركيه', '₺', 'tl', 'turkish lira'],
  CNY: ['يوان', 'يوان صيني', '¥', 'yuan', 'rmb'],
};

const CURRENCY_INDEX = new Map<string, Currency>();
const CURRENCY_PARTIAL: Array<[string, Currency]> = [];
for (const code of CURRENCY_ORDER) {
  const synonyms = [
    code.toLowerCase(),
    CURRENCIES[code].label,
    CURRENCIES[code].short,
    CURRENCY_LABELS_EN[code].label,
    CURRENCY_LABELS_EN[code].short,
    ...CURRENCY_ALIASES[code],
  ];
  for (const synonym of synonyms) {
    const key = normalizeSearch(synonym);
    if (!key) continue;
    if (!CURRENCY_INDEX.has(key)) CURRENCY_INDEX.set(key, code);
    const compact = key.replace(/[^a-z0-9\u0621-\u064a]+/g, '');
    if (compact && !CURRENCY_INDEX.has(compact)) CURRENCY_INDEX.set(compact, code);
    if (key.length >= 3) CURRENCY_PARTIAL.push([key, code]);
  }
}

/** عملة الصف: رمز/اسم عربي أو إنجليزي، وإلا العملة الأساس من الإعدادات */
function resolveCurrency(raw: string, ctx: ImportContext): Currency {
  const base = CURRENCY_ORDER.includes(ctx?.settings?.baseCurrency as Currency)
    ? (ctx.settings.baseCurrency as Currency)
    : 'SYP';
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text) return base;
  const key = normalizeSearch(text);
  const compact = key.replace(/[^a-z0-9\u0621-\u064a]+/g, '');
  const exact = CURRENCY_INDEX.get(key) ?? (compact ? CURRENCY_INDEX.get(compact) : undefined);
  if (exact) return exact;
  for (const [synonym, code] of CURRENCY_PARTIAL) {
    if (compact.includes(synonym)) return code;
  }
  // عملة غير معروفة: نعيد الأساس بدل رفض الصف
  return base;
}

/* ============================ مطابقة النوع ============================ */

const KIND_SYNONYMS: Record<TxKind, string[]> = {
  expense: ['expense', 'مصروف', 'مصروفات', 'صادر', 'خصم', 'debit', 'dr', 'دفع', 'مدفوع'],
  income: ['income', 'دخل', 'وارد', 'إيداع', 'ايداع', 'credit', 'cr', 'قبض', 'مقبوض'],
  transfer: ['transfer', 'تحويل', 'حوالة'],
};

const KIND_INDEX = new Map<string, TxKind>();
for (const kind of ['expense', 'income', 'transfer'] as const) {
  for (const synonym of KIND_SYNONYMS[kind]) {
    const key = normalizeSearch(synonym);
    if (key && !KIND_INDEX.has(key)) KIND_INDEX.set(key, kind);
  }
}

/** نوع الحركة من عمود «النوع» — null إن كان العمود غائباً أو القيمة غير معروفة */
function resolveKind(raw: string): TxKind | null {
  const key = normalizeSearch(typeof raw === 'string' ? raw : '');
  if (!key) return null;
  return KIND_INDEX.get(key) ?? null;
}

/* ============================ مطابقة الحساب/التصنيف ============================ */

/** الحساب بالمعرّف أو بالاسم، وإلا أول حساب غير مؤرشف، وإلا null (يُرفض الصف) */
function resolveAccountId(raw: string, ctx: ImportContext): string | null {
  const accounts: Account[] = Array.isArray(ctx?.accounts) ? ctx.accounts : [];
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (text) {
    const byId = accounts.find((account) => account.id === text);
    if (byId) return byId.id;
    const key = normalizeSearch(text);
    const byName = accounts.find((account) => normalizeSearch(account.name) === key);
    if (byName) return byName.id;
  }
  const fallback = accounts.find((account) => !account.archived);
  return fallback ? fallback.id : null;
}

/**
 * التصنيف بالمعرّف أو بالاسم داخل تصنيفات نفس النوع فقط
 * (كي لا يُربط «أخرى» الخاص بالمصروف بحركة دخل). لا يوجد تصنيف ⇒ undefined لا رفض.
 */
function resolveCategoryId(raw: string, kind: TxKind, ctx: ImportContext): string | undefined {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text) return undefined;
  const categories: Category[] = Array.isArray(ctx?.categories) ? ctx.categories : [];
  const byId = categories.find((category) => category.id === text);
  if (byId) return byId.id;
  // التحويل لا تصنيف له في هذا التطبيق
  if (kind === 'transfer') return undefined;
  const key = normalizeSearch(text);
  const match = categories.find((category) => category.kind === kind && normalizeSearch(category.name) === key);
  return match?.id;
}

/** ملاحظة منقّاة بسقف طول التخزين (٣٠٠ حرف) */
function cleanNote(raw: string): string | undefined {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text) return undefined;
  return text.slice(0, 300);
}

/* ============================ المرشّحون ============================ */

export interface ImportCandidate {
  /** رقم السطر في الملف (1-based حسب السطر بعد العنوان) */
  row: number;
  ok: boolean;
  /** سبب الرفض بالعربية عندما ok = false */
  reason?: string;
  date?: string; // ISO
  kind?: TxKind;
  amountMinor?: number;
  currency?: Currency;
  accountId?: string;
  categoryId?: string;
  note?: string;
  /** لقطة سعر الصرف المجمّدة للحركات بعملة أجنبية — تُحفظ مع الحركة كما في الإدخال اليدوي */
  appliedRate?: AppliedRate;
  /** مكرّر: يطابق حركة موجودة أو سابقة في نفس الملف */
  duplicate?: boolean;
  /** بصمة التكرار */
  fingerprint: string;
}

export interface ImportContext {
  accounts: Account[];
  categories: Category[];
  settings: Settings;
  txs: Tx[];
  /** 'ar' | 'en' — للبحث عن أسماء التصنيفات/الحسابات المترجمة */
  locale: 'ar' | 'en';
}

/**
 * بصمة حركة موجودة — تُستعمل لكشف التكرار.
 * تُطبَّع عربياً حتى لا يفلت مكرر بسبب همزة أو تشكيل أو مسافات زائدة.
 */
export function fingerprintOf(
  tx: Pick<Tx, 'date' | 'kind' | 'amount' | 'currency' | 'accountId' | 'note'>,
): string {
  const day = typeof tx?.date === 'string' ? localDayKey(tx.date) : '';
  return normalizeSearch(
    `${day}|${tx?.kind ?? ''}|${tx?.amount ?? 0}|${tx?.currency ?? ''}|${tx?.accountId ?? ''}|${tx?.note ?? ''}`,
  );
}

/** قيمة خلية بأمان (فهرس مفقود أو سالب ⇒ نص فارغ) */
function cell(cells: string[], index?: number | null): string {
  if (index === undefined || index === null || index < 0) return '';
  const value = cells[index];
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * يحوّل الصفوف إلى مرشّحين: يتحقق من التاريخ والمبلغ والعملة، يربط الحساب/التصنيف
 * بالاسم أو بالمعرّف، ويكشف المكرّر. لا يرمي استثناءً على مدخلات فاسدة أبداً.
 */
export function buildCandidates(parsed: ParsedCsv, map: CsvColumnMap, ctx: ImportContext): ImportCandidate[] {
  const candidates: ImportCandidate[] = [];
  if (!parsed || !map || typeof map.date !== 'number') return candidates;

  const rows: string[][] = Array.isArray(parsed.rows) ? parsed.rows : [];
  const existing = new Set<string>();
  for (const tx of Array.isArray(ctx?.txs) ? ctx.txs : []) {
    if (tx) existing.add(fingerprintOf(tx));
  }
  const seen = new Set<string>();

  rows.forEach((row, index) => {
    const cells: string[] = Array.isArray(row) ? row : [];
    // سطر فارغ تماماً (بقايا إكسل) لا يُنتج حتى مرشّحاً مرفوضاً
    if (cells.every((value) => (typeof value === 'string' ? value.trim() : '') === '')) return;

    const rowNumber = index + 1;
    const rawDate = cell(cells, map.date);
    const date = parseDateCell(rawDate);
    const currency = resolveCurrency(cell(cells, map.currency), ctx);
    const rawAmount = cell(cells, map.amount);
    const amount = parseAmountCell(rawAmount, currency);
    const explicitKind = resolveKind(cell(cells, map.kind));
    // النوع: العمود الصريح أولاً، ثم إشارة المبلغ، وإلا مصروف
    const kind: TxKind =
      explicitKind ?? (amount?.sign === 'positive' ? 'income' : 'expense');
    const accountId = resolveAccountId(cell(cells, map.account), ctx);
    const categoryId = resolveCategoryId(cell(cells, map.category), kind, ctx);
    const note = cleanNote(cell(cells, map.note));

    // بصمة بأفضل جهد حتى للصفوف المرفوضة
    const fingerprint = fingerprintOf({
      date: date ?? rawDate,
      kind,
      amount: amount?.minor ?? 0,
      currency,
      accountId: accountId ?? '',
      note,
    });

    if (!date) {
      candidates.push({
        row: rowNumber,
        ok: false,
        reason: rawDate ? 'تاريخ غير صالح أو غير مدعوم' : 'التاريخ مفقود',
        fingerprint,
      });
      return;
    }
    if (!amount || amount.minor <= 0) {
      candidates.push({
        row: rowNumber,
        ok: false,
        reason: rawAmount ? 'المبلغ غير صالح أو صفر' : 'المبلغ مفقود',
        fingerprint,
      });
      return;
    }
    if (!accountId) {
      candidates.push({
        row: rowNumber,
        ok: false,
        reason: 'لا يوجد حساب مطابق ولا حساب نشط للاستيراد',
        fingerprint,
      });
      return;
    }

    // التحويلات لا تُستورد: تحتاج حساباً مقابلاً ومبلغاً واصلاً لا يوفّرهما الملف،
    // وحركة تحويل بلا حساب مقابل يرفضها التحقق العميق عند أول تحميل — أي فقدان صامت.
    if (kind === 'transfer') {
      candidates.push({
        row: rowNumber,
        ok: false,
        kind,
        reason: 'حركات التحويل لا تُستورد — سجّلها يدوياً حتى يُحدَّد الحساب المقابل',
        fingerprint,
      });
      return;
    }

    const duplicate = existing.has(fingerprint) || seen.has(fingerprint);
    // كل صف مقبول يدخل قاموس الملف، حتى يصير الثالث المطابق مكرراً أيضاً
    seen.add(fingerprint);

    const candidate: ImportCandidate = {
      row: rowNumber,
      ok: true,
      date,
      kind,
      amountMinor: amount.minor,
      currency,
      accountId,
      duplicate,
      fingerprint,
    };
    // عملة أجنبية: نجمّد سعر الصرف السائد لحظة الاستيراد — تماماً كالإدخال اليدوي،
    // حتى لا تتغيّر قيمة الحركة في التقارير لاحقاً عند تحديث جدول الأسعار.
    const appliedRate = currency === 'SYP' ? undefined : snapshotRate(ctx.settings, currency);
    if (appliedRate) candidate.appliedRate = appliedRate;
    if (categoryId) candidate.categoryId = categoryId;
    if (note) candidate.note = note;
    candidates.push(candidate);
  });

  return candidates;
}

/** يحوّل المرشّحين المقبولين وغير المكرّرة إلى حركات جاهزة للحفظ (بلا معرّف) */
export function candidatesToTxs(candidates: ImportCandidate[]): Omit<Tx, 'id'>[] {
  const txs: Omit<Tx, 'id'>[] = [];
  for (const candidate of Array.isArray(candidates) ? candidates : []) {
    if (!candidate || !candidate.ok || candidate.duplicate) continue;
    if (!candidate.date || !candidate.kind || !candidate.amountMinor || !candidate.currency) continue;
    if (!candidate.accountId) continue;
    // ملاحظة: صفوف «تحويل» تحتاج حساباً مقابلاً (toAccountId/toAmount) يكمله المستخدم،
    // لذا تُصدَّر كما هي بلا حقل مستقبل — الحفظ النهائي يتحقق من صلاحيتها.
    const tx: Omit<Tx, 'id'> = {
      kind: candidate.kind,
      amount: candidate.amountMinor,
      currency: candidate.currency,
      accountId: candidate.accountId,
      date: candidate.date,
    };
    if (candidate.categoryId) tx.categoryId = candidate.categoryId;
    if (candidate.note) tx.note = candidate.note;
    // تمرير لقطة السعر كما التُقطت لحظة الاستيراد — لا نعيد حسابها عند الحفظ
    if (candidate.appliedRate) tx.appliedRate = candidate.appliedRate;
    txs.push(tx);
  }
  return txs;
}
