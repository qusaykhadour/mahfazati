// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * ⌨️ `AppKeyboardContainer` — الغلاف الموحّد **لكل** شاشة/نموذج إدخال (v3.9.1).
 *
 * لماذا مكوّن واحد:
 *  - كان كل نموذج يخترع حلّه (ScrollView عارٍ، `extraBottom` رقمياً، بلا احترام
 *    للمنطقة الآمنة، وبلا تمرير للحقل المركَّز). النتيجة: حقول تختفي تحت لوحة
 *    المفاتيح، وأزرار حفظ لا تُضغط، وسلوك مختلف بين iOS وأندرويد والويب.
 *
 * العقد:
 *  - `KeyboardAvoidingView`: على iOS بـ`padding` (يرفع المحتوى فعلياً)، وعلى أندرويد
 *    بلا `behavior` لأن `softwareKeyboardLayoutMode: 'resize'` في `app.json` يقصّ
 *    النافذة أصلاً — إضافة `height` كانت ستقصّ مرتين وتترك مساحة فارغة.
 *  - `ScrollView` بـ`keyboardShouldPersistTaps="handled"` (النقرة الأولى على زر تعمل
 *    أثناء فتح اللوحة) و`keyboardDismissMode` مناسب لكل منصة.
 *  - `useSafeAreaInsets`: الحشو السفلي لا يقلّ عن `insets.bottom + extraBottom`،
 *    ويزيد بمقدار ارتفاع اللوحة ما دامت مفتوحة، فيبقى آخر حقل (وزر الحفظ) فوقها.
 *  - **تمرير تلقائي للحقل النشط**: عند ظهور اللوحة يُقاس موضع الحقل المركَّز
 *    (`TextInput.State.currentlyFocusedInput`) بالنسبة إلى نافذة التمرير، ويُمرَّر
 *    المقدار الناقص فقط. أي تعذّر (ويب/اختبار/نسخة RN بلا الواجهة) يسقط إلى
 *    `scrollToEnd` — فلا تتوقف أي شاشة بسبب ميزة تحسينية.
 *  - اتجاه المحتوى: لا `direction` هنا. الحاوية شرحية تخطيط فقط، والاتجاه يأتي من
 *    `useAppLayout()` عند المستدعي (لا انعكاس مزدوج).
 */
import React from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TextInput,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { containerBottomPadding, revealScrollOffset } from '../lib/keyboard-insets';
import { onFieldFocus } from '../lib/keyboard-focus';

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
  /** إزاحة `KeyboardAvoidingView` الرأسية — للشاشات ذات الترويسة الثابتة */
  keyboardVerticalOffset?: number;
  /** تعطيل التمرير (محتوى قصير يملأ الشاشة) */
  scrollEnabled?: boolean;
  /** خصائص إضافية تُمرَّر إلى `ScrollView` (onScroll، refreshControl...) */
  scrollViewProps?: Omit<ScrollViewProps, 'contentContainerStyle' | 'children'>;
}

/** تأخير قصير بعد ظهور اللوحة كي يكتمل تخطيط الحشو قبل حساب موضع الحقل */
const REVEAL_DELAY_MS = 140;
/** هامش صغير فوق الحقل المركَّز كي لا يلتصق بحافة اللوحة */
const REVEAL_MARGIN = 18;

/** واجهة داخلية غير موثّقة في أنواع RN — تُستعمل بحمايات كاملة */
interface Measurable {
  measureInWindow?: (
    callback: (x: number, y: number, width: number, height: number) => void
  ) => void;
}

interface FocusedInputState {
  currentlyFocusedInput?: () => unknown;
}

function readableFocusedInput(): Measurable | null {
  try {
    const state = (TextInput as unknown as { State?: FocusedInputState }).State;
    const focused = state?.currentlyFocusedInput?.();
    if (focused && typeof (focused as Measurable).measureInWindow === 'function') {
      return focused as Measurable;
    }
  } catch {
    // نسخة RN/منصة بلا الواجهة: لا شيء — المسار الاحتياطي يتولّى
  }
  return null;
}

export const AppKeyboardContainer = React.forwardRef<
  AppKeyboardContainerHandle,
  AppKeyboardContainerProps
