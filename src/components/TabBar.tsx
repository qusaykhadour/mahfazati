import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from './AppText';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { useAppLayout } from './ui';
import { useResponsiveLayout } from './ResponsiveNavigation';
import { touch } from '../theme/design-tokens';
import { TAB_ITEMS } from '../lib/tabs';
import { AppIcon } from './AppIcon';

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
 */
export function TabBar() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const theme = useStore().theme;
  const { t, locale } = useI18n();
  const layout = useAppLayout();
  const { isRail } = useResponsiveLayout();

  if (isRail) return null;
  return (
    <View accessibilityRole="tablist" style={{
      ...layout.rowStyle, position: 'absolute', bottom: 0, left: 0, right: 0,
      paddingBottom: insets.bottom + 6, paddingHorizontal: 3,
      borderTopWidth: 1, borderTopColor: theme.border, backgroundColor: theme.card,
    }}>
      {TAB_ITEMS.map(item => {
        const active = pathname === item.route;
        const label = t(item.key);
        const ink = active ? theme.primary : theme.muted;
        return (
          <Pressable key={item.route} onPress={() => router.replace(item.route)}
            accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: active }}
            style={{ flex: 1, minHeight: 69, minWidth: touch.min, alignItems: 'center',
              justifyContent: 'center', paddingTop: 8, gap: 5 }}>
            {active && <View style={{ position: 'absolute', top: 0, width: 30, height: 3,
              borderBottomLeftRadius: 5, borderBottomRightRadius: 5, backgroundColor: ink }} />}
            <AppIcon name={item.icon} size={24} color={ink} />
            <Text numberOfLines={1} maxFontSizeMultiplier={1.35} adjustsFontSizeToFit minimumFontScale={0.75}
              style={{ ...layout.textStyle, textAlign: 'center', color: ink, width: '100%', alignSelf:'center', paddingHorizontal:0, includeFontPadding:false, lineHeight:18,
                fontSize: locale === 'en' ? 11 : 12, fontWeight: active ? '600' : '500' }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
