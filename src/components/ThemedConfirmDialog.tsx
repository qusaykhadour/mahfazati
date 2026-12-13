// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * 🪟 `ThemedConfirmDialog` — مضيف النوافذ المنبثقة الموحّدة بهوية التطبيق (v3.9.1).
 *
 * المشكلة: `Alert.alert` يرسم نافذة **النظام** (سوداء على أندرويد، بلا هوية) فوق
 * تصميم Royal Emerald / Royal Ivory، فلا تناسق في أي تأكيد حذف أو استرداد.
 *
 * الحل: طابور منطقي نقي في `src/lib/confirm-queue.ts` (يُستدعى من أي مكان بوعد)،
 * وهذا المكوّن يعرض **أول طلب** في الطابور بهوية التطبيق، ويُركَّب مرة واحدة في
 * جذر `_layout.tsx` فوق كل الشاشات.
 *
 * الاستخدام من أي شاشة/وحدة:
 * ```ts
 * const ok = await requestConfirm({ title, message, danger: true });
 * if (ok) removeSpace(id);
 * await requestNotice(t('pdf.failed'));
 * ```
 *
 * الخصائص: داكن/فاتح من `useTheme()`، عربي/إنجليزي من `useI18n()`، أيقونة سياقية،
 * زر تأكيد عادي أو تحذيري (`danger`)، أهداف لمس ≥ 48dp، وRTL عبر `rowStyle` من
 * `useAppLayout()` وحده. النافذة تستخدم `Modal` من RN — لا تبعية جديدة.
 */
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppLayout, useTheme } from './ui';
import { useI18n } from '../lib/i18n';
import {
  currentConfirmRequest,
  resolveConfirmRequest,
  subscribeConfirmQueue,
  type ConfirmRequest,
} from '../lib/confirm-queue';
import { borderWidth, radius, spacing, touch } from '../theme/design-tokens';

export function ThemedConfirmDialogHost(): React.JSX.Element | null {
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [request, setRequest] = React.useState<ConfirmRequest | null>(() =>
    currentConfirmRequest()
  );

  React.useEffect(() => {
    const sync = () => setRequest(currentConfirmRequest());
    sync();
    return subscribeConfirmQueue(sync);
  }, []);

  if (!request) return null;
  const requestId = request.id;
  const dismissible = request.dismissId !== null && request.dismissId !== undefined;
  const close = () => resolveConfirmRequest(dismissible ? request.dismissId ?? null : null);

  return (
    /*
     * طبقة مطلقة داخل شجرة الجذر — لا `Modal` أصلي: الـ`Modal` نافذة منفصلة فوق كل
     * شيء (حتى ستارة الخصوصية ٩٠٠٠)، فيبقى نص التأكيد مرئياً في لقطة شريط المهام.
     * بهذه الطريقة تكون النافذة تحت الستارة وفوق بقية الشاشات (8500).
     */
    <View
      key={`confirm-${requestId}`}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0,0,0,0.55)',
        justifyContent: 'center',
        padding: spacing[4],
        paddingTop: insets.top + spacing[4],
        paddingBottom: insets.bottom + spacing[4],
        zIndex: 8500,
        elevation: 8500,
      }}
    >
        {/* الخلفية تُغلق فقط عند السماح بالإغلاق الخارجي (تأكيد حذف لا يُغلق سهواً) */}
        <Pressable
          onPress={dismissible ? close : undefined}
          disabled={!dismissible}
          accessibilityRole="button"
          accessibilityLabel={t('confirm.close')}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
        />
        <View
          style={{
            backgroundColor: theme.card,
            borderRadius: radius.modal,
            borderWidth: borderWidth.selected,
            // تحذير أحمر، وعادي ذهبي — الإطار وحده يفرّق بين الحالتين
            borderColor: request.danger ? theme.expense : theme.gold,
            padding: spacing[4],
            gap: spacing[3],
          }}
        >
          <View style={[rowStyle, { alignItems: 'center', gap: spacing[2] }]}>
            <Text style={{ fontSize: 22 }}>{request.icon ?? '⚠️'}</Text>
            <Text
              style={[
                textStyle,
                {
                  flex: 1,
                  color: request.danger ? theme.expense : theme.text,
                  fontSize: 16,
                  fontWeight: '900',
                },
              ]}
            >
              {request.title ?? t('confirm.title')}
            </Text>
          </View>

          <Text style={[textStyle, { color: theme.text, fontSize: 13.5, lineHeight: 21 }]}>
            {request.message}
          </Text>

          <View style={{ gap: spacing[2] }}>
            {request.buttons.map((button) => {
              const danger = button.tone === 'danger';
              const cancel = button.tone === 'cancel';
              return (
                <Pressable
                  key={button.id}
                  onPress={() => resolveConfirmRequest(button.id)}
                  accessibilityRole="button"
                  accessibilityLabel={button.label}
                  style={({ pressed }) => [
                    rowStyle,
                    {
                      minHeight: touch.comfortable,
                      alignItems: 'center',
                      justifyContent: 'center',
                      paddingHorizontal: spacing[4],
                      borderRadius: radius.button,
                      borderWidth: borderWidth.selected,
                      borderColor: danger
                        ? theme.expense
                        : cancel
                          ? theme.cardBorder ?? theme.border
                          : theme.gold,
                      backgroundColor: danger
                        ? theme.expenseSoft
                        : cancel
                          ? theme.cardAlt
                          : theme.primary,
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      textStyle,
                      {
                        color: danger
                          ? theme.expense
                          : cancel
                            ? theme.text
                            : theme.onPrimary,
                        fontSize: 14,
                        fontWeight: '900',
                        textAlign: 'center',
                      },
                    ]}
                  >
                    {button.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
  );
}

export default ThemedConfirmDialogHost;
