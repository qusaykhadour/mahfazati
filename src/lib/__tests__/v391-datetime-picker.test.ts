// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildMonthMatrix,
  daysInMonth,
  formatPickerValue,
  isLeapYear,
  isValidDateParts,
  parseDateKey,
  parseISODateTime,
  quickYears,
  serializeParts,
  setDayClamped,
  shiftMonth,
  shiftYear,
  stepHour,
  stepMinute,
  toDateKey,
  toDateTimeISO,
  weekHeader,
} from '../date-time';

/**
 * v3.9.1 — تقويم التاريخ/الوقت الموحّد.
 *
 * المنطق كله نقي في `lib/date-time.ts`: شبكة شهر ثابتة، تحويل محلي ↔ ISO،
 * واختيار سنوات مستقبلية للديون (2026/2027/2028) بلا كتابة نصية.
 */

const ROOT = join(__dirname, '..', '..', '..');
const readSource = (relativePath: string): string =>
  readFileSync(join(ROOT, relativePath), 'utf8');

describe('أيام الشهر والشبكة', () => {
  it('عدد الأيام صحيح للسنة الكبيسة والعادية', () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2026)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
    expect(isLeapYear(1900)).toBe(false);
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2026, 4)).toBe(30);
    expect(daysInMonth(2026, 12)).toBe(31);
    expect(daysInMonth(2026, 13)).toBe(0);
  });

  it('الشبكة دائماً ٦×٧ = ٤٢ خلية', () => {
    const cells = buildMonthMatrix(2026, 7);
    expect(cells).toHaveLength(42);
    const days = cells.filter((cell) => cell.day !== null);
    expect(days).toHaveLength(31);
    expect(cells[0].key === null || /^\d{4}-\d{2}-\d{2}$/.test(cells[0].key)).toBe(true);
  });

  it('محاذاة أول يوم: تموز 2026 يبدأ يوم الأربعاء', () => {
    const cells = buildMonthMatrix(2026, 7);
    const firstFilled = cells.findIndex((cell) => cell.day === 1);
    expect(firstFilled).toBe(3); // الأحد=0، الاثنين=1، الثلاثاء=2، الأربعاء=3
    expect(cells[firstFilled].key).toBe('2026-07-01');
  });

  it('أسماء الأيام سبعة باللغتين', () => {
    expect(weekHeader('ar')).toHaveLength(7);
    expect(weekHeader('en')).toHaveLength(7);
    expect(weekHeader('en')[0]).toBe('Sun');
  });
});

describe('التنقل بين الشهور والسنوات', () => {
  it('كانون الأول + ١ = كانون الثاني من السنة التالية', () => {
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
  });

  it('كانون الثاني − ١ = كانون الأول من السنة السابقة', () => {
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
  });

  it('إزاحة ١٢ شهراً تغيّر السنة فقط', () => {
    expect(shiftMonth({ year: 2026, month: 5 }, 12)).toEqual({ year: 2027, month: 5 });
  });

  it('٢٩ شباط يُقصّ إلى ٢٨ عند الانتقال لسنة عادية', () => {
    const parts = { year: 2024, month: 2, day: 29, hour: 10, minute: 0 };
    expect(shiftYear(parts, 2)).toEqual({ year: 2026, month: 2, day: 28, hour: 10, minute: 0 });
  });

  it('اختيار يوم غير موجود في الشهر يُقصّ لآخر يوم فيه', () => {
    const parts = { year: 2026, month: 4, day: 10, hour: 0, minute: 0 };
    expect(setDayClamped(parts, 31).day).toBe(30);
    expect(setDayClamped(parts, 0).day).toBe(1);
  });

  it('سنوات الاختيار السريع تبدأ من السنة الحالية (2026/2027/2028...)', () => {
    expect(quickYears(2026, 4)).toEqual([2026, 2027, 2028, 2029]);
    expect(quickYears(2026, 1)).toEqual([2026]);
  });
});

