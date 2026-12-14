// src/components/RoyalBalanceCard.tsx
// ============================================================
// بطاقة الرصيد الملكية "Royal Emerald Banking" — مركز الشاشة الرئيسية.
//
// المبادئ:
//  - تدرّج زمردي من رموز التصميم (`gradients.balance` 750 → 850 → 950) مع إطار ذهبي
//    1px (`colors.goldBorder`) ولمعة ذهبية داخلية علوية (`gradients.balanceHighlight`)
//    لا تتجاوز 13%.
//  - **المال دائماً أعداد صحيحة بأصغر وحدة**، والجمع يتم بـ`BigInt` كي لا يتراكم
//    خطأ الفاصلة العائمة عند جمع أرصدة بعدة عملات. التحويل يُقرَّب مرة واحدة لكل
//    عملة ثم مرة واحدة للإجمالي — لا جمع عائم في أي خطوة.
//  - الأسعار مجمّدة من `rateQuote` (السوق المعتد في الإعدادات) كما تفعل بقية الشاشات.
//  - زر العين يقلب `settings.hideAmounts` عبر `updateSettings`؛ عند الإخفاء:
//    يظهر قناع `••••`، والقيمة الحقيقية **لا تدخل شجرة الوصول إطلاقاً**
//    (`importantForAccessibility="no-hide-descendants"` + `accessibilityElementsHidden`)،
//    وقارئ الشاشة يقرأ تسمية الإجراء فقط («إظهار المبالغ»/«إخفاء المبالغ»).
//  - RTL/LTR من `useAppLayout()` وحده (لغة التطبيق): `rowStyle` للصفوف و`textStyle`
//    للنصوص، وكل جزء رقمي/لاتيني مغلّف بـ`isolateBidi` كي لا يعيد bidi ترتيبه. لا فرض
//    اتجاه على مستوى مدير الاتجاهات (`I18nManager`) في أي مكان.
//  - تابلت: العرض محدود بـ`contentMaxWidth` من رموز التصميم، والخط من مقياس
//    `getTypeScale(width)` مع سقف تكبير `maxFontSizeMultiplier` وأرقام جدولية.
//
// v3.8.1 — LIGHT MODE ONLY (dark Royal Emerald is byte-identical):
//  - Light mode renders the balance card on the "Royal Ivory" gradient
//    (#EBF3EF -> #E3ECE6 -> #F7F1E1) with a clear 1.5dp gold frame (#C9A449),
//    dark emerald primary text (#0B1914), secondary text (#3B5248) and deep
//    gold accents (#856419) — all from dedicated `lightColors.balance*` tokens
//    (measured WCAG AAA/AA ratios are documented in design-tokens.ts).
//  - Every light value sits behind an `isLight` branch whose dark fallback is
//    the exact token the card used before, so the dark theme cannot drift.
//  - Net profit uses `formatMoney(..., { sign: true })` so positive values show
//    an explicit "+", matching the reports comparison section formatting.
// ============================================================

import React from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { useAppLayout, cardShadow, useTheme } from './ui';
import { accountBalance, monthKey, monthTotals } from '../lib/selectors';
import { CURRENCIES, formatMoney, fromSypMinor, minorFactor, rateQuote } from '../lib/money';
import { loadUserWealth, type UserWealthSummary } from '../lib/user-wealth';
import { countActiveAccounts } from '../lib/account-count';
import { isolateBidi } from '../lib/rtl';
import {
  MONEY_MAX_SCALE,
  breakpoints,
  colors,
  components,
  getContentMaxWidth,
  getTypeScale,
  gradients,
  lightColors,
  palette,
  radius,
  spacing,
  touch,
} from '../theme/design-tokens';
import type { Currency, DB, Settings } from '../lib/types';

/* ==================== جمع BigInt للمال ==================== */

/** سقف الأعداد الآمنة — أي تجاوز يُشبَع بدل أن يُقرَّب بصمت */
const MAX_SAFE_MINOR = Number.MAX_SAFE_INTEGER;

