import type { Currency, DB, Debt, Tx } from './types';
import { localDayKey, pad2 } from './date-time';
import ar from './i18n/ar.json';
import en from './i18n/en.json';
import { HIDDEN_AMOUNT } from './privacy';
import {
  addMinor,
  CURRENCIES,
  CURRENCY_LABELS_EN,
  formatMoney,
  minorToNumber,
  PricedTotal,
  rateQuote,
  tryConvertMinor,
} from './money';
import { accountBalance, categoryById, accountById, monthTotalsWithPricing, txSypMinor } from './selectors';
import { requiresPlaintextProof } from './pdf-guard';

function csvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value.trimStart()) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function monthLabel(month: string): string {
  return month;
}

/** CSV بترميز UTF-8 مع BOM يفتح صحيحاً في إكسل */
export function txsToCsv(db: DB, txs: Tx[]): string {
  const head = ['date', 'kind', 'amount', 'currency', 'account', 'category', 'note'];
  const lines = [head.join(',')];
  for (const tx of txs) {
    lines.push(
      [
        csvCell(localDayKey(tx.date)),
        csvCell(tx.kind),
        csvCell(minorToNumber(tx.amount, tx.currency).toFixed(CURRENCIES[tx.currency].decimals)),
        csvCell(tx.currency),
        csvCell(accountById(db, tx.accountId)?.name ?? ''),
        csvCell(categoryById(db, tx.categoryId)?.name ?? ''),
        csvCell(tx.note ?? ''),
      ].join(','),
    );
  }
  return '\uFEFF' + lines.join('\r\n');
}

export interface MonthlyReport {
  month: string;
  incomeSypMinor: number | null;
  expenseSypMinor: number | null;
  netSypMinor: number | null;
  missingCurrencies: Currency[];
  isPartialTotal: boolean;
  txCount: number;
}

export function monthlyReport(db: DB, month: string): MonthlyReport {
  return collectMonthlyReport(db, month);
}

// Both document formats use the same local-month pass for totals and rows.
// Cap only the printed rows, never the totals or the transaction count.
function collectMonthlyReport(db: DB, month: string, rows?: Tx[]): MonthlyReport {
  let count = 0;
  const totals = monthTotalsWithPricing(db, month, tx => {
    if (rows && rows.length < MAX_MONTH_ROWS) rows.push(tx);
    count += 1;
  });
  return {
    month, txCount: count, missingCurrencies: totals.missingCurrencies, isPartialTotal: totals.isPartialTotal,
    incomeSypMinor: totals.available.income ? totals.income : null,
    expenseSypMinor: totals.available.expense ? totals.expense : null,
    netSypMinor: totals.available.net ? addMinor(totals.income, -totals.expense) : null,
  };
}

function money(db: DB, minor: number | null, cur: Parameters<typeof formatMoney>[1]): string {
  if (minor === null) return unavailableAmount('ar', db.settings.hideAmounts === true);
  return formatMoney(minor, cur, { hidden: db.settings.hideAmounts === true });
}

/**
 * 🔒 v3.9.3 — مبلغ الصافي بإشارة صريحة.
 *
 * الرئيسية تطبع `+475,000` (بإشارة) بينما تقرير الشهر يطبع `475,000` بلا إشارة
 * (لقطة en-phone-dark 131): نفس الرقم بشكلين في مستند مالي = لبس. الآن المستند
 * يتبع نفس القاعدة: الموجب يُسبق `+`، والسالب `-`، والصفر بلا إشارة.
 */
function moneySigned(db: DB, minor: number | null, cur: Parameters<typeof formatMoney>[1]): string {
  if (minor === null) return unavailableAmount('ar', db.settings.hideAmounts === true);
  return formatMoney(minor, cur, { hidden: db.settings.hideAmounts === true, sign: true });
}

