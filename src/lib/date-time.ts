// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * 🗓️ منطق التقويم النقي (v3.9.1) — يُستعمل من `UnifiedDateTimePicker` ومن الاختبارات.
 *
 * قرارات مقصودة:
 *  - **كل شيء محلي (Local time)** في الواجهة: المستخدم يرى يومه المحلي. التحويل إلى
 *    ISO (`toISOString`) يحدث مرة واحدة عند الحفظ، فلا يتزحزح اليوم بسبب UTC.
 *  - تاريخ الاستحقاق (الديون) نص `YYYY-MM-DD` بلا وقت — يطابق `isValidDueDate` في
 *    `storage.ts` ولا يحتاج أي كتابة يدوية.
 *  - دالة `buildMonthMatrix` تعيد ٦ صفوف × ٧ خلايا ثابتة (42 خلية): شبكة لا «تقفز»
 *    بين الشهور، والخلايا الفارغة `day: null` تُرسم معتمة.
 *  - لا تبعية أصلية جديدة ولا `Intl` للأشهر: أسماء الشهور تأتي من `selectors.ts`
 *    (عربي/إنجليزي) وأسماء الأيام تُشتق من جدول ثابت هنا — نفس النصوص في كل جهاز.
 */
import type { Locale } from './i18n';

export type CalendarMode = 'date' | 'datetime';

export interface DateParts {
  year: number;
  /** 1..12 */
  month: number;
  /** 1..31 */
  day: number;
  /** 0..23 */
  hour: number;
  /** 0..59 */
  minute: number;
}

/** يوم واحد بالملي ثانية */
const DAY_MS = 24 * 60 * 60 * 1000;

/** حدّ أعلى للسنة: يمنع تواريخ خيالية تُفسد حساب التقويم */
export const MAX_YEAR = 2200;
/** حدّ أدنى للسنة: قبل هذا لا معنى مالي لتاريخ حركة */
export const MIN_YEAR = 1970;

