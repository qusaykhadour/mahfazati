import React, { useMemo } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { useRtlLayout } from '../lib/rtl';
import { useDir } from './rtl';
import { TAB_ITEMS, type TabItem } from '../lib/tabs';
import {
  breakpoints,
  colors,
  getLayoutClass,
  isMasterDetailWidth,
  layout,
  radius,
  spacing,
  touch,
  type LayoutClass,
} from '../theme/design-tokens';

/**
 * التنقّل المتجاوب للهاتف واللوحي — `v3.6.0`.
 *
 * القاعدة الواحدة:
 * - `< 600dp` (compact): شريط سفلي فقط (`TabBar`) — لا Rail ولا حاوية إضافية،
 *   فمسار الهاتف يبقى كما هو حرفياً (صفر انحدار بصري).
 * - `600..767dp` (medium): Rail مطوي بعرض 80dp (أيقونات فقط + accessibilityLabel)
 *   والمحتوى بجانبه بعرض كامل.
 * - `>= 768dp` (expanded): Rail موسّع بعرض 228dp + تخطيط Master-Detail في الشاشات
 *   (القائمة 42% والتفاصيل 58%) + سقف عرض للمحتوى حتى لا تتمدد البطاقات.
 *
 * الاتجاه (RTL/LTR): لا `I18nManager.forceRTL` هنا أبداً. الحاوية تحمل
 * `direction` صريحاً مشتقاً من لغة التطبيق (`useRtlLayout`)، و`flexDirection: 'row'`
 * عادية: أول عنصر (الـ Rail) يقع تلقائياً على حدّ **البداية** المنطقي — يمين في
 * العربية ويسار في الإنجليزية — بلا `row-reverse` مكتوب يدوياً وبلا انعكاس مزدوج.
 * لذلك أيضاً موضع المحتوى يبقى صحيحاً: الـ Rail عنصر في التدفّق (ليس `absolute`)،
 * فالمحتوى يُزاح بعرضه ولا يُخفي شيئاً.
 */

// ── الخطّاف الموحّد ───────────────────────────────────────────

export interface ResponsiveLayoutState {
  /** عرض النافذة بـ dp — يتغيّر فوراً عند دوران Redmi Pad 2 */
  width: number;
  height: number;
  layoutClass: LayoutClass;
  /** لوحي = 600dp أو أكثر (يبدأ عنده الـ Rail) */
  isTablet: boolean;
  /** هل نعرض Navigation Rail بدل الشريط السفلي؟ */
  isRail: boolean;
  /** هل العرض يسمح بعمودين (قائمة + تفاصيل)؟ 768dp أو أكثر */
  isMasterDetail: boolean;
  /** 0 على الهاتف · 80 متوسط · 228 موسّع — من `design-tokens` */
  railWidth: number;
  /** سقف عرض عمود المحتوى على الشاشات العريضة (0 = بلا سقف) */
  contentMaxWidth: number;
  isRTL: boolean;
}

/**
 * القراءة الوحيدة المطلوبة من أي شاشة: كل قيم التخطيط مشتقّة من عرض النافذة
 * الحقيقي (`useWindowDimensions`) لا من ثابت محسوب مرة واحدة، فيتفاعل التخطيط
 * مع الدوران وتغيير حجم النافذة فوراً.
 */
export function useResponsiveLayout(): ResponsiveLayoutState {
  const { width, height } = useWindowDimensions();
  const { isRTL } = useRtlLayout();
  return useMemo(() => {
    const layoutClass = getLayoutClass(width);
    const tokens = layout[layoutClass];
    const isRail = tokens.navigation === 'rail';
    return {
      width,
      height,
      layoutClass,
      isTablet: width >= breakpoints.mediumMin,
      isRail,
      isMasterDetail: isRail && isMasterDetailWidth(width),
      railWidth: tokens.railWidth,
      contentMaxWidth: tokens.contentMaxWidth,
      isRTL,
    };
  }, [width, height, isRTL]);
}

// ── عنصر الـ Rail ────────────────────────────────────────────

/**
 * عنصر تنقّل واحد في الـ Rail: هدف لمس >= 48dp دائماً (حتى في الوضع المطوي)،
 * و`accessibilityRole="tab"` مع `accessibilityState.selected` كي يعلن TalkBack
 * التبويب الحالي. في الوضع المطوي يظهر الرمز وحده، والاسم الكامل يبقى متاحاً
 * عبر `accessibilityLabel` (بديل التلميح/tooltip على أندرويد).
 */