/**
 * سعر الصرف بست خانات عشرية كعدد صحيح: 15000.25 → 15000250000n.
 * الغرض: تحويل الضرب والقسمة كلها إلى `BigInt` بلا أي فاصلة عائمة في السلسلة.
 */
const RATE_MICRO = 1_000_000n;

function bigFromMinor(value: number): bigint {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0n;
  return BigInt(Math.round(value));
}

/** BigInt → number مع تشبيع على النطاق الآمن (لا NaN ولا كسور) */
function bigToSafeNumber(value: bigint): number {
  if (value > BigInt(MAX_SAFE_MINOR)) return MAX_SAFE_MINOR;
  if (value < BigInt(-MAX_SAFE_MINOR)) return -MAX_SAFE_MINOR;
  return Number(value);
}

/** قسمة BigInt بتقريب نصف-بعيداً-عن-الصفر — سالب الأرصدة (سحب على المكشوف) يبقى سالباً */
function divRound(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) return 0n;
  const negative = numerator < 0n !== denominator < 0n;
  const absN = numerator < 0n ? -numerator : numerator;
  const absD = denominator < 0n ? -denominator : denominator;
  const quotient = (absN * 2n + absD) / (absD * 2n);
  return negative ? -quotient : quotient;
}

/** سعر سالب/صفر/غير منتهٍ = لا سعر (لا نخترع قيمة) */
function rateMicroOf(rate: number): bigint {
  if (!Number.isFinite(rate) || rate <= 0) return 0n;
  return BigInt(Math.round(rate * Number(RATE_MICRO)));
}

/**
 * مبلغ بأصغر وحدة بعملة ما → ليرة سورية (أصغر وحدة) بـBigInt.
 * يقابل `toSypMinor` في money.ts لكنه لا يمرّ بـNumber في الجمع.
 * `null` = العملة بلا سعر معروف (تُستبعد من الإجمالي ولا تُقدَّر بصفر كاذب).
 */
function sypFromBig(minor: bigint, code: Currency, settings: Settings): bigint | null {
  if (code === 'SYP') return minor;
  const micro = rateMicroOf(rateQuote(settings, code).buy);
  if (micro === 0n) return null;
  const factor = BigInt(minorFactor(code));
  return divRound(minor * micro, factor * RATE_MICRO);
}

/**
 * ليرة سورية (أصغر وحدة) → عملة أخرى بأصغر وحدتها، بتحويل واحد وتقريب واحد.
 * يقابل `fromSypMinor` مع نفس الحماية من الفاصلة العائمة.
 */
function fromSypBig(sypMinor: bigint, code: Currency, settings: Settings): bigint | null {
  if (code === 'SYP') return sypMinor;
  const micro = rateMicroOf(rateQuote(settings, code).buy);
  if (micro === 0n) return null;
  const factor = BigInt(minorFactor(code));
  return divRound(sypMinor * factor * RATE_MICRO, micro);
}

export interface WealthRow {
  code: Currency;
  /** رصيد كل حسابات هذه العملة بأصغر وحدتها (قد يكون سالباً) */
  nativeMinor: number;
  /** ما يعادله بالليرة — null إن كانت العملة بلا سعر */
  sypMinor: number | null;
  /** نسبة من الثروة 0..100 — null إن كانت بلا سعر */
  sharePct: number | null;
}

export interface WealthSummary {
  /** الإجمالي بالعملة الأساس (أصغر وحدة) — جمع BigInt ثم تحويل واحد */
  primaryMinor: number;
  /** ما يعادله بعملة العرض الثانية (الدولار عادة) */
  secondaryMinor: number;
  primaryCurrency: Currency;
  secondaryCurrency: Currency;
  /** العملات بلا سعر — مستبعدة من الإجمالي */
  unpriced: Currency[];
  /** شرائح العملات مرتّبة تنازلياً بقيمتها */
  rows: WealthRow[];
}