>(function AppKeyboardContainer(
  {
    children,
    style,
    contentContainerStyle,
    extraBottom = 32,
    minBottomPadding = 0,
    respectBottomInset = true,
    keyboardVerticalOffset,
    scrollEnabled = true,
    scrollViewProps,
  }: AppKeyboardContainerProps,
  ref: React.Ref<AppKeyboardContainerHandle>
): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const [keyboardHeight, setKeyboardHeight] = React.useState(0);
  const scrollRef = React.useRef<ScrollViewInstance>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const offsetRef = React.useRef(0);

  const scrollToEnd = React.useCallback((options?: { animated?: boolean }) => {
    scrollRef.current?.scrollToEnd({ animated: options?.animated ?? true });
  }, []);

  const scrollToY = React.useCallback((y: number, options?: { animated?: boolean }) => {
    scrollRef.current?.scrollTo({ y: Math.max(0, y), animated: options?.animated ?? true });
  }, []);

  React.useImperativeHandle(ref, () => ({ scrollToEnd, scrollToY }), [scrollToEnd, scrollToY]);

  /**
   * يُمرّر المقدار الناقص فقط كي يظهر الحقل المركَّز كاملاً فوق اللوحة.
   * كل قياس محمي: أي استثناء ينتهي بـ`scrollToEnd` (تجربة مقبولة) لا بشاشة معطّلة.
   */
  const revealFocusedInput = React.useCallback(() => {
    const fallback = () => scrollToEnd({ animated: true });
    try {
      const focused = readableFocusedInput();
      const scroller = scrollRef.current as unknown as Measurable | null;
      if (!focused?.measureInWindow || !scroller?.measureInWindow) {
        fallback();
        return;
      }
      scroller.measureInWindow((_sx, scrollerY, _sw, scrollerHeight) => {
        focused.measureInWindow?.((_fx, fieldY, _fw, fieldHeight) => {
          // الحساب في lib/keyboard-insets.ts (نقي ومُختبَر) — لا رياضيات هنا
          const target = revealScrollOffset(
            fieldY,
            fieldHeight,
            scrollerY,
            scrollerHeight,
            offsetRef.current,
            REVEAL_MARGIN
          );
          if (target > offsetRef.current) scrollToY(target, { animated: true });
        });
      });
    } catch {
      fallback();
    }
  }, [scrollToEnd, scrollToY]);

  React.useEffect(() => {
    let showSub: { remove: () => void } | undefined;
    let hideSub: { remove: () => void } | undefined;
    let willShowSub: { remove: () => void } | undefined;
    let willHideSub: { remove: () => void } | undefined;
    try {
      const onShow = (event: { endCoordinates?: { height?: number } }) => {
        const height = event?.endCoordinates?.height ?? 0;
        setKeyboardHeight(height);
        if (timer.current) clearTimeout(timer.current);
        // تأخير قصير: نترك Layout يكتمل بعد إضافة الحشوة ثم نكشف الحقل المركَّز
        timer.current = setTimeout(() => {
          timer.current = null;
          revealFocusedInput();
        }, REVEAL_DELAY_MS);
      };
      const onHide = () => {
        setKeyboardHeight(0);
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
      };
      // v3.9.2: نستمع للحدثين معاً — `willShow`/`willHide` على iOS و`didShow`/`didHide`
      // على أندرويد. الاستماع للاثنين آمن: آخر حدث هو الحكم، والحشو لا يتراكم.
      showSub = Keyboard.addListener('keyboardDidShow', onShow);
      hideSub = Keyboard.addListener('keyboardDidHide', onHide);
      willShowSub = Keyboard.addListener('keyboardWillShow', onShow);
      willHideSub = Keyboard.addListener('keyboardWillHide', onHide);
    } catch {
      // بيئة بلا لوحة مفاتيح (ويب/اختبار): يبقى الحشو الأساسي فقط
    }
    return () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      try {
        showSub?.remove();
        hideSub?.remove();
        willShowSub?.remove();
        willHideSub?.remove();
      } catch {
        // مستمع غير قابل للإزالة — لا شيء نفعله
      }
    };
  }, [revealFocusedInput]);

  /**
   * 📍 v3.9.2 — تمرير عند **تركيز** حقل جديد ولو كانت اللوحة مفتوحة أصلاً:
   * `keyboardDidShow` لا يُطلق في هذه الحالة، فبدونه يبقى الحقل (وزر الحفظ تحته)
   * مخفياً وراء اللوحة. `Field` هي من تُعلم هذا الناقل.
   */
  React.useEffect(() => {
    const unsubscribe = onFieldFocus(() => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        revealFocusedInput();
      }, REVEAL_DELAY_MS);
    });
    return () => {
      unsubscribe();
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
  }, [revealFocusedInput]);

  const bottomPadding = containerBottomPadding({
    keyboardHeight,
    extraBottom,
    insetBottom: respectBottomInset ? insets.bottom : 0,
    minBottomPadding,
  });

  return (
    <KeyboardAvoidingView
      style={[{ flex: 1 }, style]}
      // أندرويد: لا behavior (app.json يضبط resize) — iOS: padding يرفع المحتوى
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={keyboardVerticalOffset ?? (Platform.OS === 'ios' ? insets.top : 0)}
    >
      <ScrollView
        {...scrollViewProps}
        ref={scrollRef}
        scrollEnabled={scrollEnabled}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={(event) => {
          offsetRef.current = event?.nativeEvent?.contentOffset?.y ?? 0;
          scrollViewProps?.onScroll?.(event);
        }}
        contentContainerStyle={[contentContainerStyle, { paddingBottom: bottomPadding }]}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
});

export default AppKeyboardContainer;
