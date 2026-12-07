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
import { useTheme } from './ui';
import { useDir } from './rtl';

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
 * الجذر هنا يفرض `direction` من لغة التطبيق: نافذة Modal تُصيَّر في شجرة أصلية
 * منفصلة عن جذر `_layout.tsx`، فلا ترث اتجاهه تلقائياً.
 */

export interface KeyboardAwareModalProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function KeyboardAwareModal({
  visible,
  onClose,
  title,
  children,
  footer,
}: KeyboardAwareModalProps): React.JSX.Element | null {
  const theme = useTheme();
  const { row, align, direction } = useDir();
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
      <View style={{ flex: 1, direction, backgroundColor: 'rgba(0, 0, 0, 0.55)' }}>
        {/* خلفية معتمة: نقرة واحدة خارج البطاقة تُغلق */}
        <Pressable
          style={{ flex: 1 }}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="close"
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
              direction,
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
            {/* الترويسة: العنوان على جهة اللغة + زر إغلاق ✕ على الجهة المقابلة */}
            <View
              style={{
                flexDirection: row,
                alignItems: 'center',
                gap: 10,
                paddingHorizontal: 16,
                paddingVertical: 14,
                borderBottomWidth: 1,
                borderBottomColor: theme.border,
              }}
            >
              <Text
                numberOfLines={2}
                style={{ flex: 1, color: theme.text, fontSize: 16.5, fontWeight: '900', textAlign: align }}
              >
                {title ?? ''}
              </Text>
              <Pressable
                onPress={onClose}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="close"
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 999,
                  backgroundColor: theme.cardAlt,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: theme.text, fontSize: 14, fontWeight: '800' }}>✕</Text>
              </Pressable>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets
              showsVerticalScrollIndicator={false}
              style={{ flexShrink: 1 }}
              contentContainerStyle={{ padding: 16, gap: 12 }}
            >
              {children}
            </ScrollView>

            {footer ? (
              <View
                style={{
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