/** رقم بصيغة خانتين لاتينية (يُعزل اتجاهياً عند العرض) */
export function pad2(value: number): string {
  const n = Math.trunc(Math.abs(Number(value))) % 100;
  return n < 10 ? `0${n}` : String(n);
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** عدد أيام الشهر (month: 1..12) — 0 لأي شهر غير صالح */
export function daysInMonth(year: number, month: number): number {
  if (!Number.isInteger(year) || !Number.isInteger(month)) return 0;
  if (month < 1 || month > 12) return 0;
  if (year < MIN_YEAR || year > MAX_YEAR) return 0;
  return [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

/** هل التركيبة تاريخ حقيقي؟ (30 شباط = false، لا تقريب صامت) */
export function isValidDateParts(parts: Pick<DateParts, 'year' | 'month' | 'day'>): boolean {
  const days = daysInMonth(parts.year, parts.month);
  return days > 0 && Number.isInteger(parts.day) && parts.day >= 1 && parts.day <= days;
}

/** التاريخ الحالي بالتوقيت المحلي */
export function nowParts(now: Date = new Date()): DateParts {
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
    hour: now.getHours(),
    minute: now.getMinutes(),
  };
}

/** `YYYY-MM-DD` من أجزاء محلية */
export function toDateKey(parts: Pick<DateParts, 'year' | 'month' | 'day'>): string {
  return `${String(parts.year).padStart(4, '0')}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

// A civil date already names a local day. Parsing it as a UTC instant would
// move it to the previous day west of Greenwich. Only timestamps need conversion.
export function localDate(value: string): Date {
  if (value.length === 10) {
    const parts = parseDateKey(value);
    return parts ? new Date(parts.year, parts.month - 1, parts.day) : new Date(NaN);
  }
  return new Date(value);
}

function localKey(value: string | Date, includeDay: boolean): string {
  const date = typeof value === 'string' ? localDate(value) : value;
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) return '';
  const month = `${String(date.getFullYear()).padStart(4, '0')}-${pad2(date.getMonth() + 1)}`;
  return includeDay ? `${month}-${pad2(date.getDate())}` : month;
}

/** Device-local YYYY-MM-DD for an instant, or the original calendar date. */
export function localDayKey(value: string | Date): string {
  return localKey(value, true);
}

/** Device-local YYYY-MM, with no conversion of the stored ISO timestamp. */
export function localMonthKey(value: string | Date): string {
  return localKey(value, false);
}

/** ISO كامل من أجزاء **محلية** — التحويل الوحيد إلى UTC */
export function toDateTimeISO(parts: DateParts): string {
  const date = new Date(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    0,
    0
  );
  return date.toISOString();
}

/** يقرأ `YYYY-MM-DD` (بلا وقت) ويعيد أجزاء محلية — null لأي شكل غير صالح */
export function parseDateKey(value?: string | null): DateParts | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.slice(0, 10));
  if (!match) return null;
  const parts: DateParts = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: 0,
    minute: 0,
  };
  return isValidDateParts(parts) ? parts : null;
}

/** يقرأ ISO (أو `YYYY-MM-DD`) ويعيد أجزاء **محلية** — null لأي شكل غير صالح */
export function parseISODateTime(value?: string | null): DateParts | null {
  if (typeof value !== 'string' || !value) return null;
  const dateOnly = parseDateKey(value);
  if (dateOnly && value.length <= 10) return dateOnly;
  const stamp = Date.parse(value);
  if (!Number.isFinite(stamp)) return dateOnly;
  const date = new Date(stamp);
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    hour: date.getHours(),
    minute: date.getMinutes(),
  };
}

/** أيام الشهر القصيرة بالأسماء المتاحة بلا `Intl` */
const WEEKDAYS: Record<Locale, readonly string[]> = {
  ar: ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
};

/** اسم يوم الأسبوع القصير من فهرس 0 = الأحد */
export function weekdayShort(index: number, locale: Locale = 'ar'): string {
  const list = WEEKDAYS[locale === 'en' ? 'en' : 'ar'];
  const safe = ((Math.trunc(index) % 7) + 7) % 7;
  return list[safe];
}

/** ترتيب الأيام في الشبكة: الأحد أولاً (مطابق لعرض `date` في RN) */
export function weekHeader(locale: Locale = 'ar'): string[] {
  return Array.from({ length: 7 }, (_, index) => weekdayShort(index, locale));
}

export interface CalendarCell {
  /** رقم اليوم، أو null للخلية الفارغة */
  day: number | null;
  /** `YYYY-MM-DD` للخلية الصالحة فقط */
  key: string | null;
}

/**
 * شبكة الشهر: ٦ صفوف × ٧ خلايا، تبدأ من الأحد.
 * الخلايا الفارغة قبل أول يوم وبعد آخر يوم `day: null`.
 */
export function buildMonthMatrix(year: number, month: number): CalendarCell[] {
  const days = daysInMonth(year, month);
  if (days === 0) return Array.from({ length: 42 }, () => ({ day: null, key: null }));
  const firstWeekday = new Date(year, month - 1, 1).getDay();
  const cells: CalendarCell[] = [];
  for (let index = 0; index < 42; index += 1) {
    const day = index - firstWeekday + 1;
    if (day < 1 || day > days) {
      cells.push({ day: null, key: null });
    } else {
      cells.push({ day, key: toDateKey({ year, month, day }) });
    }
  }
  return cells;
}

/** إزاحة الشهر بأمان (كانون الأول + ١ = كانون الثاني من السنة التالية) */
export function shiftMonth(
  parts: Pick<DateParts, 'year' | 'month'>,
  delta: number
): { year: number; month: number } {
  const zeroBased = parts.year * 12 + (parts.month - 1) + Math.trunc(delta);
  const year = Math.floor(zeroBased / 12);
  const month = (zeroBased % 12 + 12) % 12 + 1;
  return {
    year: Math.min(MAX_YEAR, Math.max(MIN_YEAR, year)),
    month,
  };
}

/** إزاحة السنة مع تثبيت اليوم في حدود الشهر (29 شباط ← 28 شباط) */
export function shiftYear(parts: DateParts, delta: number): DateParts {
  const year = Math.min(MAX_YEAR, Math.max(MIN_YEAR, parts.year + Math.trunc(delta)));
  const days = daysInMonth(year, parts.month);
  return { ...parts, year, day: Math.min(parts.day, Math.max(1, days)) };
}

/**
 * اختيار اليوم داخل الشهر نفسه: يوم غير موجود في الشهر يُقصّ لآخره
 * (٣١ آذار ← ٣٠ نيسان) بدل إنتاج تاريخ غير صالح.
 */
export function setDayClamped(parts: DateParts, day: number): DateParts {
  const days = daysInMonth(parts.year, parts.month);
  const next = Math.max(1, Math.min(days, Math.trunc(day) || 1));
  return { ...parts, day: next };
}

/** ساعة/دقيقة ضمن النطاق — أي قيمة فاسدة تُقرَّب لأقرب حدّ صالح */
export function clampTime(hour: number, minute: number): { hour: number; minute: number } {
  const h = Number.isFinite(hour) ? Math.trunc(hour) : 0;
  const m = Number.isFinite(minute) ? Math.trunc(minute) : 0;
  return { hour: Math.min(23, Math.max(0, h)), minute: Math.min(59, Math.max(0, m)) };
}

/** خطوة ساعة/دقيقة داخل اليوم (تدور: 23 + 1 = 0) */
export function stepHour(hour: number, delta: number): number {
  return ((Math.trunc(hour) + Math.trunc(delta)) % 24 + 24) % 24;
}

export function stepMinute(minute: number, delta: number, step = 5): number {
  const size = Math.max(1, Math.trunc(step));
  return ((Math.trunc(minute) + Math.trunc(delta) * size) % 60 + 60) % 60;
}

/**
 * سنوات الاختيار السريع (v3.9.1): السنة الحالية ثم التاليات — لاختيار استحقاق
 * دين في 2026/2027/2028 بضغطة واحدة بلا كتابة.
 */
export function quickYears(center: number, span = 4): number[] {
  const start = Math.min(MAX_YEAR, Math.max(MIN_YEAR, Math.trunc(center)));
  return Array.from({ length: Math.max(1, Math.trunc(span)) }, (_, index) =>
    Math.min(MAX_YEAR, start + index)
  );
}

/** ميللي ثانية ليوم محلي (للمقارنة بين تواريخ بلا وقت) */
export function localDayStamp(parts: Pick<DateParts, 'year' | 'month' | 'day'>): number {
  return new Date(parts.year, parts.month - 1, parts.day).getTime();
}

/** هل التاريخ المعطى هو اليوم المحلي؟ */
export function isToday(parts: Pick<DateParts, 'year' | 'month' | 'day'>, now = new Date()): boolean {
  const today = nowParts(now);
  return parts.year === today.year && parts.month === today.month && parts.day === today.day;
}

/** هل التاريخان نفس اليوم؟ (قارن بـ`localDayStamp` لا بالنص) */
export function isSameDay(a: DateParts, b: DateParts): boolean {
  return localDayStamp(a) === localDayStamp(b);
}

/** فرق الأيام بين تاريخين محليين (b − a) */
export function daysBetween(a: DateParts, b: DateParts): number {
  return Math.round((localDayStamp(b) - localDayStamp(a)) / DAY_MS);
}

/**
 * النص المعروض في الحقل: «١٥ تموز ٢٠٢٦ · 14:30» (الأرقام لاتينية لعزل ثنائي الاتجاه).
 * `monthName` يُمرَّر من طبقة الترجمة (`monthLabel`) فلا نص شهر مكرّر هنا.
 */
export function formatPickerValue(
  parts: DateParts,
  monthName: string,
  mode: CalendarMode
): string {
  const month = monthName.endsWith(' ' + parts.year) ? monthName : monthName + ' ' + parts.year;
  const date = `${parts.day} ${month}`;
  return mode === 'datetime' ? `${date} · ${pad2(parts.hour)}:${pad2(parts.minute)}` : date;
}

/** قيمة الحقل المناسبة لكل وضع: ISO كامل للحركة، `YYYY-MM-DD` للاستحقاق */
export function serializeParts(parts: DateParts, mode: CalendarMode): string {
  return mode === 'datetime' ? toDateTimeISO(parts) : toDateKey(parts);
}
