import React from 'react';
import { View, type ScrollViewInstance, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { containerBottomPadding } from '../lib/keyboard-insets';
import { KeyboardScrollView } from './KeyboardScrollView';

export interface AppKeyboardContainerHandle {
  /** التمرير إلى آخر المحتوى — بعد ارتفاع مساحة اللوحة */
  scrollToEnd: (options?: { animated?: boolean }) => void;
  /** التمرير إلى إزاحة رأسية مطلقة (تُستعمل للاختبارات/الشاشات الخاصة) */
  scrollToY: (y: number, options?: { animated?: boolean }) => void;
}

export interface AppKeyboardContainerProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  /** مساحة إضافية أسفل المحتوى فوق ارتفاع اللوحة (افتراضي 32) */
  extraBottom?: number;
  /** حد أدنى للحشو السفلي حتى بلا لوحة (افتراضي: 0 + المنطقة الآمنة) */
  minBottomPadding?: number;
  /** هل يُضاف `insets.bottom` إلى الحشو؟ (افتراضي true) */
  respectBottomInset?: boolean;
  extraTopOffset?: number;
  bottomOverlay?: number;
  /** تعطيل التمرير (محتوى قصير يملأ الشاشة) */
  scrollEnabled?: boolean;
  /** خصائص إضافية تُمرَّر إلى `ScrollView` (onScroll، refreshControl...) */
  scrollViewProps?: Omit<ScrollViewProps, 'contentContainerStyle' | 'children'>;
}
export const AppKeyboardContainer = React.forwardRef<AppKeyboardContainerHandle, AppKeyboardContainerProps>(
  function AppKeyboardContainer({
    children, style, contentContainerStyle, extraBottom = 32, minBottomPadding = 0,
    respectBottomInset = true, scrollEnabled = true, scrollViewProps, extraTopOffset, bottomOverlay,
  }, ref) {
    const insets = useSafeAreaInsets();
    const scroll = React.useRef<ScrollViewInstance>(null);
    React.useImperativeHandle(ref, () => ({
      scrollToEnd: options => scroll.current?.scrollToEnd({ animated: options?.animated ?? true }),
      scrollToY: (y, options) => scroll.current?.scrollTo({ y: Math.max(0, y), animated: options?.animated ?? true }),
    }), []);
    const paddingBottom = containerBottomPadding({
      extraBottom, insetBottom: respectBottomInset ? insets.bottom : 0, minBottomPadding,
    });
    return (
      <View style={[{ flex: 1, minHeight: 0 }, style]}>
        <KeyboardScrollView
          showsVerticalScrollIndicator={false} {...scrollViewProps}
          ref={scroll} scrollEnabled={scrollEnabled} extraTopOffset={extraTopOffset} bottomOverlay={bottomOverlay}
          contentContainerStyle={[contentContainerStyle, { paddingBottom }]}
        >
          {children}
        </KeyboardScrollView>
      </View>
    );
  }
);
export default AppKeyboardContainer;
