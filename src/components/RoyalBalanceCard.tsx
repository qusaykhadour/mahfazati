// src/components/RoyalBalanceCard.tsx
// ============================================================
// بطاقة الرصيد الملكية "Royal Emerald Banking" — مركز الشاشة الرئيسية.
//
// المبادئ:
//  - تدرّج زمردي داكن مع حدّ زمردي منخفض الشفافية؛ لا لمعة ذهبية تغطي السطح.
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
// v3.9.3 — الهوية المزدوجة المعتمدة من المالك (كل قيمة من `design-tokens.ts`):
//  - الفاتح (Deep Teal): تدرّج `['#115e59', '#0d9488']` بحدّ
//    `rgba(13,148,136,0.28)` ونصّ أبيض.
//  - الداكن (Royal Sapphire): تدرّج `['#172554', '#0f172a']` بحدّ
//    `rgba(96,165,250,0.30)` ونصّ `#f8fafc`.
//  - لا رقم لون يدوي واحد هنا: `lightColors.balance*` أو `colors.balance*`.
//  - Net profit uses `moneyText(..., { sign: true })` so positive values show
//    an explicit "+", matching the reports comparison section formatting.
// ============================================================

import React from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { MoneyText, cardShadow, useAppLayout, useTheme } from './ui';
import { accountBalance } from '../lib/selectors';
import { minorFactor, rateQuote } from '../lib/money';
import { countActiveAccounts } from '../lib/account-count';
import { isolateBidi } from '../lib/rtl';
import {
  MONEY_MAX_SCALE,
  breakpoints,
  colors,
  components,
  getContentMaxWidth,
  getTypeScale,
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
  const { db, updateSettings } = useStore();
  const label = useFallbackLabel();
  const theme = useTheme();

  /**
   * 🎨 v3.9.3 — كل ألوان البطاقة من مخطط الوضع النشِط وحده:
   * `lightColors.balance*` في الفاتح و`colors.balance*` في الداكن.
   */
  const isLight = theme.name === 'light';
  const balance = isLight ? lightColors : colors;
  const cardGradient = balance.balanceGradient as readonly [string, string, ...string[]];
  const cardEdgeColor = balance.balanceBorder;
  const cardEdgeWidth = components.balanceCard.borderWidth;
  const headerText = balance.onBalance;
  const headerTextSub = balance.onBalanceSub;
  const chipSurface = balance.balanceChip;
  const chipEdge = balance.balanceChipBorder;
  const accentText = balance.onBalanceAccent;
  // Net profit colors: a deeper green reads on the ivory gradient (the shared
  // light income #0F7A49 measures 4.46 on the middle stop); dark stays exact.
  // 🔷 4B-3: سطر «الصافي» أُزيل من البطاقة (كان يكرّر الرصيد الرئيسي بالعملة
  // نفسها ثلاث مرات)، فلم يبقَ إلا الرصيد الكبير + المعادل بالدولار + شريط الأسعار.
  // Eye toggle control: نفس شريحة العملة (سطح/حدّ من مخطط البطاقة).
  const eyeSurface = balance.balanceChip;
  const eyeEdge = balance.balanceChipBorder;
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
  /**
   * 🔢 v3.9.2: العدد الحقيقي للحسابات النشطة — لا صفوف البذرة غير المستعملة.
   * تثبيت جديد لا حركات فيه ⇒ «٠ حساب» بدل «٢ حساب» الكاذبة (منطق
   * `countActiveAccounts` النقي في `src/lib/account-count.ts`).
   */
  const activeAccounts = countActiveAccounts(db);

  /**
   * 🔷 Phase 4B-3 — شرائح العملات بلا تكرار: تُستبعد الشريحة التي تساوي رصيد
   * البطاقة الرئيسي حرفياً (الحالة الشائعة: مساحة كلها بالليرة)، فكانت تُطبع
   * «0 ل.س» ثلاث مرات (الرصيد + سطر الصافي المحذوف + شريحة الليرة). المعلومات
   * المفيدة — العملات الأخرى ونصيبها — تبقى كما هي.
   */
  const currencyChips = wealth.rows
    .filter(
      (row) =>
        !(row.code === wealth.primaryCurrency && row.nativeMinor === wealth.primaryMinor)
    )
    .slice(0, MAX_CHIPS);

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
            // Light mode keeps its gold frame; dark mode uses the specified emerald border.
            borderColor: cardEdgeColor,
          },
          cardShadow(theme),
        ]}
      >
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
          {/*
            🔷 Phase 4B-3 — الرصيد الرئيسي صار `MoneyText` (رقمٌ في `<Text>`
            ورمزٌ في `<Text>` آخر داخل صفّ `row-reverse`)، فالرسم «0 ل.س» مضمون
            بالفيزياء في Chrome، ولا يُطبع سطر «الصافي» المكرر بعد الآن.
            عند الإخفاء يُرسم القناع وحده (بلا رمز عملة).
          */}
          {hidden ? (
            <Text
              style={{
                color: headerText,
                fontSize: amountSize,
                lineHeight: Math.round(amountSize * 1.22),
                fontWeight: '900',
                textAlign: alignText,
                writingDirection,
              }}
              numberOfLines={1}
              maxFontSizeMultiplier={MONEY_MAX_SCALE}
            >
              {MASK}
            </Text>
          ) : (
            <MoneyText
              amount={wealth.primaryMinor}
              currency={wealth.primaryCurrency}
              color={headerText}
              fitNumber
              textStyle={{
                fontSize: amountSize,
                lineHeight: Math.round(amountSize * 1.22),
                fontWeight: '900',
              }}
            />
          )}

          {hidden ? (
            <Text
              style={{
                color: headerTextSub,
                fontSize: typeScale.body.fontSize - 1,
                fontWeight: '700',
                textAlign: alignText,
                writingDirection,
              }}
              numberOfLines={1}
              maxFontSizeMultiplier={1.4}
            >
              {MASK}
            </Text>
          ) : (
            /*
             * «≈» بادئةٌ داخل الكتلة نفسها («≈ $0.00»)، والرمز النقدي يُرسم في
             * الجهة الصحيحة عبر `MoneyText` — لا يعكسه bidi.
             */
            <MoneyText
              amount={wealth.secondaryMinor}
              currency={wealth.secondaryCurrency}
              prefix="≈ "
              color={headerTextSub}
              textStyle={{
                fontSize: typeScale.body.fontSize - 1,
                fontWeight: '700',
              }}
            />
          )}
        </View>

        {/* شريط العملات: شرائح صغيرة تعرض رصيد كل عملة ونصيبها (بلا تكرار الرصيد) */}
        {currencyChips.length > 0 ? (
          <View
            style={{
              ...rowStyle,
              gap: spacing[2],
              marginTop: spacing[2],
              flexWrap: 'wrap',
            }}
          >
            {currencyChips.map((row) => {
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
                  {/*
                    🔷 v4.0.0 — حُذف وسم العملة المستقل (`short`): كان يُطبع «ل.س»
                    ثم يتبعه مبلغ `formatMoney` الذي يحمل «ل.س» ثانية، فتظهر الحبّة
                    «ل.س ل.س 0». `moneyText` وحدها تحمل الرمز مرة واحدة بالاتجاه الصحيح.

                    🔷 Phase 4B-8 — صار `MoneyText` بدل نصّ `moneyText` داخل `<Text>`:
                    الرقم والرمز في كتلتين فيرسمهما Flexbox بترتيبهما الصحيح،
                    بدل الاعتماد على محارف العزل داخل فقرة عربية (كانت تنقلب في Chrome).
                  */}
                  <MoneyText
                    amount={row.nativeMinor}
                    currency={row.code}
                    hidden={hidden}
                    color={headerText}
                    textStyle={{ fontSize: 10.5, fontWeight: '800' }}
                  />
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
