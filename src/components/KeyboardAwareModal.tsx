import { inkScrim, tilePalette } from '../theme/design-tokens';
import { AppIcon } from './AppIcon';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
} from 'react-native';
import { useAppLayout, useTheme } from './ui';
import { useI18n } from '../lib/i18n';
import { Text } from './AppText';
import { Modal } from './AppModal';

/**
 * نافذة منبثقة آمنة مع لوحة المفاتيح.
 *
 * لماذا مكوّن مستقل: النوافذ القديمة كانت `View` عادياً فوق الشاشة، فتختفي حقول
 * الإدخال والأزرار خلف لوحة المفاتيح. هنا:
 * - `KeyboardAvoidingView` يرفع البطاقة (padding على iOS، height على أندرويد).
 * - `ScrollView` بخصائص `keyboardShouldPersistTaps="handled"` (النقرة الأولى على
 *   زر لا تُستهلك لإغلاق اللوحة) و`automaticallyAdjustKeyboardInsets` (iOS).
 * - التذييل مثبّت تحت منطقة التمرير فلا يُدفع خارج الشاشة.
 *
 * الاتجاه: كل شيء من `useAppLayout()` وحدها (لغة التطبيق لا لغة الجهاز):
 * - الجذر هنا يفرض `dir` صريحاً: نافذة Modal تُصيَّر في شجرة أصلية منفصلة عن
 *   جذر `_layout.tsx`، فلا ترث اتجاهه تلقائياً.
 * - الترويسة تستخدم `rowStyle` (صف فيزيائي من `direction: 'ltr'`) فيقع العنوان
 *   على جهة البداية وزر الإغلاق ✕ على الجهة المقابلة: يمين/يسار في العربية
 *   ويسار/يمين في الإنجليزية، بلا اعتماد على انعكاس Yoga.
 * - `textStyle` على كل نص (محاذاة + اتجاه كتابة صريحان).
 *
 * الوضع الفاتح: خلفية `theme.card` وإطار `theme.border` مرئي، وزر الإغلاق له
 * خلفية `theme.cardAlt` وإطار — لا زر بلا خلفية على سطح أبيض.
 */

export interface KeyboardAwareModalProps {
  visible: boolean;
  presentation?: 'dialog' | 'sheet' | 'full' | 'form';
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

/** زر الإغلاق: هدف لمس >= 48dp عبر hitSlop مع الحفاظ على الحجم البصري الصغير */
export function ModalCloseButton({ onClose }: { onClose: () => void }): React.JSX.Element {
  const theme = useTheme();
  const { t } = useI18n();
  return (
    <Pressable
      onPress={onClose}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityLabel={t('common.close')}
      style={{
        width: 48, height: 48, alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <AppIcon name="close" color={theme.text} size={20} />
    </Pressable>
  );
}

export function KeyboardAwareModal({
  visible,
  presentation = 'form',
  onClose,
  title,
  children,
  footer,
}: KeyboardAwareModalProps): React.JSX.Element | null {
  const theme = useTheme();
  const layout = useAppLayout();
  const { t } = useI18n();
  const { height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const sheet = width < 600 && presentation === 'sheet';
  const full = width < 600 && presentation === 'full';

  if (!visible) return null;

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={{ flex: 1, direction: layout.dir, backgroundColor: inkScrim }}>
        {/* خلفية معتمة: نقرة واحدة خارج البطاقة تُغلق — التسمية من i18n لا نصّ صلب */}
        <Pressable
          style={{ flex: 1 }}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
        />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            justifyContent: sheet ? 'flex-end' : 'center',
            paddingHorizontal: sheet || full ? 0 : 18,
            paddingVertical: sheet || full ? 0 : 16,
          }}
        >
          <View
            style={{
              direction: layout.dir,
              width: '100%',
              maxWidth: presentation === 'dialog' ? 440 : presentation === 'full' ? 600 : 540,
              alignSelf: 'center',
              maxHeight: full ? '100%' : height * (sheet ? 0.9 : 0.94),
              height: full ? '100%' : undefined,
              paddingTop: full ? insets.top : 0,
              paddingBottom: sheet || full ? insets.bottom : 0,
              backgroundColor: theme.card,
              borderRadius: sheet || full ? 0 : 20,
              borderTopLeftRadius: full ? 0 : sheet ? 24 : 20,
              borderTopRightRadius: full ? 0 : sheet ? 24 : 20,
              borderWidth: 1,
              borderColor: theme.border,
              overflow: 'hidden',
              shadowColor: theme.shadow,
              shadowOffset: { width: 0, height: 10 },
              shadowOpacity: 0.18,
              shadowRadius: 24,
              elevation: 8,
            }}
          >
            {sheet && <View style={{ width: 38, height: 4, marginTop: 10, borderRadius: 2, alignSelf: 'center', backgroundColor: tilePalette[theme.name].control }} />}
            {/* الترويسة: العنوان على جهة البداية + زر إغلاق ✕ على الجهة المقابلة */}
            <View
              style={{
                ...layout.rowStyle,
                alignItems: 'center',
                gap: 6, minHeight: 64,
                paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8,
                borderBottomWidth: 1,
                borderBottomColor: theme.border,
                backgroundColor: theme.card,
              }}
            >
              <Text
                numberOfLines={2}
                style={{
                  flex: 1,
                  color: theme.text,
                  fontSize: 22,
                  fontWeight: '600',
                  ...layout.textStyle,
                }}
              >
                {title ?? ''}
              </Text>
              <ModalCloseButton onClose={onClose} />
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets
              showsVerticalScrollIndicator={false}
              style={{ flexShrink: 1 }}
              // اتجاه المحتوى المُمرَّر صريح أيضاً: `ScrollView` يُصيَّر داخل شجرة
              // Modal منفصلة، فلا يفترض وراثة اتجاه من الجذر خارجها.
              contentContainerStyle={{ direction: layout.dir, paddingHorizontal: 20, paddingVertical: 19, gap: 14 }}
            >
              {children}
            </ScrollView>

            {footer ? (
              <View
                style={{
                  ...layout.rowStyle,
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  paddingHorizontal: 18,
                  paddingTop: 13, paddingBottom: 17,
                  gap: 10,
                  borderTopWidth: 1,
                  borderTopColor: theme.border,
                  backgroundColor: theme.card,
                }}
              >
                {footer}
              </View>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}
