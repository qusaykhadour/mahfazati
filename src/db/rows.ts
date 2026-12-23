/**
 * أدوات صفوف SQLite: تحقق المبالغ (وحدات صغرى صحيحة)، تطبيع نص البحث،
 * تاريخ/شهر الحركة، ومؤشر الترقيم التدريجي (cursor).
 *
 * قاعدة صارمة: لا `float` في أي مبلغ. كل مبلغ يُتحقق بـ`Number.isSafeInteger`
 * وسقف `MAX_MONEY_MINOR` قبل bind، وكل جمع تحقق يُجرى بـ`BigInt`.
 *
 * @module db/rows
 */

/* ==================== حدود المال ==================== */

/** سقف المبلغ بأصغر وحدة: 10^15 = مليون مليار — نفس سقف legacy `MAX_AMOUNT_MINOR` */
export const MAX_MONEY_MINOR = 1_000_000_000_000_000;

/** سقف سعر الصرف المسموح (ليرة لكل وحدة) — نفس سقف `money.MAX_RATE` */
export const MAX_RATE_VALUE = 1_000_000_000;

/** مبلغ غير صالح: كسر، سالب، تجاوز السقف، أو غير آمن في JS */
export class InvalidMoneyError extends Error {
  readonly field: string;
  readonly value: unknown;

  constructor(field: string, value: unknown, reason: string) {
    super(`invalid-money:${field}:${reason}`);
    this.name = 'InvalidMoneyError';
    this.field = field;
    this.value = value;
  }
}

/** بيانات صف غير صالحة (تاريخ تالف، معرّف فارغ، …) */
export class InvalidRowDataError extends Error {
  readonly field: string;

  constructor(field: string, reason: string) {
    super(`invalid-row-data:${field}:${reason}`);
    this.name = 'InvalidRowDataError';
    this.field = field;
  }
}

/**
 * يتحقق من مبلغ بوحدات صغرى: عدد صحيح آمن، غير سالب، داخل السقف.
 * يرمي `InvalidMoneyError` — لا يقصّ بصمت ولا يقرّب كسراً.
 */
export function assertMoneyMinor(value: unknown, field = 'amount'): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new InvalidMoneyError(field, value, 'not-finite');
  }
  if (!Number.isInteger(value)) {
    throw new InvalidMoneyError(field, value, 'not-integer');
  }
  if (!Number.isSafeInteger(value)) {
    throw new InvalidMoneyError(field, value, 'not-safe-integer');
  }
  if (value < 0) throw new InvalidMoneyError(field, value, 'negative');
  if (value > MAX_MONEY_MINOR) throw new InvalidMoneyError(field, value, 'above-max');
  return value;
}

/** نفس تحقق المبلغ لكن يسمح بالصفر فقط كقيمة افتراضية (paid/saved/opening) */
export const assertNonNegativeMinor = assertMoneyMinor;

/**
 * يتحقق من سعر صرف: عدد منتهٍ موجب داخل السقف. الأسعار ليست وحدات صغرى
 * (قد تحمل كسرين عشريين مثل 14950.75) فتُخزَّن كما هي في عمود `*_sort_minor`
 * (SQLite يحفظها REAL لأن التحويل غير خساري).
 */
export function assertRateValue(value: unknown, field = 'rate'): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new InvalidMoneyError(field, value, 'not-finite');
  }
  if (value <= 0) throw new InvalidMoneyError(field, value, 'not-positive');
  if (value > MAX_RATE_VALUE) throw new InvalidMoneyError(field, value, 'above-max');
  return value;
}

/** مبلغ → BigInt للتحقق (يرفض الكسور والأرقام غير الآمنة) */
export function minorToBigInt(value: unknown, field = 'amount'): bigint {
  return BigInt(assertMoneyMinor(value, field));
}

/** BigInt → number مع ضمان البقاء داخل الحد الآمن (قبل أي bind) */
export function bigintToMinorNumber(value: bigint, field = 'amount'): number {
  if (value < BigInt(0) || value > BigInt(MAX_MONEY_MINOR)) {
    throw new InvalidMoneyError(field, value.toString(), 'above-max');
  }
  const asNumber = Number(value);
  if (!Number.isSafeInteger(asNumber)) {
    throw new InvalidMoneyError(field, value.toString(), 'not-safe-integer');
  }
  return asNumber;
}

/* ==================== نص البحث ==================== */

const TASHKEEL = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
// Intentional sanitization: remove ASCII C0 and DEL controls from searchable text.
// eslint-disable-next-line no-control-regex -- the control range is the security boundary being removed
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g;

/** يزيل التشكيل ويوحّد الألف/الياء/التاء المربوطة ويقصّ المسافات */
export function foldArabic(input: string): string {
  return input
    .replace(TASHKEEL, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\u0640/g, '');
}

