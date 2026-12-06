/**
 * اتجاه الصفوف المرئي — منطق نقي بلا اعتماد على React Native.
 *
 * Yoga (محرك التخطيط في React Native) يعكس `row` تلقائياً عندما يكون اتجاه النظام
 * أصلياً RTL. أي أن نتيجة `row` تعتمد على لغة *هاتف* المستخدم لا على لغة التطبيق.
 * لذلك نعوّض هنا كي تبقى النتيجة مطابقة دائماً للغة المختارة داخل التطبيق،
 * مهما كانت لغة النظام ومهما كانت حالة forceRTL.
 *
 * | لغة التطبيق | اتجاه النظام | القيمة | النتيجة المرئية |
 * |---|---|---|---|
 * | عربية (RTL) | RTL | row | يمين ← يسار ✓ |
 * | عربية (RTL) | LTR | row-reverse | يمين ← يسار ✓ |
 * | إنجليزية (LTR) | LTR | row | يسار ← يمين ✓ |
 * | إنجليزية (LTR) | RTL | row-reverse | يسار ← يمين ✓ |
 */
export type FlexRow = 'row' | 'row-reverse';

export function resolveRow(isRTL: boolean, nativeRTL: boolean): FlexRow {
  return isRTL === nativeRTL ? 'row' : 'row-reverse';
}

/** المحاذاة النصية تتبع لغة التطبيق مباشرة — لا تُعكس من النظام */
export function resolveAlign(isRTL: boolean): 'right' | 'left' {
  return isRTL ? 'right' : 'left';
}