/** HTML بسيط يُحوَّل PDF عبر expo-print */
export function monthlyReportHtml(db: DB, month: string): string {
  const monthTxs: Tx[] = [];
  const r = collectMonthlyReport(db, month, monthTxs);
  const rows = monthTxs
    .map(
      (tx) =>
        `<tr><td>${escapeHtml(localDayKey(tx.date))}</td><td>${tx.kind === 'income' ? 'دخل' : tx.kind === 'expense' ? 'مصروف' : 'تحويل'}</td><td>${escapeHtml(money(db, tx.amount, tx.currency))}</td><td>${escapeHtml(accountById(db, tx.accountId)?.name ?? '')}</td><td>${escapeHtml(categoryById(db, tx.categoryId)?.name ?? '')}</td><td>${escapeHtml(tx.note ?? '')}</td></tr>`,
    )
    .join('');
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>
    body{font-family:-apple-system,'Segoe UI',Tahoma,sans-serif;padding:24px;direction:rtl}
    h1{font-size:20px;margin:0 0 4px} .sub{color:#666;font-size:12px;margin-bottom:16px}
    .cards{display:flex;gap:8px;margin-bottom:16px}
    .card{flex:1;border:1px solid #ddd;border-radius:10px;padding:10px;text-align:center}
    .card .v{font-size:16px;font-weight:800;margin-top:4px}
    table{width:100%;border-collapse:collapse;font-size:11px}
    th,td{border:1px solid #e2e2e2;padding:5px;text-align:right}
    th{background:#f5f2ea}
  </style></head><body>
  <h1>محفظتي — تقرير ${escapeHtml(monthLabel(month))}</h1>
  <div class="sub">الإجماليات بالليرة السورية · مبالغ الحركات بعملتها الأصلية</div>
  <div class="cards">
    <div class="card"><div>دخل</div><div class="v">${money(db, r.incomeSypMinor, 'SYP')}</div></div>
    <div class="card"><div>مصروف</div><div class="v">${money(db, r.expenseSypMinor, 'SYP')}</div></div>
<div class="card"><div>الصافي</div><div class="v">${moneySigned(db, r.netSypMinor, 'SYP')}</div></div>
  </div>
  ${partialNotice(r.isPartialTotal, r.netSypMinor, 'ar', db.settings.hideAmounts === true)}
  <table><thead><tr><th>التاريخ</th><th>النوع</th><th>المبلغ</th><th>الحساب</th><th>التصنيف</th><th>ملاحظة</th></tr></thead>
  <tbody>${rows || '<tr><td colspan="6">لا حركات</td></tr>'}</tbody></table>
  </body></html>`;
}

export function accountStatementHtml(db: DB, accountId: string): string {
  const acc = accountById(db, accountId);
  const txs = db.txs
    .filter((tx) => tx.accountId === accountId || tx.toAccountId === accountId)
    .slice(0, 200);
  const balance = accountBalance(db, accountId);
  const rows = txs
    .map((tx) => {
      const incoming = tx.kind === 'transfer' && tx.toAccountId === accountId;
      const kind = incoming ? 'تحويل وارد' : tx.kind === 'transfer' ? 'تحويل صادر' : tx.kind;
      const amount = incoming ? tx.toAmount ?? 0 : tx.amount;
      const currency = incoming ? acc?.currency ?? tx.currency : tx.currency;
      return `<tr><td>${escapeHtml(localDayKey(tx.date))}</td><td>${escapeHtml(kind)}</td><td>${escapeHtml(money(db, amount, currency))}</td><td>${escapeHtml(tx.note ?? '')}</td></tr>`;
    })
    .join('');
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>body{font-family:sans-serif;padding:24px;direction:rtl}table{width:100%;border-collapse:collapse;font-size:11px}th,td{border:1px solid #ddd;padding:5px;text-align:right}th{background:#f5f2ea}h1{font-size:19px}</style></head><body>
  <h1>كشف حساب: ${escapeHtml(acc?.name ?? accountId)}</h1>
  <p>الرصيد الحالي: <b>${escapeHtml(money(db, balance, acc?.currency ?? 'SYP'))}</b></p>
  <table><thead><tr><th>التاريخ</th><th>النوع</th><th>المبلغ</th><th>ملاحظة</th></tr></thead><tbody>${rows || '<tr><td colspan="4">لا حركات</td></tr>'}</tbody></table>
  </body></html>`;
}

/* =====================================================================
 * طبقة الـ PDF الفاخرة — سندات وكشوف مالية على ورق A4
 * هذه الدوال ترجع HTML نصياً فقط: بلا كتابة ملفات، بلا مشاركة، بلا تخزين.
 * ===================================================================== */

/** سقف حركات الكشف المجمّع الواحد */
export const MAX_MULTI_TX = 300;

/** سقف صفوف الكشف الشهري — ما زاد يُذكر في تنبيه لا يُقطع بصمت */
const MAX_MONTH_ROWS = 200;

/** خيارات توليد المستند */
export interface PdfOptions {
  /** لغة المستند واتجاهه — الافتراضي عربي RTL */
  locale?: 'ar' | 'en';
  /** اسم صاحب المحفظة ليظهر ترويسةً (اختياري) */
  profileName?: string;
  /** كشف المبالغ حتى لو كان وضع الإخفاء مفعّلاً */
  reveal?: boolean;
}

type PdfLocale = 'ar' | 'en';

/**
 * قاموس التسميات ثنائي اللغة.
 * مقصود ألا يعتمد على وحدة i18n التفاعلية: هذه الطبقة نقية وتُستدعى من خارج React،
 * فتأخذ لغتها من الخيارات صراحةً كي يبقى الملف المطبوع بلغة واحدة متسقة.
 */
const PDF_TEXT = {
  appName: { ar: 'محفظتي', en: 'Mahfazati' },
  tagline: { ar: 'محفظة مالية شخصية', en: 'Personal finance wallet' },
  voucherExpense: { ar: 'سند دفع', en: 'Payment Voucher' },
  voucherIncome: { ar: 'سند قبض', en: 'Receipt Voucher' },
  voucherTransfer: { ar: 'إشعار تحويل', en: 'Transfer Advice' },
  monthlyTitle: { ar: 'كشف حساب شهري', en: 'Monthly Statement' },
  debtTitle: { ar: 'كشف ديون شخص', en: 'Person Statement' },
  multiTitle: { ar: 'كشف حركات', en: 'Transactions Statement' },
  voucherSub: { ar: 'مستند مالي صادر من محفظتي', en: 'Financial document issued by Mahfazati' },
  monthlySub: {
    ar: 'الإجماليات بالليرة السورية · مبالغ الحركات بعملتها الأصلية',
    en: 'Totals in Syrian Pounds · amounts shown in their own currency',
  },
  debtSub: {
    ar: 'كل ديون هذا الاسم في الاتجاهين — التحويل بسعر اليوم',
    en: 'All debts for this person, both directions — converted at today’s rate',
  },
  multiSub: { ar: 'حركات محدّدة بكشف واحد', en: 'Selected transactions in one statement' },
  voucherNo: { ar: 'رقم السند', en: 'Voucher No.' },
  date: { ar: 'التاريخ', en: 'Date' },
  kind: { ar: 'النوع', en: 'Type' },
  amount: { ar: 'المبلغ', en: 'Amount' },
  currency: { ar: 'العملة', en: 'Currency' },
  account: { ar: 'الحساب', en: 'Account' },
  fromAccount: { ar: 'من حساب', en: 'From account' },
  toAccount: { ar: 'إلى حساب', en: 'To account' },
  toAmount: { ar: 'المبلغ الواصل', en: 'Amount received' },
  category: { ar: 'التصنيف', en: 'Category' },
  note: { ar: 'ملاحظة', en: 'Note' },
  income: { ar: 'دخل', en: 'Income' },
  expense: { ar: 'مصروف', en: 'Expense' },
  transfer: { ar: 'تحويل', en: 'Transfer' },
  net: { ar: 'الصافي', en: 'Net' },
  month: { ar: 'الشهر', en: 'Month' },
  txCount: { ar: 'عدد الحركات', en: 'Transactions' },
  sypValue: { ar: 'القيمة بالليرة', en: 'Value (SYP)' },
  totalSyp: { ar: 'الإجمالي بالليرة السورية', en: 'Total in Syrian Pounds' },
  appliedRate: { ar: 'سعر الصرف المطبَّق', en: 'Applied exchange rate' },
  buyRate: { ar: 'شراء', en: 'Buy' },
  sellRate: { ar: 'بيع', en: 'Sell' },
  marketParallel: { ar: 'السوق الموازي', en: 'Parallel market' },
  marketOfficial: { ar: 'السوق الرسمي', en: 'Official market' },
  rateAt: { ar: 'تاريخ اللقطة', en: 'Rate captured' },
  person: { ar: 'الاسم', en: 'Person' },
  directionOwed: { ar: 'لي عند الناس', en: 'Owed to me' },
  directionOwing: { ar: 'عليّ للناس', en: 'I owe' },
  paid: { ar: 'المسدَّد', en: 'Paid' },
  remaining: { ar: 'المتبقي', en: 'Remaining' },
  dueDate: { ar: 'الاستحقاق', en: 'Due date' },
  totalRemaining: { ar: 'إجمالي المتبقي', en: 'Total remaining' },
  noRows: { ar: 'لا حركات مسجّلة', en: 'No transactions recorded' },
  noDebts: { ar: 'لا ديون مسجّلة لهذا الاسم', en: 'No debts recorded for this person' },
  rateFootHead: { ar: 'سعر التحويل بتاريخ', en: 'Conversion rate as of' },
  source: { ar: 'المصدر', en: 'source' },
  sourceUnavailable: { ar: 'غير متوفر', en: 'Unavailable' },
  unavailable: { ar: ar['rates.totalUnavailable'], en: en['rates.totalUnavailable'] },
  partial: { ar: ar['rates.partialTotal'], en: en['rates.partialTotal'] },
  baseCurrency: { ar: 'العملة الأساس', en: 'Base currency' },
  signature: { ar: 'التوقيع', en: 'Signature' },
  stamp: { ar: 'الختم', en: 'Stamp' },
  generatedBy: { ar: 'أُصدر من تطبيق محفظتي', en: 'Generated by Mahfazati' },
  issuedAt: { ar: 'وقت الإصدار', en: 'Issued' },
  period: { ar: 'الفترة', en: 'Period' },
  shown: { ar: 'المعروض', en: 'Shown' },
  no: { ar: 'ت', en: 'No.' },
  dash: { ar: '—', en: '—' },
} as const;

type PdfTextKey = keyof typeof PDF_TEXT;

/** نص التسمية باللغة المطلوبة */
function txt(key: PdfTextKey, locale: PdfLocale): string {
  return PDF_TEXT[key][locale];
}

/** هل نخفي المبالغ؟ الكشف الصريح (reveal) يتجاوز إعداد الإخفاء دائماً */
function pdfMasked(db: DB, opts?: PdfOptions): boolean {
  return opts?.reveal !== true && db.settings.hideAmounts === true;
}

/**
 * هل يحتاج تصدير هذا المستند إثبات هوية قبل كتابته على قرص غير مشفّر؟
 *
 * مجرّد غلاف حول `pdfMasked` + `requiresPlaintextProof` كي تستدعي الشاشات حكماً
 * واحداً بدل تكرار منطق الإخفاء: الغرض أن يقرّر المستدعي أي بوابة يفتح
 * (`guardPlaintextExport`) بدل أن يكتشف متأخراً أن الملف صريح.
 */
export function pdfExportNeedsProof(db: DB, opts?: PdfOptions): boolean {
  return requiresPlaintextProof(pdfMasked(db, opts));
}

/** هل المبلغ قابلاً للعرض كرقم؟ أي شذوذ يُقرأ صفراً بدل NaN */
function safeMinor(minor: number): number {
  return typeof minor === 'number' && Number.isFinite(minor) ? Math.round(minor) : 0;
}

/** مبلغ منسّق — رمز العملة من formatMoney، وأقنعة عند الإخفاء */
function pdfAmount(minor: number, currency: Currency, hidden: boolean, sign = false): string {
  if (hidden) return HIDDEN_AMOUNT;
  return formatMoney(safeMinor(minor), currency, sign ? { sign: true } : undefined);
}

function unavailableAmount(locale: PdfLocale, hidden: boolean): string {
  return hidden ? HIDDEN_AMOUNT : txt('unavailable', locale);
}

function sypAmount(minor: number | null, locale: PdfLocale, hidden: boolean): string {
  return minor === null ? unavailableAmount(locale, hidden) : pdfAmount(minor, 'SYP', hidden);
}

function partialNotice(partial: boolean, value: number | null, locale: PdfLocale, hidden: boolean): string {
  return !hidden && partial && value !== null ? `<div class="notice">${escapeHtml(txt('partial', locale))}</div>` : '';
}

/** اسم العملة بلغة المستند */
function currencyName(code: Currency, locale: PdfLocale): string {
  if (locale === 'en') return CURRENCY_LABELS_EN[code]?.label ?? code;
  return CURRENCIES[code]?.label ?? code;
}

/** رقم سعر صرف بأرقام لاتينية بلا كسور زائدة */
function rateNumber(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '—';
  return value.toLocaleString('en-US', { maximumFractionDigits: 4 });
}

/** ختم وقت الإصدار بالتوقيت المحلي */
function nowStamp(): string {
  const d = new Date();
  return `${localDayKey(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

const AR_MONTH_NAMES = [
  'كانون الثاني',
  'شباط',
  'آذار',
  'نيسان',
  'أيار',
  'حزيران',
  'تموز',
  'آب',
  'أيلول',
  'تشرين الأول',
  'تشرين الثاني',
  'كانون الأول',
];

const EN_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** عنوان الشهر بلغة المستند — أي مفتاح مشوّه يُعرض كما هو بلا انهيار */
function monthTitle(month: string, locale: PdfLocale): string {
  const key = typeof month === 'string' ? month : '';
  const [yearText, monthText] = key.split('-');
  const year = Number(yearText);
  const index = Number(monthText) - 1;
  const names = locale === 'en' ? EN_MONTH_NAMES : AR_MONTH_NAMES;
  const name = Number.isInteger(index) && index >= 0 && index < names.length ? names[index] : '';
  if (!name) return key || '—';
  return `${name} ${Number.isFinite(year) ? year : ''}`.trim();
}

/** تسمية نوع الحركة */
function kindLabel(kind: Tx['kind'], locale: PdfLocale): string {
  if (kind === 'income') return txt('income', locale);
  if (kind === 'expense') return txt('expense', locale);
  return txt('transfer', locale);
}

/** اسم الحساب أو شرطة عند غيابه */
function accountLabel(db: DB, id?: string, locale: PdfLocale = 'ar'): string {
  return accountById(db, id)?.name ?? txt('dash', locale);
}

/**
 * شعار محفظتي كـ SVG مضمَّن داخل الترويسة — نفس هندسة src/components/Logo.tsx:
 * مربّع زمردي مستدير، درع ذهبي، لوح غائر، ومحفظة بإبزيم.
 * لا ملفات خارجية ولا صور: كل شيء داخل المستند نفسه.
 */
const LOGO_SVG = `<svg class="logo" viewBox="0 0 1024 1024" width="46" height="46" role="img" aria-label="Mahfazati logo"><defs><linearGradient id="mhBg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0B1914"/><stop offset="0.55" stop-color="#0C2019"/><stop offset="1" stop-color="#0F2A22"/></linearGradient><linearGradient id="mhGold" x1="0.15" y1="0" x2="0.85" y2="1"><stop offset="0" stop-color="#F5D061"/><stop offset="0.45" stop-color="#E5C24F"/><stop offset="1" stop-color="#D4AF37"/></linearGradient><linearGradient id="mhPlate" x1="0.2" y1="0" x2="0.8" y2="1"><stop offset="0" stop-color="#0C231C"/><stop offset="1" stop-color="#07130F"/></linearGradient></defs><rect width="1024" height="1024" rx="228" fill="url(#mhBg)"/><g transform="translate(512 512) scale(1.05) translate(-512 -561)"><path d="M188 250 H836 V500 C836 672 664 800 512 872 C360 800 188 672 188 500 Z" fill="url(#mhBg)" stroke="#D4AF37" stroke-width="30" stroke-linejoin="round"/><path d="M240 302 H784 V496 C784 646 640 752 512 814 C384 752 240 646 240 496 Z" fill="url(#mhPlate)" stroke="#8C6D1F" stroke-width="7" stroke-opacity="0.75" stroke-linejoin="round"/><rect x="352" y="444" width="320" height="212" rx="48" fill="url(#mhGold)" stroke="#8C6D1F" stroke-width="9"/><rect x="396" y="518" width="160" height="13" rx="6.5" fill="#8C6D1F" fill-opacity="0.45"/><circle cx="630" cy="550" r="38" fill="url(#mhPlate)" stroke="#8C6D1F" stroke-width="9"/><circle cx="630" cy="550" r="15" fill="url(#mhGold)"/></g></svg>`;

/** التنسيق الموحّد لكل المستندات — ورقة كريمية، ترويسة زمردية، خطوط ذهب رقيقة */
const PDF_CSS = `
@page { size: A4; margin: 14mm }
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#FBFAF6}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Naskh Arabic','Geeza Pro','Dubai',Tahoma,Arial,sans-serif;color:#17211D;font-size:11px;line-height:1.55;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sheet{max-width:190mm;margin:0 auto;background:#FFFDF8;padding:0 0 8mm}
.band{position:relative;background:linear-gradient(135deg,#0B1914 0%,#0C2019 52%,#0F2A22 100%);color:#F7F4EA;border-radius:10px 10px 4px 4px;padding:14px 16px 16px;overflow:hidden}
.band:after{content:"";position:absolute;left:0;right:0;bottom:0;height:3px;background:linear-gradient(90deg,#8C6D1F,#D4AF37,#F5D061,#D4AF37,#8C6D1F)}
.brandRow{display:flex;align-items:center;gap:12px}
.brandRow .logo{flex:0 0 auto;display:block}
.brandName{font-size:15px;font-weight:800;letter-spacing:.4px;color:#F3D98B}
.brandTag{font-size:9.5px;color:#B9C7BF;margin-top:2px}
.titleWrap{margin-top:12px;border-top:1px solid rgba(212,175,55,.35);padding-top:10px}
.docTitle{font-size:21px;font-weight:800;color:#F5D061;letter-spacing:.6px;margin:0}
.docSub{font-size:9.5px;color:#C6D2CB;margin-top:3px}
.metaRow{display:flex;flex-wrap:wrap;gap:6px 10px;margin-top:9px}
.metaChip{font-size:9.5px;color:#E9E2CE;background:rgba(212,175,55,.12);border:1px solid rgba(212,175,55,.35);border-radius:999px;padding:2px 9px}
.body{padding:0 2px}
.section{margin-top:14px}
.sectionTitle{font-size:10.5px;font-weight:800;color:#0F2A22;border-bottom:1px solid #E3D9BF;padding-bottom:4px;margin:0 0 8px;letter-spacing:.3px}
.rule{height:1px;background:linear-gradient(90deg,rgba(212,175,55,0),#D4AF37,rgba(212,175,55,0));margin:12px 0}
.hero{border:1px solid #E7DFC8;border-radius:10px;background:linear-gradient(180deg,#FFFDF8,#F7F2E4);padding:14px;text-align:center}
.heroLabel{font-size:9px;letter-spacing:1.6px;color:#8A7B4A}
.heroAmount{font-size:26px;font-weight:800;color:#0B1914;margin-top:4px;font-variant-numeric:tabular-nums}
.heroCur{font-size:9.5px;color:#6F6A57;margin-top:2px}
table{width:100%;border-collapse:collapse}
thead{display:table-header-group}
tr{break-inside:avoid;page-break-inside:avoid}
th,td{padding:5px 7px;border-bottom:1px solid #EDE7D6;vertical-align:top}
html[dir="rtl"] th,html[dir="rtl"] td{text-align:right}
html[dir="ltr"] th,html[dir="ltr"] td{text-align:left}
thead th{background:#0F2A22;color:#F3D98B;font-size:9.5px;font-weight:700;letter-spacing:.3px;border-bottom:2px solid #D4AF37;white-space:nowrap}
tbody tr:nth-child(even){background:#FAF7EE}
tbody tr:last-child td{border-bottom:1px solid #E3D9BF}
.amt{font-weight:800;color:#0F2A22;font-variant-numeric:tabular-nums;white-space:nowrap}
.muted{color:#7C7A6B}
.small{font-size:9.5px}
.kv td{border-bottom:1px solid #EFE9DA}
.kv .k{width:36%;color:#6F6A57;font-size:10px;white-space:nowrap}
.kv .v{font-weight:700;color:#16221D}
.cards{display:flex;gap:8px}
.card{flex:1;border:1px solid #E7DFC8;border-top:2px solid #D4AF37;border-radius:9px;background:#FFFDF8;padding:9px 10px;text-align:center}
.card .k{font-size:9.5px;color:#8A7B4A;letter-spacing:.4px}
.card .v{font-size:15px;font-weight:800;color:#0F2A22;margin-top:3px;font-variant-numeric:tabular-nums}
.card.net{border-top-color:#0F2A22}
.notice{margin-top:10px;border:1px solid #E7D9A8;background:#FBF5E1;color:#6E5A16;border-radius:8px;padding:8px 10px;font-size:9.5px}
.rateLine{margin-top:10px;border:1px solid #DCE7DF;background:#F4F8F5;border-radius:8px;padding:8px 10px;font-size:9.5px;color:#274A3C}
.rateLine b{color:#0F2A22}
.totalBox{margin-top:10px;border:1px solid #E7DFC8;border-radius:9px;background:#F7F2E4;padding:10px 12px;font-size:10.5px;color:#3A443C;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}
.totalBox b{color:#0B1914;font-size:13px;font-variant-numeric:tabular-nums}
.signRow{display:flex;gap:12px;margin-top:16px}
.signBox{flex:1;border:1px dashed #C8B77A;border-radius:9px;padding:8px 10px;height:68px;background:#FFFDF8}
.signBox .lbl{font-size:9px;color:#8A7B4A;letter-spacing:.6px}
.signLine{margin-top:28px;height:1px;background:#E3D9BF}
.sheetFoot{margin-top:14px;border-top:1px solid #E3D9BF;padding-top:6px;font-size:9px;color:#8B8778;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}
.empty{color:#8B8778;font-size:10px;padding:10px;text-align:center}
.rateFoot{margin-top:12px;border:1px solid #E3D9BF;border-radius:9px;background:#FFFDF8;padding:9px 11px}
.rateFoot .head{font-size:10px;color:#0F2A22;font-weight:700;margin-bottom:5px}
.rateFoot .head em{color:#6F6A57;font-style:normal;font-weight:400}
.rateTbl th,.rateTbl td{font-size:9px;padding:4px 6px}
.rateTbl thead th{background:#F1EBD8;color:#5C5433;border-bottom:1px solid #D4AF37}
`;

interface SheetParts {
  locale: PdfLocale;
  kind: 'voucher' | 'monthly' | 'debt' | 'multi';
  title: string;
  subtitle: string;
  chips: string[];
  profileName: string;
  body: string;
  footLeft: string;
  footRight: string;
}

/** غلاف المستند: الترويسة بشعارها، الجسم، وتذييل الصفحة */
function pdfSheet(parts: SheetParts): string {
  const { locale } = parts;
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const chips = parts.chips
    .filter((chip) => typeof chip === 'string' && chip.trim().length > 0)
    .map((chip) => `<span class="metaChip">${escapeHtml(chip)}</span>`)
    .join('');
  const profileChip = parts.profileName.trim()
    ? `<span class="metaChip">${escapeHtml(parts.profileName.trim())}</span>`
    : '';
  return `<!doctype html>
<html dir="${dir}" lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(parts.title)}</title>
<style>${PDF_CSS}</style>
</head>
<body>
<div class="sheet" data-doc="${parts.kind}">
<header class="band">
<div class="brandRow">
${LOGO_SVG}
<div>
<div class="brandName">${escapeHtml(txt('appName', locale))}</div>
<div class="brandTag">${escapeHtml(txt('tagline', locale))}</div>
</div>
</div>
<div class="titleWrap">
<h1 class="docTitle">${escapeHtml(parts.title)}</h1>
<div class="docSub">${escapeHtml(parts.subtitle)}</div>
<div class="metaRow">${chips}${profileChip}</div>
</div>
</header>
<main class="body">
${parts.body}
</main>
<footer class="sheetFoot">
<span>${escapeHtml(parts.footLeft)}</span>
<span>${escapeHtml(parts.footRight)}</span>
</footer>
</div>
</body>
</html>`;
}

/** جدول تسمية/قيمة للسندات — الصفوف الفارغة تُسقَط تلقائياً */
function kvTable(rows: Array<[string, string]>): string {
  const body = rows
    .filter(([, value]) => typeof value === 'string' && value.trim().length > 0)
    .map(([label, value]) => `<tr><td class="k">${escapeHtml(label)}</td><td class="v">${escapeHtml(value)}</td></tr>`)
    .join('');
  return `<table class="kv">${body}</table>`;
}

/** صف "لا يوجد" بعرض الأعمدة كلها */
function emptyRow(colspan: number, message: string): string {
  return `<tr><td colspan="${colspan}" class="empty">${escapeHtml(message)}</td></tr>`;
}

/** سطر سعر الصرف المطبَّق على حركة — يظهر فقط عند وجود لقطة مجمّدة */
function appliedRateLine(tx: Tx, locale: PdfLocale): string {
  const rate = tx.appliedRate;
  if (!rate) return '';
  const market = rate.market === 'official' ? txt('marketOfficial', locale) : txt('marketParallel', locale);
  const at = localDayKey(rate.at) || txt('dash', locale);
  const buy = typeof rate.buy === 'number' && Number.isFinite(rate.buy) ? rate.buy : 0;
  const sell = typeof rate.sell === 'number' && Number.isFinite(rate.sell) ? rate.sell : 0;
  return `<div class="rateLine"><b>${escapeHtml(txt('appliedRate', locale))}</b> · ${escapeHtml(market)} · ${escapeHtml(
    `${txt('buyRate', locale)} ${rateNumber(buy)} / ${txt('sellRate', locale)} ${rateNumber(sell)}`,
  )} · ${escapeHtml(`${txt('rateAt', locale)} ${at}`)}</div>`;
}

/** صندوق التوقيع والختم في أسفل السند */
function signBlock(locale: PdfLocale): string {
  return `<div class="signRow">
<div class="signBox"><div class="lbl">${escapeHtml(txt('signature', locale))}</div><div class="signLine"></div></div>
<div class="signBox"><div class="lbl">${escapeHtml(txt('stamp', locale))}</div><div class="signLine"></div></div>
</div>`;
}

function pdfFooterLeft(locale: PdfLocale): string {
  return txt('generatedBy', locale);
}

function pdfFooterRight(locale: PdfLocale, stamp: string): string {
  return `${txt('issuedAt', locale)} ${stamp}`;
}

/** هل الحركة بعملة أجنبية؟ تُستخدم لعرض سطر السعر */
function txCurrencyName(tx: Tx, locale: PdfLocale): string {
  return currencyName(tx.currency, locale);
}

/**
 * سند حركة واحدة: دفع (مصروف) / قبض (دخل) / إشعار تحويل بين حسابين.
 * يعيد null إذا لم توجد الحركة — الشاشة تتعامل مع الغياب بلا استثناء.
 */
export function singleTxHtml(db: DB, txId: string, opts?: PdfOptions): string | null {
  const tx = db.txs.find((item) => item.id === txId);
  if (!tx) return null;

  const locale = opts?.locale ?? 'ar';
  const hidden = pdfMasked(db, opts);
  const stamp = nowStamp();

  const title =
    tx.kind === 'expense'
      ? txt('voucherExpense', locale)
      : tx.kind === 'income'
        ? txt('voucherIncome', locale)
        : txt('voucherTransfer', locale);

  const amountText = pdfAmount(tx.amount, tx.currency, hidden);
  const sourceAccount = accountLabel(db, tx.accountId, locale);
  const targetAccount = accountLabel(db, tx.toAccountId, locale);
  const targetCurrency = accountById(db, tx.toAccountId)?.currency ?? tx.currency;
  const hasToAmount = typeof tx.toAmount === 'number' && Number.isFinite(tx.toAmount);
  const toAmountMinor = hasToAmount ? (tx.toAmount as number) : 0;

  const rows: Array<[string, string]> = [[txt('voucherNo', locale), tx.id]];
  rows.push([txt('date', locale), localDayKey(tx.date) || txt('dash', locale)]);
  if (tx.kind === 'transfer') {
    rows.push([txt('fromAccount', locale), sourceAccount]);
    rows.push([txt('toAccount', locale), targetAccount]);
  } else {
    rows.push([txt('account', locale), sourceAccount]);
  }
  rows.push([txt('currency', locale), txCurrencyName(tx, locale)]);
  rows.push([txt('amount', locale), amountText]);
  if (tx.kind === 'transfer' && hasToAmount) {
    rows.push([
      txt('toAmount', locale),
      `${pdfAmount(toAmountMinor, targetCurrency, hidden)} · ${currencyName(targetCurrency, locale)}`,
    ]);
  }
  const category = categoryById(db, tx.categoryId);
  if (category) rows.push([txt('category', locale), category.name]);
  if (typeof tx.note === 'string' && tx.note.trim()) rows.push([txt('note', locale), tx.note.trim()]);

  const body = `<section class="section">
<div class="hero">
<div class="heroLabel">${escapeHtml(txt('amount', locale))}</div>
<div class="heroAmount">${escapeHtml(amountText)}</div>
<div class="heroCur">${escapeHtml(txCurrencyName(tx, locale))}</div>
</div>
</section>
<div class="rule"></div>
<section class="section">
${kvTable(rows)}
</section>
${appliedRateLine(tx, locale)}
${signBlock(locale)}`;

  return pdfSheet({
    locale,
    kind: 'voucher',
    title,
    subtitle: txt('voucherSub', locale),
    chips: [kindLabel(tx.kind, locale), currencyName(tx.currency, locale)],
    profileName: opts?.profileName ?? '',
    body,
    footLeft: pdfFooterLeft(locale),
    footRight: pdfFooterRight(locale, stamp),
  });
}

export interface MultiTxExport {
  html: string;
  /** عدد الصفوف المعروضة فعلياً (≤ MAX_MULTI_TX) */
  count: number;
  /** هل قُصّت القائمة؟ */
  truncated: boolean;
  /** مجموع كل الحركات بالليرة السورية بسعر كل حركة التاريخي */
  totalSypMinor: number | null;
  missingCurrencies: Currency[];
  isPartialTotal: boolean;
}

/**
 * كشف حركات محدّدة: أول 300 صف، والإجمالي محسوب لكل الحركات لا للمعروض فقط
 * (كسعر صرف كل حركة التاريخي عبر txSypMinor).
 */
export function multiTxHtml(
  db: DB,
  txs: Tx[],
  opts?: PdfOptions & { title?: string },
): MultiTxExport {
  const locale = opts?.locale ?? 'ar';
  const hidden = pdfMasked(db, opts);
  const all = Array.isArray(txs) ? txs : [];
  const rows = all.slice(0, MAX_MULTI_TX);
  const truncated = all.length > MAX_MULTI_TX;
  const total = new PricedTotal();
  const equivalents: (number | null)[] = [];
  for (const tx of all) {
    const amount = txSypMinor(tx, db.settings);
    total.add(tx.currency, tx.amount, amount);
    if (equivalents.length < MAX_MULTI_TX) equivalents.push(amount);
  }
  const totalSypMinor = total.value;
  const stamp = nowStamp();

  const dayOf = (tx: Tx): string => localDayKey(tx.date);
  const days = rows.map(dayOf).filter((day) => day.length > 0).sort();
  const period = days.length ? `${days[0]} → ${days[days.length - 1]}` : txt('dash', locale);

  const bodyRows = rows
    .map((tx, index) => {
      const syp = equivalents[index];
      return `<tr class="row"><td class="muted">${index + 1}</td><td>${escapeHtml(dayOf(tx))}</td><td>${escapeHtml(
        kindLabel(tx.kind, locale),
      )}</td><td class="amt">${escapeHtml(pdfAmount(tx.amount, tx.currency, hidden))}</td><td class="amt">${escapeHtml(
        sypAmount(syp, locale, hidden),
      )}</td><td>${escapeHtml(accountLabel(db, tx.accountId, locale))}</td><td>${escapeHtml(
        categoryById(db, tx.categoryId)?.name ?? txt('dash', locale),
      )}</td><td class="muted">${escapeHtml(tx.note ?? '')}</td></tr>`;
    })
    .join('');

  const head = [
    txt('no', locale),
    txt('date', locale),
    txt('kind', locale),
    txt('amount', locale),
    txt('sypValue', locale),
    txt('account', locale),
    txt('category', locale),
    txt('note', locale),
  ]
    .map((label) => `<th>${escapeHtml(label)}</th>`)
    .join('');

  const notice = truncated
    ? `<div class="notice">${escapeHtml(
        locale === 'ar'
          ? `عُرضت أول ${MAX_MULTI_TX} حركة فقط من أصل ${all.length} حركة — ضيّق الفترة للحصول على كشف كامل.`
          : `Only the first ${MAX_MULTI_TX} of ${all.length} transactions are shown — narrow the period for a complete statement.`,
      )}</div>`
    : '';

  const body = `<section class="section">
<div class="totalBox"><span>${escapeHtml(txt('totalSyp', locale))}</span><b>${escapeHtml(
    sypAmount(totalSypMinor, locale, hidden),
  )}</b></div>
${partialNotice(total.isPartialTotal, totalSypMinor, locale, hidden)}
<div class="notice small">${escapeHtml(
    locale === 'ar'
      ? 'يشمل الإجمالي الحركات القابلة للتحويل بسعر الحركة المثبّت، أو بالسعر الحالي عند غياب اللقطة.'
      : 'The total includes priced transactions at their recorded rate or the current rate if no snapshot exists.',
  )}</div>
</section>
<div class="rule"></div>
<section class="section">
<table>
<thead><tr>${head}</tr></thead>
<tbody>${bodyRows || emptyRow(8, txt('noRows', locale))}</tbody>
</table>
${notice}
</section>`;

  const title = (opts?.title ?? '').trim() || txt('multiTitle', locale);

  const html = pdfSheet({
    locale,
    kind: 'multi',
    title,
    subtitle: txt('multiSub', locale),
    chips: [
      `${txt('shown', locale)}: ${rows.length}${truncated ? ` / ${all.length}` : ''}`,
      `${txt('period', locale)}: ${period}`,
    ],
    profileName: opts?.profileName ?? '',
    body,
    footLeft: pdfFooterLeft(locale),
    footRight: pdfFooterRight(locale, stamp),
  });

  return { html, count: rows.length, truncated, totalSypMinor,
    missingCurrencies: total.missingCurrencies, isPartialTotal: total.isPartialTotal };
}

/** كشف شهر: بطاقات دخل/مصروف/صافي + جدول حركات الشهر (سقف 200 صف مع تنبيه) */
export function monthlyStatementHtml(db: DB, month: string, opts?: PdfOptions): string {
  const locale = opts?.locale ?? 'ar';
  const hidden = pdfMasked(db, opts);
  const stamp = nowStamp();
  const key = typeof month === 'string' ? month.slice(0, 7) : '';
  const rows: Tx[] = [];
  const report = collectMonthlyReport(db, key, rows);
  const truncated = report.txCount > MAX_MONTH_ROWS;

  const bodyRows = rows
    .map((tx, index) => {
      return `<tr class="row"><td class="muted">${index + 1}</td><td>${escapeHtml(
        localDayKey(tx.date),
      )}</td><td>${escapeHtml(kindLabel(tx.kind, locale))}</td><td class="amt">${escapeHtml(
        pdfAmount(tx.amount, tx.currency, hidden),
      )}</td><td>${escapeHtml(accountLabel(db, tx.accountId, locale))}</td><td>${escapeHtml(
        categoryById(db, tx.categoryId)?.name ?? txt('dash', locale),
      )}</td><td class="muted">${escapeHtml(tx.note ?? '')}</td></tr>`;
    })
    .join('');

  const head = [
    txt('no', locale),
    txt('date', locale),
    txt('kind', locale),
    txt('amount', locale),
    txt('account', locale),
    txt('category', locale),
    txt('note', locale),
  ]
    .map((label) => `<th>${escapeHtml(label)}</th>`)
    .join('');

  const notice = truncated
    ? `<div class="notice">${escapeHtml(
        locale === 'ar'
          ? `عُرضت أول ${MAX_MONTH_ROWS} حركة من أصل ${report.txCount} حركة في هذا الشهر.`
          : `Only the first ${MAX_MONTH_ROWS} of ${report.txCount} transactions are shown for this month.`,
      )}</div>`
    : '';

  const body = `<section class="section">
<div class="cards">
<div class="card"><div class="k">${escapeHtml(txt('income', locale))}</div><div class="v">${escapeHtml(
    sypAmount(report.incomeSypMinor, locale, hidden),
  )}</div></div>
<div class="card"><div class="k">${escapeHtml(txt('expense', locale))}</div><div class="v">${escapeHtml(
    sypAmount(report.expenseSypMinor, locale, hidden),
  )}</div></div>
<div class="card net"><div class="k">${escapeHtml(txt('net', locale))}</div><div class="v">${escapeHtml(
    report.netSypMinor === null ? unavailableAmount(locale, hidden) : pdfAmount(report.netSypMinor, 'SYP', hidden, true),
  )}</div></div>
</div>
${partialNotice(report.isPartialTotal, report.netSypMinor, locale, hidden)}
<div class="totalBox"><span>${escapeHtml(txt('txCount', locale))}</span><b>${report.txCount}</b></div>
</section>
<div class="rule"></div>
<section class="section">
<table>
<thead><tr>${head}</tr></thead>
<tbody>${bodyRows || emptyRow(7, txt('noRows', locale))}</tbody>
</table>
${notice}
</section>`;

  return pdfSheet({
    locale,
    kind: 'monthly',
    title: `${txt('monthlyTitle', locale)} — ${monthTitle(key, locale)}`,
    subtitle: txt('monthlySub', locale),
    chips: [`${txt('month', locale)}: ${monthTitle(key, locale)}`],
    profileName: opts?.profileName ?? '',
    body,
    footLeft: pdfFooterLeft(locale),
    footRight: pdfFooterRight(locale, stamp),
  });
}

/** سطر سعر عملة واحدة في تذييل كشف الديون */
interface RateAuditRow {
  currency: Currency;
  buy: number;
  sell: number;
  source: string;
}

/** أسعار اليوم لكل عملة مستخدمة في الكشف — أساس التدقيق في التذييل */
function rateAudit(db: DB, currencies: Currency[], locale: PdfLocale): RateAuditRow[] {
  const seen = new Set<Currency>();
  const rows: RateAuditRow[] = [];
  for (const currency of currencies) {
    if (seen.has(currency)) continue;
    seen.add(currency);
    if (currency === 'SYP') {
      rows.push({ currency, buy: 1, sell: 1, source: txt('baseCurrency', locale) });
      continue;
    }
    const quote = rateQuote(db.settings, currency);
    const buy = typeof quote.buy === 'number' && Number.isFinite(quote.buy) ? quote.buy : 0;
    const sell = typeof quote.sell === 'number' && Number.isFinite(quote.sell) ? quote.sell : 0;
    const rawSource = typeof quote.source === 'string' ? quote.source.trim() : '';
    const source = buy > 0 ? rawSource || txt('sourceUnavailable', locale) : txt('sourceUnavailable', locale);
    rows.push({ currency, buy, sell, source });
  }
  return rows;
}

/**
 * كشف ديون شخص واحد: كل ديونه في الاتجاهين مع المسدَّد والمتبقي،
 * والإجمالي محوّل لليرة بسعر اليوم مع تذييل يوثّق تاريخ السعر ومصدره (قابل للتدقيق).
 */
export function debtPersonHtml(db: DB, person: string, opts?: PdfOptions): string {
  const locale = opts?.locale ?? 'ar';
  const hidden = pdfMasked(db, opts);
  const stamp = nowStamp();
  const name = typeof person === 'string' ? person.trim() : '';
  const today = localDayKey(new Date());

  const debts: Debt[] = db.debts.filter((debt) => {
    const owner = typeof debt.person === 'string' ? debt.person.trim() : '';
    return name.length > 0 && owner === name;
  });

  const remainingTotal = new PricedTotal();
  const currencies: Currency[] = [];
  for (const debt of debts) {
    const remaining = Math.max(0, safeMinor(debt.amount) - safeMinor(debt.paid));
    remainingTotal.add(debt.currency, remaining, tryConvertMinor(remaining, debt.currency, 'SYP', db.settings));
    currencies.push(debt.currency);
  }

  const rateRows = rateAudit(db, currencies, locale);
  const sources = [...new Set(rateRows.filter((row) => row.currency !== 'SYP').map((row) => row.source))]
    .filter((source) => source.length > 0)
    .join(' · ');
  const sourceText = sources || txt('baseCurrency', locale);
  const rateSentence = `${txt('rateFootHead', locale)} ${today} — ${txt('source', locale)}: ${sourceText}`;

  const bodyRows = debts
    .map((debt, index) => {
      const amount = safeMinor(debt.amount);
      const paid = safeMinor(debt.paid);
      const remaining = Math.max(0, amount - paid);
      const direction = debt.direction === 'owed' ? txt('directionOwed', locale) : txt('directionOwing', locale);
      const due =
        typeof debt.dueDate === 'string' && debt.dueDate.length >= 10 ? debt.dueDate.slice(0, 10) : txt('dash', locale);
      return `<tr class="row"><td class="muted">${index + 1}</td><td>${escapeHtml(direction)}</td><td>${escapeHtml(
        localDayKey(debt.date) || txt('dash', locale),
      )}</td><td class="amt">${escapeHtml(pdfAmount(amount, debt.currency, hidden))}</td><td>${escapeHtml(
        pdfAmount(paid, debt.currency, hidden),
      )}</td><td class="amt">${escapeHtml(pdfAmount(remaining, debt.currency, hidden))}</td><td>${escapeHtml(
        currencyName(debt.currency, locale),
      )}</td><td>${escapeHtml(due)}</td><td class="muted">${escapeHtml(debt.note ?? '')}</td></tr>`;
    })
    .join('');

  const head = [
    txt('no', locale),
    txt('person', locale),
    txt('date', locale),
    txt('amount', locale),
    txt('paid', locale),
    txt('remaining', locale),
    txt('currency', locale),
    txt('dueDate', locale),
    txt('note', locale),
  ]
    .map((label) => `<th>${escapeHtml(label)}</th>`)
    .join('');

  const rateTable = rateRows.length
    ? `<table class="rateTbl"><thead><tr><th>${escapeHtml(txt('currency', locale))}</th><th>${escapeHtml(
        txt('buyRate', locale),
      )}</th><th>${escapeHtml(txt('sellRate', locale))}</th><th>${escapeHtml(
        txt('source', locale),
      )}</th></tr></thead><tbody>${rateRows
        .map(
          (row) =>
            `<tr><td>${escapeHtml(currencyName(row.currency, locale))}</td><td>${escapeHtml(
              rateNumber(row.buy),
            )}</td><td>${escapeHtml(rateNumber(row.sell))}</td><td>${escapeHtml(row.source)}</td></tr>`,
        )
        .join('')}</tbody></table>`
    : '';

  const body = `<section class="section">
<div class="totalBox"><span>${escapeHtml(txt('totalRemaining', locale))} · ${escapeHtml(
    txt('totalSyp', locale),
  )}</span><b>${escapeHtml(sypAmount(remainingTotal.value, locale, hidden))}</b></div>
${partialNotice(remainingTotal.isPartialTotal, remainingTotal.value, locale, hidden)}
</section>
<div class="rule"></div>
<section class="section">
<table>
<thead><tr>${head}</tr></thead>
<tbody>${bodyRows || emptyRow(9, txt('noDebts', locale))}</tbody>
</table>
</section>
<div class="rateFoot">
<div class="head">${escapeHtml(rateSentence)}</div>
<div class="small muted">${escapeHtml(
    locale === 'ar'
      ? 'إجمالي المتبقي بالليرة محسوب بسعر اليوم أعلاه — كل رقم في هذا الكشف قابل للتدقيق.'
      : 'The remaining SYP total uses today’s rates above — every figure in this statement is auditable.',
  )}</div>
${rateTable}
</div>`;

  return pdfSheet({
    locale,
    kind: 'debt',
    title: `${txt('debtTitle', locale)}${name ? ` — ${name}` : ''}`,
    subtitle: txt('debtSub', locale),
    chips: [
      name ? `${txt('person', locale)}: ${name}` : '',
      `${txt('txCount', locale)}: ${debts.length}`,
    ],
    profileName: opts?.profileName ?? '',
    body,
    footLeft: rateSentence,
    footRight: pdfFooterRight(locale, stamp),
  });
}