/** سقف طول نص البحث المفهرس — يمنع صفوفاً ضخمة */
export const MAX_SEARCH_NORM_LENGTH = 160;

/**
 * النص المخزَّن في `*_norm`: مطبَّع، صغير الحروف، مسافات موحّدة، بسقف طول.
 * هذا العمود **غير مشفّر** عمداً (فهرسة/بحث) لكنه محمي بـ`row_mac`.
 */
export function normalizeSearch(text: string | null | undefined): string | null {
  if (typeof text !== 'string') return null;
  const cleaned = foldArabic(text.replace(CONTROL_CHARS, ' '))
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  return cleaned.slice(0, MAX_SEARCH_NORM_LENGTH);
}

/** اسم مقروء (غير مطبَّع) — تقليم فقط، بلا تغيير حروف */
export function normalizeDisplayText(text: string): string {
  return text.replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim();
}

/* ==================== التاريخ ==================== */

export interface TxDateParts {
  /** مللي ثانية epoch — عمود الفرز والتاريخ الحقيقي */
  occurredAtMs: number;
  /** يوم محلي بصيغة YYYY-MM-DD */
  dateYmd: string;
  /** شهر بصيغة YYYY-MM */
  monthYm: string;
}

/** يوم/شهر من طابع millisecond (UTC — نفس ما تفعله legacy عبر ISO) */
export function dayFromMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function monthFromMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 7);
}

/**
 * يشتق أعمدة التاريخ من نص ISO — يرمي على تاريخ غير قابل للتحليل.
 *
 * `date_ymd`/`month_ym` يُقتطعان من **النص الأصلي** (نفس سلوك legacy:
 * `slice(0,10)` و`slice(0,7)`) كي لا ينتقل شهر حركة بتوقيت محلي إلى الشهر
 * السابق عند التحويل إلى UTC. أما `occurred_at_ms` فهو اللحظة الحقيقية بلا لبس.
 */
export function parseTxDate(iso: string): TxDateParts {
  if (typeof iso !== 'string' || !iso) throw new InvalidRowDataError('date', 'empty');
  const occurredAtMs = Date.parse(iso);
  if (!Number.isFinite(occurredAtMs)) throw new InvalidRowDataError('date', 'unparseable');
  const dayPart = iso.slice(0, 10);
  const monthPart = iso.slice(0, 7);
  return {
    occurredAtMs,
    dateYmd: /^\d{4}-\d{2}-\d{2}$/.test(dayPart) ? dayPart : dayFromMs(occurredAtMs),
    monthYm: /^\d{4}-\d{2}$/.test(monthPart) ? monthPart : monthFromMs(occurredAtMs),
  };
}

/** يعيد تاريخ ISO من millisecond — الشكل المعتمد في نماذج الواجهة */
export function isoFromMs(ms: number): string {
  if (!Number.isFinite(ms)) throw new InvalidRowDataError('date', 'unparseable');
  return new Date(ms).toISOString();
}

/** يوم اختياري (dueDate/debt date) — null إذا غاب أو تلف */
export function parseOptionalDateMs(iso: string | null | undefined): number | null {
  if (iso === null || iso === undefined || iso === '') return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/** يوم YYYY-MM-DD صالح؟ */
export function isValidDay(day: string): boolean {
  return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day);
}

/* ==================== الترقيم التدريجي ==================== */

export interface TxCursor {
  occurredAtMs: number;
  id: string;
}

/** cursor نصي ثابت الشكل: `<ms>:<id>` (id لا يحوي ':' في معرّفات التطبيق) */
export function encodeTxCursor(cursor: TxCursor): string {
  return `${cursor.occurredAtMs}:${cursor.id}`;
}

export function decodeTxCursor(raw: string | null | undefined): TxCursor | null {
  if (typeof raw !== 'string' || !raw) return null;
  const index = raw.indexOf(':');
  if (index <= 0) return null;
  const ms = Number(raw.slice(0, index));
  const id = raw.slice(index + 1);
  if (!Number.isFinite(ms) || !id) return null;
  return { occurredAtMs: ms, id };
}

/* ==================== معرّفات ==================== */

/** معرّف صف SQLite آمن (نص غير فارغ بسقف طول) */
export function assertRowId(value: unknown, field = 'id'): string {
  if (typeof value !== 'string') throw new InvalidRowDataError(field, 'not-string');
  const clean = value.trim();
  if (!clean) throw new InvalidRowDataError(field, 'empty');
  // 256: يترك مجالاً لمعرّف SQLite الفيزيائي «L:<spaceId>:<logicalId>» في الدفتر
  // الصفّي (v4.6.0 / M3) الذي يعزل المساحات رغم أن المخطط القديم يعرّف id كمفتاح
  // أساس عالمي. المعرّفات المنطقية نفسها تبقى بسقف 64 في التحقق من النماذج.
  if (clean.length > 256) throw new InvalidRowDataError(field, 'too-long');
  return clean;
}
