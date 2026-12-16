import React, { useMemo } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { BrandLogo } from './BrandLogo';
import { useAppLayout } from './ui';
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
 * التنقّل المتجاوب للهاتف واللوحي — `v3.6.0`، مراجَع في `v3.7.1`.
 *
 * القاعدة الواحدة:
 * - `< 600dp` (compact): شريط سفلي فقط (`TabBar`) — لا Rail ولا حاوية إضافية،
 *   فمسار الهاتف يبقى كما هو حرفياً (صفر انحدار بصري).
 * - `600..767dp` (medium): Rail مطوي بعرض 80dp (أيقونات فقط + accessibilityLabel)
 *   والمحتوى بجانبه بعرض كامل.
 * - `>= 768dp` (expanded): Rail موسّع بعرض 228dp + تخطيط Master-Detail في الشاشات
 *   (القائمة 42% والتفاصيل 58%) + سقف عرض للمحتوى حتى لا تتمدد البطاقات.
 *
 * الاتجاه (RTL/LTR) — **موضع فيزيائي صريح، لا اعتماد على Yoga**:
 * الحاوية تحمل `direction: 'ltr'` ثابتة (من `rowStyle` في `useAppLayout`)، والترتيب
 * الفيزيائي يأتي من `flexDirection: 'row-reverse'` في العربية و`'row'` في
 * الإنجليزية. أول عنصر في التدفّق هو الـ Rail، فيقع **يمين الشاشة في العربية
 * ويسارها في الإنجليزية** حتى لو تغيّرت لغة الجهاز أو أوقف النظام انعكاس الواجهة.
 * حدود الـ Rail وظلّه صريحة فيزيائياً أيضاً (`borderLeft/borderRight`) لا منطقية.
 *
 * لا `I18nManager.forceRTL` مطلقاً: اللغة قرار داخلي للتطبيق، والتخطيط يتبعه.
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
 * مع الدوران وتغيير حجم النافذة فوراً. الاتجاه من `useAppLayout()` أي من لغة
 * التطبيق وحدها.
 */
