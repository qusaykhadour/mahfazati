import React from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { TxForm } from '../components/TxForm';
import { useAppLayout } from '../components/ui';
import { CURRENCY_ORDER, parseAmount } from '../lib/money';
import type { Currency, Tx, TxKind } from '../lib/types';

/**
 * شاشة إضافة حركة — تقبل تعبئة مسبقة اختيارية من «حاسبة التحويل» في الرئيسية:
 * `amount` (بوحدات العملة الأساسية كما كتبها المستخدم) و`currency` و`note`.
 * التحويل إلى أصغر وحدة يحدث هنا حتى يبقى الرابط مقروءاً وقابلاً للمشاركة.
 *
 * الاتجاه: الشاشة لا ترسم حقولاً بنفسها (النموذج كله في `TxForm` الذي يستهلك
 * `rowStyle`/`textStyle` من `useAppLayout()`)، لكنها تفرض `direction` صريحاً على
 * غلافها كي لا يعتمد أي صفّ أو نصّ داخل النموذج على وراثة اتجاه من الجذر.
 *
 * أزرار الإجراءات الصغيرة (لصق/مسح/قالب، وأزرار المرفق والتقسيم) أقراص واضحة
 * بإطار وخلفية من `Btn small`/`Chip` في `ui.tsx` — لا نصّ عائم بلا حدود في
 * الوضع الفاتح.
 */
export default function TxNewScreen() {
  const layout = useAppLayout();
  const params = useLocalSearchParams<{
    kind?: string;
    amount?: string;
    currency?: string;
    note?: string;
  }>();
  const kind: TxKind =
    params.kind === 'income' || params.kind === 'transfer' ? params.kind : 'expense';
  const currency: Currency | undefined = CURRENCY_ORDER.includes(params.currency as Currency)
    ? (params.currency as Currency)
    : undefined;
  const amountMinor =
    currency && params.amount ? parseAmount(String(params.amount), currency) : undefined;
  const note = params.note ? String(params.note).slice(0, 300) : undefined;

  const prefill: Partial<Tx> =
    currency || note || (amountMinor != null && amountMinor > 0)
      ? {
          kind,
          ...(currency ? { currency } : {}),
          ...(amountMinor != null && amountMinor > 0 ? { amount: amountMinor } : {}),
          ...(note ? { note } : {}),
        }
      : { kind };

  return (
    <View style={{ flex: 1, direction: layout.dir }}>
      <TxForm defaultKind={kind} prefill={prefill} />
    </View>
  );
}
