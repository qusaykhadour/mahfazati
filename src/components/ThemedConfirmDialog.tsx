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
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from './AppText';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppLayout, useTheme } from './ui';
import { useI18n } from '../lib/i18n';
import {
  currentConfirmRequest,
  resolveConfirmRequest,
  subscribeConfirmQueue,
  type ConfirmRequest,
} from '../lib/confirm-queue';
import { borderWidth, confirmDialog, radius, spacing, touch } from '../theme/design-tokens';
import { getTopModalLayer, subscribeModalLayers } from '../lib/modal-layers';
import { useDialogFocus } from './useDialogFocus';
import { usePrivacyCoverVisible } from './PrivacyOverlay';
import { AppIcon, resolveAppIconName } from './AppIcon';

export function ThemedConfirmDialogHost({ layerId = 'root' }: { layerId?: string }): React.JSX.Element | null {
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  /**
   * 🪟 v3.9.2 — هوية النافذة من لوحة `confirmDialog` المعتمدة وحدها:
   * `Royal Emerald Banking` في الداكن (`#0E1F1A` / `#132A23` + حدود ذهبية خفيفة
   * `rgba(212,175,55,0.25)` + نص عاجي)، و`Royal Ivory` في الفاتح (`#FAF8F3` /
   * `#FFFFFF` + حدود رمادية دافئة + نص داكن). لا لون مكتوباً في هذا المكوّن.
   */
  const scheme = theme.name === 'light' ? confirmDialog.light : confirmDialog.dark;
  const [request, setRequest] = React.useState<ConfirmRequest | null>(() =>
    currentConfirmRequest()
  );

  React.useEffect(() => {
    const sync = () => setRequest(currentConfirmRequest());
    sync();
    return subscribeConfirmQueue(sync);
  }, []);

  const topLayer = React.useSyncExternalStore(subscribeModalLayers, getTopModalLayer, getTopModalLayer);
  const covered = usePrivacyCoverVisible();
  const ownsRequest = !!request && topLayer === layerId;
  const active = ownsRequest && !covered;
  const focusRef = useDialogFocus(active, () => {
    const current = currentConfirmRequest();
    if (current?.dismissId != null) resolveConfirmRequest(current.dismissId);
  }, layerId === 'root', ownsRequest ? request?.id ?? false : false);
  if (!request || !active) return null;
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
        backgroundColor: scheme.scrim,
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
          ref={focusRef}
          accessibilityViewIsModal
          style={{
            width: '100%',
            maxWidth: 440,
            alignSelf: 'center',
            maxHeight: '100%',
            backgroundColor: scheme.surface,
            borderRadius: radius.modal,
            borderWidth: borderWidth.default,
            borderColor: request.danger ? scheme.borderDanger : scheme.border,
          }}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={{ flexGrow: 0 }}
            contentContainerStyle={{ padding: spacing[4], paddingBottom: 32, gap: spacing[3] }}
          >
          <View style={[rowStyle, { alignItems: 'center', gap: spacing[2] }]}>
            <AppIcon name={resolveAppIconName(request.icon ?? (request.danger ? 'triangle-alert' : 'info'))} color={request.danger ? scheme.danger : scheme.primary} />
            <Text
              style={[
                textStyle,
                {
                  flex: 1,
                  color: request.danger ? scheme.danger : scheme.text,
                  fontSize: 18,
                  fontWeight: '600',
                },
              ]}
            >
              {request.title ?? t('confirm.title')}
            </Text>
          </View>

          <Text accessibilityLiveRegion="polite" style={[textStyle, { color: scheme.text, fontSize: 14, lineHeight: 22 }]}>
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
                      borderWidth: borderWidth.default,
                      borderColor: danger ? scheme.borderDanger : scheme.border,
                      backgroundColor: danger
                        ? scheme.dangerSurface
                        : cancel
                          ? scheme.cancelSurface
                          : scheme.primary,
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      textStyle,
                      {
                        color: danger
                          ? scheme.danger
                          : cancel
                            ? scheme.text
                            : scheme.onPrimary,
                        fontSize: 14,
                        fontWeight: '600',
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
          </ScrollView>
        </View>
      </View>
  );
}

export default ThemedConfirmDialogHost;