export function RailItem({
  item,
  active,
  expanded,
  onPress,
}: {
  item: TabItem;
  active: boolean;
  expanded: boolean;
  onPress: () => void;
}) {
  const theme = useStore().theme;
  const { t } = useI18n();
  const { direction, align, writingDirection } = useDir();
  const label = t(item.key);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      style={({ pressed }) => ({
        direction,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: expanded ? 'flex-start' : 'center',
        gap: spacing[2],
        minHeight: touch.comfortable,
        minWidth: touch.min,
        paddingHorizontal: expanded ? spacing[3] : spacing[1],
        paddingVertical: spacing[2],
        borderRadius: radius.card,
        borderWidth: 1,
        borderColor: active ? colors.goldBorder : 'transparent',
        backgroundColor: active ? theme.goldSoft : pressed ? theme.cardAlt : 'transparent',
      })}
    >
      {/* مؤشّر ذهبي على حدّ البداية للتبويب النشط (لون العلامة الصريح من الـtokens) */}
      {expanded && active ? (
        <View style={{ width: 3, height: 18, borderRadius: 2, backgroundColor: colors.gold }} />
      ) : null}
      <Text style={{ fontSize: 20, opacity: active ? 1 : 0.55 }}>{item.emoji}</Text>
      {expanded ? (
        <Text
          numberOfLines={1}
          style={{
            flexShrink: 1,
            color: active ? theme.gold : theme.muted,
            fontWeight: active ? '900' : '600',
            fontSize: 13.5,
            textAlign: align,
            writingDirection,
          }}
        >
          {label}
        </Text>
      ) : null}
    </Pressable>
  );
}

// ── شريط التنقّل الجانبي ─────────────────────────────────────

/**
 * الـ Rail نفسه: عمود على حدّ البداية، سطح زمردي من الثيم، وحافّته عند جهة
 * المحتوى فقط عبر الخصائص المنطقية (`borderEndWidth`) — تنقلب وحدها مع الاتجاه.
 */
export function NavigationRail() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const theme = useStore().theme;
  const { t } = useI18n();
  const { isRTL, direction, align, writingDirection } = useDir();
  const { railWidth, layoutClass } = useResponsiveLayout();
  const expanded = layoutClass === 'expanded';

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={t('nav.primary')}
      style={{
        width: railWidth,
        backgroundColor: theme.card,
        borderColor: theme.border,
        borderEndWidth: 1,
        paddingTop: Math.max(insets.top, spacing[6]),
        paddingBottom: Math.max(insets.bottom, spacing[4]),
        paddingHorizontal: spacing[3],
        gap: spacing[1],
        direction,
        shadowColor: theme.shadow,
        // ظلّ فيزيائي نحو المحتوى: يمين→يسار في العربية ويسار→يمين في الإنجليزية
        shadowOffset: { width: isRTL ? -2 : 2, height: 0 },
        shadowOpacity: 0.35,
        shadowRadius: 10,
        elevation: 4,
        zIndex: 10,
      }}
    >
      {/* رأس الـ Rail: الشعار + اسم المساحة في الوضع الموسّع فقط */}
      <View
        style={{
          alignItems: expanded ? 'flex-start' : 'center',
          paddingHorizontal: expanded ? spacing[2] : 0,
          paddingVertical: spacing[2],
          marginBottom: spacing[2],
          gap: spacing[1],
        }}
      >
        <Text style={{ fontSize: 22 }}>💰</Text>
        {expanded ? (
          <Text
            numberOfLines={1}
            style={{
              color: theme.gold,
              fontWeight: '900',
              fontSize: 15,
              textAlign: align,
              writingDirection,
            }}
          >
            {t('home.title')}
          </Text>
        ) : null}
      </View>

      {TAB_ITEMS.map((item) => (
        <RailItem
          key={item.route}
          item={item}
          active={pathname === item.route}
          expanded={expanded}
          onPress={() => router.replace(item.route)}
        />
      ))}
    </View>
  );
}

// ── حاوية المحتوى ────────────────────────────────────────────