describe('الوقت — خطوات مضبوطة', () => {
  it('الساعة تدور داخل اليوم', () => {
    expect(stepHour(23, 1)).toBe(0);
    expect(stepHour(0, -1)).toBe(23);
    expect(stepHour(10, 3)).toBe(13);
  });

  it('الدقيقة تدور بخطوة ٥ افتراضية', () => {
    expect(stepMinute(0, -1)).toBe(55);
    expect(stepMinute(58, 1)).toBe(3);
    expect(stepMinute(30, 1, 15)).toBe(45);
  });
});

describe('التحويل محلي ↔ ISO', () => {
  it('ISO الناتج يعيد نفس الأجزاء المحلية (لا إزاحة UTC)', () => {
    const parts = { year: 2026, month: 7, day: 15, hour: 14, minute: 30 };
    const iso = toDateTimeISO(parts);
    expect(parseISODateTime(iso)).toEqual(parts);
  });

  it('`YYYY-MM-DD` لموعد الاستحقاق يُقرأ ويعود بنفس اليوم', () => {
    expect(parseDateKey('2028-03-01')).toEqual({
      year: 2028,
      month: 3,
      day: 1,
      hour: 0,
      minute: 0,
    });
    expect(toDateKey({ year: 2028, month: 3, day: 1 })).toBe('2028-03-01');
  });

  it('تاريخ غير موجود يُرفض بدل تصحيحه بصمت', () => {
    expect(parseDateKey('2026-02-30')).toBeNull();
    expect(parseDateKey('2026-13-01')).toBeNull();
    expect(isValidDateParts({ year: 2026, month: 2, day: 29 })).toBe(false);
    expect(isValidDateParts({ year: 2024, month: 2, day: 29 })).toBe(true);
  });

  it('قيمة فارغة أو فاسدة لا ترمي', () => {
    expect(parseISODateTime(undefined)).toBeNull();
    expect(parseISODateTime('')).toBeNull();
    expect(parseISODateTime('not-a-date')).toBeNull();
  });

  it('serializeParts: ISO كامل للحركة، تاريخ فقط للاستحقاق', () => {
    const parts = { year: 2026, month: 12, day: 31, hour: 23, minute: 5 };
    expect(serializeParts(parts, 'date')).toBe('2026-12-31');
    expect(serializeParts(parts, 'datetime')).toBe(toDateTimeISO(parts));
  });
});

describe('النص المعروض للحقل', () => {
  const parts = { year: 2026, month: 7, day: 15, hour: 9, minute: 5 };

  it('وضع الحركة يُظهر الوقت، ووضع الدين لا يُظهره', () => {
    expect(formatPickerValue(parts, 'تموز', 'datetime')).toContain('09:05');
    expect(formatPickerValue(parts, 'تموز', 'date')).not.toContain(':');
    expect(formatPickerValue(parts, 'July', 'date')).toBe('15 July 2026');
  });
});

describe('الربط بالشاشات: لا كتابة نصية للتاريخ', () => {
  it('نموذج الحركة يستعمل التقويم بوضع datetime', () => {
    const source = readSource('src/components/TxForm.tsx');
    expect(source).toContain('UnifiedDateTimePicker');
    expect(source).toContain('mode="datetime"');
  });

  it('نموذج الدين يستعمل التقويم بوضع date وزر مسح', () => {
    const source = readSource('src/app/debt-form.tsx');
    expect(source).toContain('mode="date"');
    expect(source).toContain('onClear={() => setDueDate(\'\')}');
  });

  it('المكوّن لا يستورد أي تبعية أصلية جديدة (لا datetimepicker)', () => {
    const source = readSource('src/components/UnifiedDateTimePicker.tsx');
    // تعليق المكوّن يذكر الحزمة المرفوضة للتوثيق — الحكم على الاستيراد الفعلي وحده
    expect(source).not.toMatch(/from\s+['"]@react-native-community/);
    expect(source).not.toMatch(/require\(\s*['"]@react-native-community/);
    expect(source).toContain("from 'react-native'");
  });
});
