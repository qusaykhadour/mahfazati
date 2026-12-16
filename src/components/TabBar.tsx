import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { useAppLayout } from './ui';
import { useResponsiveLayout } from './ResponsiveNavigation';
import { touch } from '../theme/design-tokens';
import { TAB_ITEMS } from '../lib/tabs';

// التبويبات معرّفة في وحدة نقية قابلة للاختبار: src/lib/tabs.ts

/**
 * الشريط السفلي — **الهاتف فقط**.
 *
 * على اللوحي (`>= 600dp`) يُرجع `null` عمداً: التنقّل هناك يتولاه
 * `NavigationRail` داخل `ResponsiveNavigation`، فلا يظهر الشريط والـ Rail معاً
 * أبداً. الشاشات التي تريد الـ Rail تلُفّ محتواها بـ`ResponsiveNavigation`.
 *
 * كل تبويب يعلن نفسه لـ TalkBack: دور `tab` + الاسم العربي/الإنجليزي من
 * i18n نفسه + حالة الاختيار، وهدف لمس لا يقلّ عن 48dp.
 *
 * الاتجاه: `rowStyle` من `useAppLayout()` — صف فيزيائي `direction: 'ltr'` مع
 * `row-reverse` في العربية، فيبدأ التبويب الأول («الرئيسية») من **أقصى اليمين**
 * وينتهي الأخير على اليسار، ويُعكس ذلك في الإنجليزية. لا اعتماد على Yoga.
 *
 * الألوان (v3.9.3 — من الثيم وحده، بلا رقم سداسي في هذا الملف):
 *  - الفاتح: خلفية `#ffffff`، كبسولة نشطة `#ccfbf1` بأيقونة `#0f766e` وتسمية
 *    `#115e59` بوزن 800، والتبويبات غير النشطة `#5f6f6d`.
 *  - الداكن: خلفية `#111827`، كبسولة نشطة `#172554` بأيقونة وتسمية `#60a5fa`
 *    بوزن 800، والتبويبات غير النشطة `#94a3b8`.
 */
export function TabBar() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const theme = useStore().theme;
  const { t, locale } = useI18n();
  const layout = useAppLayout();
  const { isRail } = useResponsiveLayout();

  /**
   * 🔷 v4.0.0 / Phase 4A-2: خمس تسميات في 390dp. أطولها «Transactions» في
   * الإنجليزية — فتُرسم أصغر بدرجة مع سقف عرض `100%` كي تُقتطع بنقاط (ellipsis)
   * بدل أن تخرج عن حدود التبويب وتُقصّ.
   */
  const labelFontSize = locale === 'en' ? 9.5 : 10.5;

  // اللوحي: الـ Rail هو التنقّل — لا شريط سفلي
  if (isRail) return null;

  /**
   * 🎨 v3.9.3 — كبسولة التبويب النشِط وألوانها من الثيم وحده:
   * سطح `activeSurface` + أيقونة `onActiveSurface` + تسمية `onActiveSurfaceLabel`.
   */
  const activeSurface = theme.activeSurface ?? theme.addSurface ?? theme.primary;
  const onActiveSurface = theme.onActiveSurface ?? theme.onPrimary;
  const onActiveLabel = theme.onActiveSurfaceLabel ?? onActiveSurface;

  return (
    <View
      accessibilityRole="tablist"
      style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        paddingBottom: Math.max(insets.bottom, 10),
        paddingTop: 9,
        paddingHorizontal: 6,
        backgroundColor: theme.card,
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        borderTopWidth: 1,
        borderColor: theme.border,
        ...layout.rowStyle,
        shadowColor: theme.shadow,
        shadowOffset: { width: 0, height: -6 },
        shadowOpacity: 1,
        shadowRadius: 16,
        elevation: 12,
      }}
    >
      {TAB_ITEMS.map((item) => {
        const active = pathname === item.route;
        const label = t(item.key);
        return (
          <Pressable
            key={item.route}
            onPress={() => router.replace(item.route)}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: active }}
            style={{
              flex: 1,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 3,
              minHeight: touch.min,
              minWidth: touch.min,
              paddingHorizontal: 2,
            }}
          >
            <View
              style={{
                paddingHorizontal: 12,
                paddingVertical: 4,
                borderRadius: 999,
                borderWidth: 1,
                /* كبسولة التبويب النشِط: سطح التمييز + إطار التمييز علامةً */
                borderColor: active ? (theme.addBorder ?? activeSurface) : 'transparent',
                backgroundColor: active ? activeSurface : 'transparent',
                /* الأيقونة فوق أي خلفية: لا تُغطّى بطبقة مجاورة */
                zIndex: 2,
              }}
            >
              <Text
                style={{
                  fontSize: 17,
                  /* الأيقونة بلون التمييز عند التفعيل، والباهت عند عدمه */
                  color: active ? onActiveSurface : theme.muted,
                  opacity: 1,
                  textAlign: 'center',
                  writingDirection: layout.writingDirection,
                  zIndex: 2,
                }}
              >
                {item.emoji}
              </Text>
            </View>
            <Text
              numberOfLines={1}
              /* 🔷 v4.0.0 / Phase 4A-2: سقف تكبير التسمية — خمس تسميات في 390dp،
                 وتسمية «Transactions» الإنجليزية أطول تسمية؛ السقف يمنع أي قصّ. */
              maxFontSizeMultiplier={1.15}
              style={{
                fontSize: labelFontSize,
                maxWidth: '100%',
                /* v3.9.3: تسمية التبويب النشِط بلونها المعتمد وبوزن 800 */
                color: active ? onActiveLabel : theme.muted,
                fontWeight: active ? '800' : '600',
                opacity: 1,
                zIndex: 2,
                ...layout.textStyle,
                textAlign: 'center',
              }}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