/**
 * الحاوية التي تستخدمها الشاشات: الـ Rail + عمود المحتوى.
 *
 * على الهاتف تُرجع الأبناء كما هم (fragment) — صفر غلاف وصفر تغيير في الشريط
 * السفلي. على اللوحي فقط تُبنى الحاوية، ويُقيَّد عمود المحتوى بـ`contentMaxWidth`
 * مع `alignSelf: 'center'` حتى لا تتمدد البطاقات على شاشة 1280dp.
 */
export function ResponsiveNavigation({
  children,
  contentStyle,
}: {
  children: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const { isRail, contentMaxWidth, isRTL } = useResponsiveLayout();
  const theme = useStore().theme;

  if (!isRail) return <>{children}</>;

  const direction = isRTL ? 'rtl' : 'ltr';
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, direction, flexDirection: 'row' }}>
      <NavigationRail />
      <View style={{ flex: 1, minWidth: 0, backgroundColor: theme.bg, alignItems: 'center' }}>
        <View
          style={[
            { flex: 1, width: '100%', alignSelf: 'center' },
            contentMaxWidth > 0 ? { maxWidth: contentMaxWidth } : null,
            contentStyle,
          ]}
        >
          {children}
        </View>
      </View>
    </View>
  );
}

// ── Master-Detail ────────────────────────────────────────────

/**
 * عمودان على اللوحي: القائمة 42% في جهة البداية والتفاصيل 58% بعدها.
 *
 * الفصل بـ`borderEndWidth` على عمود القائمة (حدّ منطقي) لا بـ`borderRight`،
 * وترتيب العمودين يأتي من `direction` + `flexDirection: 'row'` — لذلك يقرأ
 * العربي القائمة على اليمين والإنجليزي على اليسار تلقائياً، بلا قلب يدوي.
 */
export function MasterDetailView({
  master,
  detail,
  style,
}: {
  master: React.ReactNode;
  detail: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useStore().theme;
  const { isRTL } = useResponsiveLayout();
  const direction = isRTL ? 'rtl' : 'ltr';

  return (
    <View style={[{ flex: 1, direction, flexDirection: 'row' }, style]}>
      <View
        style={{
          width: '42%',
          flexShrink: 0,
          backgroundColor: theme.bg,
          borderColor: theme.border,
          borderEndWidth: 1,
        }}
      >
        {master}
      </View>
      <View style={{ flex: 1, minWidth: 0, backgroundColor: theme.bg }}>{detail}</View>
    </View>
  );
}

/**
 * تمرير عمود واحد في وضع اللوحي (بدل `Screen` التي تحمل هامش الشريط السفلي).
 * الهامش العلوي يحترم `insets.top` مثل بقية الشاشات.
 */
export function PaneScroll({
  children,
  style,
  contentStyle,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const theme = useStore().theme;
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={[{ flex: 1, backgroundColor: theme.bg }, style]}
      contentContainerStyle={[
        {
          paddingHorizontal: spacing[5],
          paddingTop: Math.max(insets.top, spacing[4]) + spacing[1],
          paddingBottom: Math.max(insets.bottom, spacing[4]) + spacing[6],
          gap: spacing[3],
        },
        contentStyle,
      ]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      {children}
    </ScrollView>
  );
}

/**
 * شاشة فارغة للعمود الثاني قبل أي اختيار: بديل خفيف بلا استيراد من `ui.tsx`
 * (الملف مملوك لوكيل آخر) حتى لا ينكسر هذا المكوّن بأي تغيير هناك.
 */
export function MasterDetailPlaceholder({
  emoji,
  text,
  hint,
}: {
  emoji: string;
  text: string;
  hint?: string;
}) {
  const theme = useStore().theme;
  const { writingDirection } = useDir();
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: spacing[10], gap: spacing[2] }}>
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: radius.modal,
          backgroundColor: theme.cardAlt,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontSize: 28 }}>{emoji}</Text>
      </View>
      <Text
        style={{
          color: theme.text,
          fontWeight: '800',
          fontSize: 15,
          textAlign: 'center',
          writingDirection,
        }}
      >
        {text}
      </Text>
      {hint ? (
        <Text
          style={{
            color: theme.muted,
            fontSize: 12.5,
            lineHeight: 19,
            textAlign: 'center',
            writingDirection,
          }}
        >
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
