import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useAppLayout, useTheme } from './ui';
import { useI18n } from '../lib/i18n';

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
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

/** زر الإغلاق: هدف لمس >= 48dp عبر hitSlop مع الحفاظ على الحجم البصري الصغير */
export function ModalCloseButton({ onClose }: { onClose: () => void }): React.JSX.Element {
  const theme = useTheme();
  const { t } = useI18n();
  const layout = useAppLayout();
  return (
    <Pressable
      onPress={onClose}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityLabel={t('common.close')}
      style={{
        width: 34,
        height: 34,
        borderRadius: 999,
        backgroundColor: theme.cardAlt,
        borderWidth: 1,
        borderColor: theme.border,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        style={{
          color: theme.text,
          fontSize: 14,
          fontWeight: '800',
          textAlign: 'center',
          writingDirection: layout.writingDirection,
        }}
      >
        ✕
      </Text>
    </Pressable>
  );
}

export function KeyboardAwareModal({
  visible,
  onClose,
  title,
  children,
  footer,
}: KeyboardAwareModalProps): React.JSX.Element | null {
  const theme = useTheme();
  const layout = useAppLayout();
  const { t } = useI18n();
  const { height } = useWindowDimensions();

  if (!visible) return null;

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={{ flex: 1, direction: layout.dir, backgroundColor: 'rgba(0, 0, 0, 0.55)' }}>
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
            justifyContent: 'center',
            paddingHorizontal: 16,
            paddingVertical: 24,
          }}
        >
          <View
            style={{
              direction: layout.dir,
              width: '100%',
              maxWidth: 540,
              alignSelf: 'center',
              maxHeight: height * 0.9,
              backgroundColor: theme.card,
              borderRadius: 22,
              borderWidth: 1,
              borderColor: theme.border,
              overflow: 'hidden',
              shadowColor: theme.shadow,
              shadowOffset: { width: 0, height: 10 },
              shadowOpacity: 1,
              shadowRadius: 24,
              elevation: 8,
            }}
          >
            {/* الترويسة: العنوان على جهة البداية + زر إغلاق ✕ على الجهة المقابلة */}
            <View
              style={{
                ...layout.rowStyle,
                alignItems: 'center',
                gap: 10,
                paddingHorizontal: 16,
                paddingVertical: 14,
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
                  fontSize: 16.5,
                  fontWeight: '900',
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
              contentContainerStyle={{ direction: layout.dir, padding: 16, paddingBottom: 32, gap: 12 }}
            >
              {children}
            </ScrollView>

            {footer ? (
              <View
                style={{
                  ...layout.rowStyle,
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  paddingHorizontal: 16,
                  paddingVertical: 12,
                  gap: 8,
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