/**
 * ملخّص الثروة: جمع أرصدة الحسابات غير المؤرشفة لكل عملة (BigInt)، ثم تحويل كل
 * حزمة إلى الليرة بسعرها المجمّد، ثم جمع الإجمالي بـBigInt، وأخيراً تحويل واحد
 * للعملة الأساس وواحد لعملة العرض. لا جمع عائم في أي خطوة.
 */
export function summarizeWealth(db: DB): WealthSummary {
  const settings = db.settings;
  const buckets = new Map<Currency, bigint>();

  for (const account of db.accounts) {
    if (account.archived) continue;
    const balance = accountBalance(db, account.id);
    buckets.set(account.currency, (buckets.get(account.currency) ?? 0n) + bigFromMinor(balance));
  }

  let totalSyp = 0n;
  const unpriced: Currency[] = [];
  const raw: Array<{ code: Currency; nativeMinor: bigint; syp: bigint | null }> = [];

  for (const [code, nativeMinor] of buckets) {
    const syp = sypFromBig(nativeMinor, code, settings);
    if (syp === null) unpriced.push(code);
    else totalSyp += syp;
    raw.push({ code, nativeMinor, syp });
  }

  const totalAbs = totalSyp < 0n ? -totalSyp : totalSyp;
  const rows: WealthRow[] = raw
    .map(({ code, nativeMinor, syp }) => {
      const pct =
        syp === null || totalAbs === 0n
          ? null
          : Math.round((Number(syp < 0n ? -syp : syp) * 100) / Number(totalAbs));
      return {
        code,
        nativeMinor: bigToSafeNumber(nativeMinor),
        sypMinor: syp === null ? null : bigToSafeNumber(syp),
        sharePct: pct,
      };
    })
    .sort((a, b) => {
      // الشرائح المسعّرة أولاً، وكلٌّ بقيمته المطلقة تنازلياً
      if (a.sypMinor === null && b.sypMinor === null) return 0;
      if (a.sypMinor === null) return 1;
      if (b.sypMinor === null) return -1;
      return Math.abs(b.sypMinor) - Math.abs(a.sypMinor);
    });

  const base = settings.baseCurrency;
  const secondary: Currency = base === 'USD' ? 'SYP' : 'USD';
  const primaryBig = fromSypBig(totalSyp, base, settings) ?? totalSyp;
  const secondaryBig = fromSypBig(totalSyp, secondary, settings);

  return {
    primaryMinor: bigToSafeNumber(primaryBig),
    secondaryMinor: secondaryBig === null ? 0 : bigToSafeNumber(secondaryBig),
    primaryCurrency: base,
    secondaryCurrency: secondary,
    unpriced,
    rows,
  };
}

/* ==================== مفاتيح ترجمة احتياطية ==================== */

/**
 * نصوص احتياطية للمفاتيح الجديدة التي يضيفها المنسّق إلى `ar.json`/`en.json`.
 * `t()` يعيد المفتاح نفسه عند غيابه، فنعرض نصاً عربياً/إنجليزياً مفهوماً بدل
 * مفتاح خام في الواجهة. لا تُستخدم إلا عند الغياب فقط.
 */
const FALLBACK_TEXT: Record<string, { ar: string; en: string }> = {
  'home.wealth.title': { ar: 'إجمالي الثروة', en: 'Total wealth' },
  'home.amounts.show': { ar: 'إظهار المبالغ', en: 'Show amounts' },
  'home.amounts.hide': { ar: 'إخفاء المبالغ', en: 'Hide amounts' },
};

