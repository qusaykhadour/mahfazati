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
 * التباين: التبويب النشط له وسادة `primarySoft` + إطار `primary` 1dp + تسمية
 * `primary` بوزن 900، وغير النشط تسمية `muted` بوزن 600 — كلاهما AA في الوضعين
 * الفاتح والداكن لأن الألوان تأتي من الثيم وحده.
 */
export function TabBar() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const theme = useStore().theme;
  const { t } = useI18n();
  const layout = useAppLayout();
  const { isRail } = useResponsiveLayout();

  // اللوحي: الـ Rail هو التنقّل — لا شريط سفلي
  if (isRail) return null;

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
                borderColor: active ? theme.primary : 'transparent',
                backgroundColor: active ? theme.primarySoft : 'transparent',
              }}
            >
              <Text
                style={{
                  fontSize: 17,
                  opacity: active ? 1 : 0.6,
                  textAlign: 'center',
                  writingDirection: layout.writingDirection,
                }}
              >
                {item.emoji}
              </Text>
            </View>
            <Text
              numberOfLines={1}
              style={{
                fontSize: 10.5,
                color: active ? theme.primary : theme.muted,
                fontWeight: active ? '900' : '600',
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
