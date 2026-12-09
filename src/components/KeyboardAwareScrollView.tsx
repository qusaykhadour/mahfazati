import React from 'react';
import {
  Keyboard,
  ScrollView,
  StyleProp,
  ViewStyle,
} from 'react-native';
import type { ScrollViewInstance } from 'react-native';

/**
 * حاوية تمرير آمنة مع لوحة المفاتيح.
 *
 * المشكلة: حقل الإدخال الذي يحصل على التركيز قرب أسفل الشاشة يُغطّى بلوحة
 * المفاتيح، فلا يرى المستخدم ما يكتبه. الحل هنا:
 * - الاستماع إلى `keyboardDidShow` / `keyboardDidHide` وحفظ ارتفاع اللوحة في حالة.
 * - إضافة هذا الارتفاع إلى `paddingBottom` لملفّ التمرير، فيصبح هناك فراغ حقيقي
 *   تحت آخر حقل يمكن التمرير إليه (يعمل على أندرويد والويب، وليس iOS فقط).
 * - `automaticallyAdjustKeyboardInsets` يبقى مفعّلاً لإصلاح iOS الأصلي (بلا تكرار:
 *   هناك الـ inset يخصّ منطقة اللوحة لا مساحة التمرير الداخلية).
 * - `scrollToEnd` تلقائياً بعد ~120ms من ظهور اللوحة حتى يصعد الحقل المركَّز
 *   فوقها، مرجع `ref` مكشوف للشاشة إن أرادت التمرير يدوياً.
 * - التنظيف الكامل عند التفكيك يمنع تسريب المستمعين والمؤقّت.
 *
 * الاتجاه: هذا المكوّن **حاوية تمرير فقط** — لا يرسم صفّاً ولا نصّاً ولا زرّاً،
 * فلا يفرض `direction` بنفسه ولا يقلب شيئاً. الصفوف والنصوص داخله تأتي من
 * `rowStyle`/`textStyle` في `useAppLayout()` عند مُستدعيها، واتجاه الحاوية
 * يُورَّث من الجذر كما هو (لا انعكاس مزدوج هنا).
 *
 * الاستخدام:
 * ```tsx
 * const ref = React.useRef<KeyboardAwareScrollViewHandle>(null);
 * <KeyboardAwareScrollView ref={ref} extraBottom={24}>{fields}</KeyboardAwareScrollView>
 * ```
 */

export interface KeyboardAwareScrollViewHandle {
  /** التمرير إلى آخر المحتوى — بعد ارتفاع مساحة اللوحة */
  scrollToEnd: (options?: { animated?: boolean }) => void;
}

export interface KeyboardAwareScrollViewProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  /** مساحة إضافية أسفل المحتوى فوق ارتفاع اللوحة (افتراضي 32) */
  extraBottom?: number;
}

const SCROLL_DELAY_MS = 120;

export const KeyboardAwareScrollView = React.forwardRef<
  KeyboardAwareScrollViewHandle,
  KeyboardAwareScrollViewProps
>(function KeyboardAwareScrollView(
  { children, style, contentContainerStyle, extraBottom }: KeyboardAwareScrollViewProps,
  ref: React.Ref<KeyboardAwareScrollViewHandle>,
): React.JSX.Element {
  const [keyboardHeight, setKeyboardHeight] = React.useState(0);
  const scrollRef = React.useRef<ScrollViewInstance>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const scrollToEnd = React.useCallback((options?: { animated?: boolean }) => {
    scrollRef.current?.scrollToEnd({ animated: options?.animated ?? true });
  }, []);

  React.useImperativeHandle(ref, () => ({ scrollToEnd }), [scrollToEnd]);

  React.useEffect(() => {
    // مراجع المستمعين تُحفظ للتنظيف — قد لا تتوفّر أحداث اللوحة على الويب/الاختبارات
    let showSub: { remove: () => void } | undefined;
    let hideSub: { remove: () => void } | undefined;
    try {
      showSub = Keyboard.addListener('keyboardDidShow', (event) => {
        const height = event?.endCoordinates?.height ?? 0;
        setKeyboardHeight(height);
        if (timer.current) clearTimeout(timer.current);
        // تأخير قصير: نترك Layout يكتمل بعد إضافة الحشوة ثم نصعد للحقل المركَّز
        timer.current = setTimeout(() => {
          timer.current = null;
          scrollToEnd({ animated: true });
        }, SCROLL_DELAY_MS);
      });
      hideSub = Keyboard.addListener('keyboardDidHide', () => {
        setKeyboardHeight(0);
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
      });
    } catch {
      // بيئة بلا لوحة مفاتيح (ويب/اختبار): نبقى على الحشوة الافتراضية فقط
    }
    return () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      try {
        showSub?.remove();
        hideSub?.remove();
      } catch {
        // مستمع غير قابل للإزالة — لا شيء نفعله
      }
    };
  }, [scrollToEnd]);

  return (
    <ScrollView
      ref={scrollRef}
      style={style}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[
        contentContainerStyle,
        { paddingBottom: keyboardHeight + (extraBottom ?? 32) },
      ]}
    >
      {children}
    </ScrollView>
  );
});