export function useResponsiveLayout(): ResponsiveLayoutState {
  const { width, height } = useWindowDimensions();
  const { isRTL } = useAppLayout();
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
 *
 * الصف صريح الاتجاه (`rowStyle`): المؤشّر الذهبي ثم الأيقونة ثم التسمية — فيكون
 * المؤشّر على حدّ البداية (يمين في العربية) في الحالتين.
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
  const layout = useAppLayout();
  const label = t(item.key);
  /**
   * 🎨 v3.9.3 — ألوان الـRail من الثيم وحده (بلا رقم سداسي هنا):
   * سطح التفعيل `activeSurface`، أيقونته `onActiveSurface`، وتسميته
   * `onActiveSurfaceLabel`، والباهت `muted`.
   */
  const activeSurface = theme.activeSurface ?? theme.addSurface ?? theme.primary;
  const activeInk = theme.onActiveSurface ?? theme.onPrimary;
  const activeLabel = theme.onActiveSurfaceLabel ?? activeInk;
  const inactiveInk = theme.muted;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      style={({ pressed }) => ({
        ...layout.rowStyle,
        alignItems: 'center',
        justifyContent: expanded ? 'flex-start' : 'center',
        gap: spacing[2],
        minHeight: touch.comfortable,
        minWidth: touch.min,
        paddingHorizontal: expanded ? spacing[3] : spacing[1],
        paddingVertical: spacing[2],
        borderRadius: radius.card,
        borderWidth: 1,
        // التبويب النشط بسطح التمييز، والأيقونة/التسمية بلونهما المعتمد.
        borderColor: active ? (theme.addBorder ?? colors.goldBorder) : 'transparent',
        backgroundColor: active
          ? activeSurface
          : pressed
            ? theme.cardAlt
            : 'transparent',
      })}
    >
      {/* مؤشّر التمييز على حدّ البداية للتبويب النشط */}
      {expanded && active ? (
        <View
          style={{ width: 3, height: 18, borderRadius: 2, backgroundColor: theme.link ?? colors.gold }}
        />
      ) : null}
      <Text
        style={{
          fontSize: 20,
          color: active ? activeInk : inactiveInk,
          opacity: 1,
          textAlign: 'center',
          writingDirection: layout.writingDirection,
        }}
      >
        {item.emoji}
      </Text>
      {expanded ? (
        <Text
          numberOfLines={1}
          /* 🔷 v4.0.0 / Phase 4A-2: سقف تكبير التسمية في الـRail الموسّع (228dp)
             حتى لا تُقصّ التسمية مع تكبير خط النظام — مع هدف لمس 52dp أعلاه. */
          maxFontSizeMultiplier={1.15}
          style={{
            flexShrink: 1,
            color: active ? activeLabel : inactiveInk,
            fontWeight: active ? '800' : '600',
            fontSize: 13.5,
            ...layout.textStyle,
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
 * الـ Rail نفسه: عمود على **حدّ فيزيائي صريح** (يمين في العربية، يسار في
 * الإنجليزية)، سطح من الثيم، وشعار `BrandLogo` في أعلاه، وحافّة مرئية عند جهة
 * المحتوى فقط عبر خصائص فيزيائية محسوبة من `isRTL` — لا الخصائص المنطقية
 * (البداية/النهاية) حتى لا يعتمد الموضع على انعكاس Yoga.
 */
export function NavigationRail() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const theme = useStore().theme;
  const { t } = useI18n();
  const layout = useAppLayout();
  const { railWidth, layoutClass } = useResponsiveLayout();
  const expanded = layoutClass === 'expanded';
  const { isRTL } = layout;

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={t('nav.primary')}
      style={{
        width: railWidth,
        flexShrink: 0,
        backgroundColor: theme.card,
        borderColor: theme.border,
        // الحافّة عند جهة المحتوى: يسار الشريط في العربية ويمينه في الإنجليزية
        borderLeftWidth: isRTL ? 1 : 0,
        borderRightWidth: isRTL ? 0 : 1,
        paddingTop: Math.max(insets.top, spacing[6]),
        paddingBottom: Math.max(insets.bottom, spacing[4]),
        paddingHorizontal: spacing[3],
        gap: spacing[1],
        direction: layout.dir,
        shadowColor: theme.shadow,
        // ظلّ فيزيائي نحو المحتوى: يمين→يسار في العربية ويسار→يمين في الإنجليزية
        shadowOffset: { width: isRTL ? -2 : 2, height: 0 },
        shadowOpacity: 0.35,
        shadowRadius: 10,
        elevation: 4,
        zIndex: 10,
      }}
    >
      {/* رأس الـ Rail: الشعار الموحّد + اسم المساحة في الوضع الموسّع فقط */}
      <View
        style={{
          // عمود: التمدّد يتبع امتلاء الشريط، والمحاذاة الفيزيائية للشعار تُحسب من
          // `isRTL` صراحة (يمين في العربية/يسار في الإنجليزية) — لا `flex-start`
          // الذي يتغيّر معناه مع اتجاه Yoga.
          alignItems: expanded ? 'stretch' : 'center',
          paddingHorizontal: expanded ? spacing[2] : 0,
          paddingVertical: spacing[2],
          marginBottom: spacing[2],
          gap: spacing[1],
        }}
      >
        <View
          style={{
            width: '100%',
            alignItems: expanded ? (isRTL ? 'flex-end' : 'flex-start') : 'center',
            justifyContent: 'center',
          }}
        >
          <BrandLogo size={expanded ? 52 : 36} />
        </View>
        {expanded ? (
          <Text
            numberOfLines={1}
            style={{
              color: theme.gold,
              fontWeight: '900',
              fontSize: 15,
              ...layout.textStyle,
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
 *
 * الترتيب الفيزيائي: `direction: 'ltr'` ثابتة + `flexDirection` من اللغة
 * (`row-reverse` عربياً و`row` إنجليزياً)، فالـ Rail أول عنصر في التدفّق ويقع
 * يميناً؛ وفي الإنجليزية يقع يساراً.
 */
export function ResponsiveNavigation({
  children,
  contentStyle,
}: {
  children: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const { isRail, contentMaxWidth } = useResponsiveLayout();
  const layout = useAppLayout();
  const { isRTL } = layout;
  const theme = useStore().theme;

  if (!isRail) return <>{children}</>;

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.bg,
        // موضع الـ Rail فيزيائي صريح: `direction` مثبّت على 'ltr' (لا انعكاس Yoga)
        // والترتيب من `flexDirection` وحده — `row-reverse` في العربية فيقع الـ Rail
        // (أول عنصر) يمين الشاشة، و`row` في الإنجليزية فيقع يسارها.
        direction: 'ltr',
        flexDirection: isRTL ? 'row-reverse' : 'row',
      }}
    >
      <NavigationRail />
      <View style={{ flex: 1, minWidth: 0, backgroundColor: theme.bg, alignItems: 'center' }}>
        <View
          style={[
            { flex: 1, width: '100%', alignSelf: 'center', direction: layout.dir },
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
 * عمودان على اللوحي: القائمة 42% على جهة البداية والتفاصيل 58% بعدها.
 *
 * الترتيب فيزيائي صريح: `direction: 'ltr'` ثابتة + `flexDirection` من اللغة،
 * فالقائمة أول عنصر في التدفّق ⇒ يمين في العربية ويسار في الإنجليزية، والفاصل
 * بينهما `borderLeft` في العربية و`borderRight` في الإنجليزية (لا الخصائص
 * المنطقية حتى لا يتغيّر مع Yoga).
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
  const layout = useAppLayout();
  const { isRTL } = layout;

  return (
    <View
      style={[
        {
          flex: 1,
          // ترتيب فيزيائي صريح: `direction` مثبّت 'ltr' والانعكاس من `flexDirection`
          // وحده — القائمة (أول عنصر) يمين في العربية ويسار في الإنجليزية.
          direction: 'ltr',
          flexDirection: isRTL ? 'row-reverse' : 'row',
        },
        style,
      ]}
    >
      <View
        style={{
          width: '42%',
          flexShrink: 0,
          backgroundColor: theme.bg,
          // كل عمود يعيد إعلان اتجاهه: الحاوية صفّ فيزيائي بـ`direction: 'ltr'`
          direction: layout.dir,
          borderColor: theme.border,
          borderLeftWidth: isRTL ? 1 : 0,
          borderRightWidth: isRTL ? 0 : 1,
        }}
      >
        {master}
      </View>
      <View
        style={{
          flex: 1,
          minWidth: 0,
          backgroundColor: theme.bg,
          direction: layout.dir,
        }}
      >
        {detail}
      </View>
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
  const layout = useAppLayout();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={[{ flex: 1, backgroundColor: theme.bg }, style]}
      contentContainerStyle={[
        {
          direction: layout.dir,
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
  const layout = useAppLayout();
  return (
    <View
      style={{
        direction: layout.dir,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: spacing[10],
        gap: spacing[2],
      }}
    >
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: radius.modal,
          backgroundColor: theme.cardAlt,
          borderWidth: 1,
          borderColor: theme.border,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text
          style={{
            fontSize: 28,
            textAlign: 'center',
            writingDirection: layout.writingDirection,
          }}
        >
          {emoji}
        </Text>
      </View>
      <Text
        style={{
          color: theme.text,
          fontWeight: '800',
          fontSize: 15,
          textAlign: 'center',
          writingDirection: layout.writingDirection,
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
            writingDirection: layout.writingDirection,
          }}
        >
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