function useFallbackLabel() {
  const { t, locale } = useI18n();
  return React.useCallback(
    (key: string, vars?: Record<string, string | number>): string => {
      const value = t(key);
      // المفتاح موجود في الكتالوغ؟ نستعمله (بعد استبدال المتغيّرات) — وإلا الاحتياطي
      const template = value !== key ? value : FALLBACK_TEXT[key]?.[locale === 'en' ? 'en' : 'ar'];
      if (!template) return key;
      if (!vars) return template;
      return template.replace(/\{(\w+)\}/g, (match, name: string) =>
        vars[name] !== undefined ? String(vars[name]) : match,
      );
    },
    [t, locale],
  );
}

/** قناع الأرقام — النص الوحيد الذي يُعرض فعلياً عند الإخفاء */
const MASK = '••••';

/** الشرائح التي تُعرض فعلاً (لا نُغرق البطاقة بكل العملات) */
const MAX_CHIPS = 3;

/**
 * بطاقة الرصيد الملكية.
 * `compact` يقلّص الحشو وحجم الرقم فقط (استخدام اختياري داخل الشاشات المزدحمة).
 */
export function RoyalBalanceCard({ compact = false }: { compact?: boolean }) {
  /**
   * 🔒 v3.9.3 — `profileCount` أُضيف كاعتماد: حذف مساحة غير نشِطة لا يغيّر `db`
   * (نطاق المساحة النشِطة كما هو)، فكانت البطاقة تُبقي «٢ مساحة» وملخّص ثروة
   * المستخدم من قراءة قديمة. تغيّر العدد يُعيد القراءة الآن (لقطات en-phone-dark
   * 169–170: الهيدر يقول «٢ مساحة» بعد حذف مساحة).
   */
  const { db, updateSettings, profileCount } = useStore();
  const label = useFallbackLabel();
  /**
   * 💰 ملخّص ثروة **المستخدم** عبر كل مساحاته + صافي ديونه (v3.9.1).
   * يُقرأ بلا تبديل النطاق العام، ويُعاد حسابه عند أي تغيير في المخزون.
   */
  const [userWealth, setUserWealth] = React.useState<UserWealthSummary | null>(null);
  React.useEffect(() => {
    let alive = true;
    void loadUserWealth()
      .then((summary) => {
        if (alive) setUserWealth(summary);
      })
      .catch(() => {
        // قراءة فاشلة: تبقى البطاقة تعرض رصيد المساحة الحالية كما هي
      });
    return () => {
      alive = false;
    };
  }, [db, profileCount]);
  const theme = useTheme();

  /**
   * v3.8.1 theme-aware card tokens. Light mode uses the dedicated Royal Ivory
   * `lightColors.balance*` tokens; every dark fallback below is the exact token
   * this card rendered with before v3.8.1, so the dark appearance is unchanged.
   */
  const isLight = theme.name === 'light';
  const cardGradient = isLight ? lightColors.balanceGradient : gradients.balance;
  const cardEdgeColor = isLight ? lightColors.balanceBorder : palette.gold[500];
  // Clear 1.5dp gold frame in light mode; the dark card keeps its 1dp gold edge.
  const cardEdgeWidth = isLight ? 1.5 : components.balanceCard.borderWidth;
  const headerText = isLight ? lightColors.onBalance : colors.onHeader;
  const headerTextSub = isLight ? lightColors.onBalanceSub : colors.onHeaderMuted;
  const chipSurface = isLight ? lightColors.balanceChip : colors.headerCard;
  const chipEdge = isLight ? lightColors.balanceChipBorder : colors.headerCardAlt;
  const accentText = isLight ? lightColors.onBalanceAccent : colors.gold;
  // Net profit colors: a deeper green reads on the ivory gradient (the shared
  // light income #0F7A49 measures 4.46 on the middle stop); dark stays exact.
  const netPositive = isLight ? lightColors.onBalanceIncome : colors.income;
  const netNegative = isLight ? lightColors.expense : colors.expense;
  // Eye toggle control: frosted sand in light, the same translucent gold in dark.
  const eyeSurface = theme.goldSoft;
  const eyeEdge = isLight ? lightColors.goldBorder : colors.goldBorder;
  // الاتجاه من العقد وحده: `rowStyle` للصفوف و`textStyle` للنصوص — لا `direction` ثابت
  const { rowStyle, textStyle } = useAppLayout();
  // المحاذاة واتجاه الكتابة من `textStyle` (لغة التطبيق) — لا حرف اتجاه ثابت
  const alignText = textStyle.textAlign;
  const writingDirection = textStyle.writingDirection;
  const { width } = useWindowDimensions();

  const isTablet = width >= breakpoints.mediumMin;
  const typeScale = getTypeScale(width);
  const contentMaxWidth = getContentMaxWidth(width);

  /** وضع الإخفاء الفعلي — يُقرأ مباشرة من المتجر فيعمل به حتى لو كان مفعّلاً قبل الإقلاع */
  const hidden = db.settings.hideAmounts === true;

  // الإجمالي يُحسب مرة واحدة لكل تغيير في القاعدة (useMemo يمنع جمع BigInt كل تصيير)
  const wealth = React.useMemo(() => summarizeWealth(db), [db]);
  const month = React.useMemo(() => monthTotals(db, monthKey(new Date())), [db]);
  /**
   * 🔢 v3.9.2: العدد الحقيقي للحسابات النشطة — لا صفوف البذرة غير المستعملة.
   * تثبيت جديد لا حركات فيه ⇒ «٠ حساب» بدل «٢ حساب» الكاذبة (منطق
   * `countActiveAccounts` النقي في `src/lib/account-count.ts`).
   */
  const activeAccounts = countActiveAccounts(db);

  const pad = compact ? spacing[4] : isTablet ? components.card.paddingTablet : components.card.paddingPhone;
  // نصف قطر بطاقة الرصيد من رموز التصميم (22dp) — والوضع المضغوط يستخدم بطاقة عادية
  const cardRadius = compact ? radius.card : components.balanceCard.radius;
  // الحد الأدنى للارتفاع يمنع «قفزة» البطاقة إذا كانت كل الأرصدة صفراً
  const minHeight = compact
    ? undefined
    : isTablet
      ? components.balanceCard.minimumHeightTablet
      : components.balanceCard.minimumHeightPhone;
  const amountSize = compact ? typeScale.h2.fontSize : typeScale.balance.fontSize;
  /**
   * صافي الشهر يأتي من `monthTotals` بالليرة (أصغر وحدة). نعرضه بعملة البطاقة
   * الأساس: تحويل واحد بـBigInt بدل عرض رقمٍ ليريّ بجانب عملة أخرى.
   */
  const netSyp = bigFromMinor(month.income - month.expense);
  const netMinor =
    wealth.primaryCurrency === 'SYP'
      ? bigToSafeNumber(netSyp)
      : bigToSafeNumber(fromSypBig(netSyp, wealth.primaryCurrency, db.settings) ?? netSyp);

  return (
    <View
      style={{
        width: '100%',
        maxWidth: contentMaxWidth > 0 ? contentMaxWidth : undefined,
        alignSelf: 'center',
      }}
    >
      <LinearGradient
        colors={cardGradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          {
            borderRadius: cardRadius,
            padding: pad,
            gap: spacing[2],
            minHeight,
            justifyContent: 'center',
            overflow: 'hidden',
            borderWidth: cardEdgeWidth,
            // v3.8.1: light mode gets the clear #C9A449 gold frame at 1.5dp;
            // dark keeps the previous #D4AF37 1dp edge exactly.
            borderColor: cardEdgeColor,
          },
          cardShadow(theme),
        ]}
      >
        {/* لمعة ذهبية داخلية علوية (≤ ١٣٪ شفافية) — لا تغطّي النص ولا تُحرّك الأرقام.
            v3.8.1: dark mode only — the Royal Ivory card stays pure gradient so its
            documented contrast ratios hold against every stop. */}
        {isLight ? null : (
          <LinearGradient
            colors={gradients.balanceHighlight}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: '46%',
            }}
          />
        )}

        {/* الترويسة: العنوان + عدد الحسابات + زر العين */}
        <View style={{ ...rowStyle, alignItems: 'center', gap: spacing[2] }}>
          <Text
            style={{
              // v3.8.1: light mode reads on the ivory card, dark keeps onHeaderMuted
              color: headerTextSub,
              fontSize: typeScale.label.fontSize,
              fontWeight: '800',
              flex: 1,
              textAlign: alignText,
              writingDirection,
            }}
            maxFontSizeMultiplier={1.4}
          >
            {label('home.wealth.currentSpace')}
          </Text>

          <View
            style={{
              paddingHorizontal: spacing[2] + 2,
              paddingVertical: 4,
              borderRadius: radius.pill,
              backgroundColor: chipSurface,
            }}
          >
            <Text
              style={{
                color: headerText,
                fontSize: 10.5,
                fontWeight: '800',
                textAlign: alignText,
                writingDirection,
              }}
              maxFontSizeMultiplier={1.3}
            >
              {label('home.accountsCount', { n: isolateBidi(String(activeAccounts)) })}
            </Text>
          </View>

          {/*
            زر العين: هدف لمس最小值 48dp (touch.min)، ودور «button»، وحالة
            «selected» = الإخفاء مفعّل. التسمية تصف الإجراء ولا تحمل أي رقم.
          */}
          <Pressable
            onPress={() => updateSettings({ hideAmounts: !hidden })}
            accessibilityRole="button"
            accessibilityState={{ selected: hidden }}
            accessibilityLabel={hidden ? label('home.amounts.show') : label('home.amounts.hide')}
            hitSlop={4}
            style={({ pressed }) => ({
              width: touch.min,
              height: touch.min,
              borderRadius: radius.pill,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: eyeSurface,
              borderWidth: 1,
              borderColor: eyeEdge,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            {/* الأيقونة تعكس الحالة لا الإجراء؛ القارئ يعتمد على التسمية */}
            <Text style={{ fontSize: 19, textAlign: 'center', writingDirection }} maxFontSizeMultiplier={1.2}>
              {hidden ? '🙈' : '👁️'}
            </Text>
          </Pressable>
        </View>

        {/*
          كتلة الأرقام. عند الإخفاء تُعزل بالكامل عن شجرة الوصول:
          لا `accessible` ولا `accessibilityLabel` ولا `accessibilityValue` تحمل رقماً،
          و`no-hide-descendants` يمنع حتى قراءة النص الزخرفي.
        */}
        <View
          accessible={false}
          accessibilityElementsHidden={hidden}
          importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
          style={{ gap: 2 }}
        >
          <Text
            style={{
              // v3.8.1: light mode primary figure is dark emerald on ivory (#0B1914)
              color: headerText,
              fontSize: amountSize,
              lineHeight: Math.round(amountSize * 1.22),
              fontWeight: '900',
              textAlign: alignText,
              writingDirection,
              fontVariant: ['tabular-nums'],
            }}
            numberOfLines={1}
            adjustsFontSizeToFit
            maxFontSizeMultiplier={MONEY_MAX_SCALE}
          >
            {hidden
              ? MASK
              : isolateBidi(formatMoney(wealth.primaryMinor, wealth.primaryCurrency))}
          </Text>

          <Text
            style={{
              color: headerTextSub,
              fontSize: typeScale.body.fontSize - 1,
              fontWeight: '700',
              textAlign: alignText,
              writingDirection,
              fontVariant: ['tabular-nums'],
            }}
            numberOfLines={1}
            maxFontSizeMultiplier={1.4}
          >
            {hidden
              ? MASK
              : `≈ ${isolateBidi(
                  formatMoney(wealth.secondaryMinor, wealth.secondaryCurrency),
                )}`}
          </Text>
        </View>

        {/* صافي الشهر: الرمز + اللون + التسمية (لا يُنقل المعنى باللون وحده) */}
        <View style={{ ...rowStyle, alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <Text
            style={{
              color: headerTextSub,
              fontSize: typeScale.caption.fontSize,
              fontWeight: '700',
              textAlign: alignText,
              writingDirection,
            }}
            maxFontSizeMultiplier={1.4}
          >
            {label('reports.net')}
          </Text>
          <Text
            style={{
              // v3.8.1: light mode uses the deeper income green that reads on ivory
              color: netMinor >= 0 ? netPositive : netNegative,
              fontSize: typeScale.caption.fontSize,
              fontWeight: '900',
              textAlign: alignText,
              writingDirection,
              fontVariant: ['tabular-nums'],
            }}
            numberOfLines={1}
            maxFontSizeMultiplier={1.4}
          >
            {hidden
              ? MASK
              : isolateBidi(
                  `${netMinor > 0 ? '+' : ''}${formatMoney(netMinor, wealth.primaryCurrency)}`,
                )}
          </Text>
        </View>

        {/*
          💰 v3.9.1: «إجمالي ثروة المستخدم» = أرصدة كل مساحاته + صافي ديونه **مرة واحدة**.
          يُعرض في كتلة منفصلة أسفل رصيد المساحة الحالية (المسجّل في أعلى البطاقة)
          ليُرى الفرق بوضوح: الأول للمحفظة الحالية، والثاني للمستخدم كله.
        */}
        {userWealth ? (
          <View
            accessible={false}
            accessibilityElementsHidden={hidden}
            importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
            style={{
              gap: 3,
              marginTop: spacing[2],
              paddingTop: spacing[2],
              borderTopWidth: 1,
              borderTopColor: isLight ? lightColors.goldBorder : colors.headerCardAlt,
            }}
          >
            <View style={{ ...rowStyle, alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <Text
                style={{
                  color: headerTextSub,
                  fontSize: typeScale.caption.fontSize,
                  fontWeight: '800',
                  textAlign: alignText,
                  writingDirection,
                }}
                maxFontSizeMultiplier={1.4}
              >
                {label('home.wealth.userTotal')}
              </Text>
              <Text
                style={{
                  color: accentText,
                  fontSize: 9.5,
                  fontWeight: '800',
                  textAlign: alignText,
                  writingDirection,
                }}
                maxFontSizeMultiplier={1.3}
              >
                {label('home.wealth.spacesCount', { n: userWealth.spaces.length })}
              </Text>
            </View>
            <Text
              style={{
                color: headerText,
                fontSize: Math.max(16, typeScale.h2.fontSize - 4),
                fontWeight: '900',
                textAlign: alignText,
                writingDirection,
                fontVariant: ['tabular-nums'],
              }}
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.4}
            >
              {hidden
                ? MASK
                : isolateBidi(
                    formatMoney(
                      fromSypMinor(userWealth.totalSyp, wealth.primaryCurrency, db.settings),
                      wealth.primaryCurrency,
                    ),
                  )}
            </Text>
            <Text
              style={{
                color: headerTextSub,
                fontSize: typeScale.caption.fontSize,
                fontWeight: '700',
                textAlign: alignText,
                writingDirection,
                fontVariant: ['tabular-nums'],
              }}
              numberOfLines={1}
              maxFontSizeMultiplier={1.4}
            >
              {label('home.wealth.debtsNet')}
              {': '}
              {hidden
                ? MASK
                : isolateBidi(
                    `${userWealth.debtsNetSyp > 0 ? '+' : ''}${formatMoney(
                      fromSypMinor(userWealth.debtsNetSyp, wealth.primaryCurrency, db.settings),
                      wealth.primaryCurrency,
                    )}`,
                  )}
            </Text>
            <Text
              style={{
                color: accentText,
                fontSize: 9.5,
                fontWeight: '700',
                textAlign: alignText,
                writingDirection,
              }}
              maxFontSizeMultiplier={1.3}
            >
              {label('home.wealth.debtsOnce')}
            </Text>
          </View>
        ) : null}

        {/* شريط العملات: شرائح صغيرة تعرض رصيد كل عملة ونصيبها */}
        {wealth.rows.length > 0 ? (
          <View
            style={{
              ...rowStyle,
              gap: spacing[2],
              marginTop: spacing[2],
              flexWrap: 'wrap',
            }}
          >
            {wealth.rows.slice(0, MAX_CHIPS).map((row) => {
              const short = CURRENCIES[row.code].short;
              return (
                <View
                  key={row.code}
                  accessible={false}
                  accessibilityElementsHidden={hidden}
                  importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
                  style={{
                    ...rowStyle,
                    alignItems: 'center',
                    gap: 6,
                    paddingHorizontal: spacing[2],
                    paddingVertical: 5,
                    borderRadius: radius.pill,
                    backgroundColor: chipSurface,
                    borderWidth: 1,
                    borderColor: chipEdge,
                  }}
                >
                  <Text
                    style={{
                      color: headerTextSub,
                      fontSize: 10,
                      fontWeight: '900',
                      textAlign: alignText,
                      writingDirection,
                    }}
                    maxFontSizeMultiplier={1.3}
                  >
                    {isolateBidi(short)}
                  </Text>
                  <Text
                    style={{
                      color: headerText,
                      fontSize: 10.5,
                      fontWeight: '800',
                      textAlign: alignText,
                      writingDirection,
                      fontVariant: ['tabular-nums'],
                    }}
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.3}
                  >
                    {hidden
                      ? MASK
                      : isolateBidi(formatMoney(row.nativeMinor, row.code))}
                  </Text>
                  {row.sharePct !== null && !hidden ? (
                    <Text
                      style={{
                        color: accentText,
                        fontSize: 9.5,
                        fontWeight: '800',
                        textAlign: alignText,
                        writingDirection,
                      }}
                      maxFontSizeMultiplier={1.3}
                    >
                      {isolateBidi(`${row.sharePct}%`)}
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : null}

        {/*
          سطرا السوق: أسعار صرف عامة لا أرصدة شخصية، لذا تبقى ظاهرة عند الإخفاء
          (نفس سلوك البطاقة السابقة). معزولة اتجاهياً كي لا ينقلب ترتيبها.
        */}
        <View style={{ ...rowStyle, gap: spacing[2], marginTop: spacing[2], flexWrap: 'wrap' }}>
          {(() => {
            const market = rateQuote(db.settings, 'USD');
            return (
              <View
                style={{
                  paddingHorizontal: spacing[2] + 2,
                  paddingVertical: 5,
                  borderRadius: radius.pill,
                  backgroundColor: chipSurface,
                }}
              >
                <Text
                  style={{
                    color: headerText,
                    fontSize: 10.5,
                    fontWeight: '700',
                    textAlign: alignText,
                    writingDirection,
                  }}
                  maxFontSizeMultiplier={1.3}
                >
                  {label('home.marketBuy', {
                    buy: market.buy ? isolateBidi(String(market.buy)) : '—',
                    sell: market.sell ? isolateBidi(String(market.sell)) : '—',
                  })}
                </Text>
              </View>
            );
          })()}
          <View
            style={{
              paddingHorizontal: spacing[2] + 2,
              paddingVertical: 5,
              borderRadius: radius.pill,
              backgroundColor: chipSurface,
            }}
          >
            <Text
              style={{
                color: headerText,
                fontSize: 10.5,
                fontWeight: '700',
                textAlign: alignText,
                writingDirection,
              }}
              maxFontSizeMultiplier={1.3}
            >
              {label('home.official', {
                buy: rateQuote(db.settings, 'USD', 'official').buy
                  ? isolateBidi(String(rateQuote(db.settings, 'USD', 'official').buy))
                  : '—',
              })}
            </Text>
          </View>
        </View>
      </LinearGradient>
    </View>
  );
}

export default RoyalBalanceCard;
