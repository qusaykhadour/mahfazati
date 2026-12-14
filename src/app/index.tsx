import React from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { TabBar } from '../components/TabBar';
import { ResponsiveNavigation } from '../components/ResponsiveNavigation';
import { BrandLogo } from '../components/BrandLogo';
import {
  Card,
  Divider,
  Empty,
  Screen,
  SectionTitle,
  cardShadow,
  radius,
  useAppLayout,
  useTheme,
} from '../components/ui';
import { RateCard } from '../components/RateCard';
import { RoyalBalanceCard } from '../components/RoyalBalanceCard';
import { QuickTemplatesBar } from '../components/QuickTemplatesBar';
import { CollapsibleSection } from '../components/CollapsibleSection';
import { getContentMaxWidth } from '../theme/design-tokens';
import { budgetRows } from '../lib/selectors';
import { recurringDue } from '../lib/recurring';
import { debtsDueSoon, nettingPairs } from '../lib/netting';
import { currencyExposure, fxSensitivity } from '../lib/exposure';
import { formatMoney, formatNumber, fromSypMinor } from '../lib/money';
import { isolateBidi } from '../lib/rtl';
import { resumePendingShortcutRoute } from '../lib/pending-route';
import {
  accountById,
  categoryById,
  groupByDay,
  monthKey,
  monthTotals,
} from '../lib/selectors';
import type { Tx } from '../lib/types';
import { useStore } from '../lib/store';
import { bootTarget } from '../lib/boot';
import { useI18n } from '../lib/i18n';
import { isUntouchedDefault, localizeDefaultName } from '../lib/default-names';
import { listProfiles, getActiveProfileId, getActiveUser } from '../lib/profiles';

/**
 * اسم معروض لحساب/تصنيف افتراضي: يُترجم فقط إن لم يعدّله المستخدم.
 * المنطق كله في `src/lib/default-names.ts` — هنا استدعاء فقط، بلا نسخ.
 */
function shownName(id: string, storedName: string, locale: string): string {
  return isUntouchedDefault(id, storedName)
    ? localizeDefaultName(id, storedName, locale)
    : storedName;
}

/**
 * رابط إجرائي صغير على شكل قرص واضح (إطار + خلفية من الثيم).
 * الهدف اللمسي ≥ 40dp، والدور «زر» — لا نص عائم بلا حدود في الوضع الفاتح.
 */
function LinkPill({
  label,
  color,
  bg,
  onPress,
}: {
  label: string;
  color: string;
  bg: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { textStyle } = useAppLayout();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        // 🎯 v3.9.2: هدف لمس 48dp (كان 40) حسب معيار Google Play
        minHeight: 48,
        minWidth: 48,
        justifyContent: 'center',
        paddingVertical: 9,
        paddingHorizontal: 12,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: theme.cardBorder ?? theme.border,
        backgroundColor: bg,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text
        style={[
          textStyle,
          { color, fontSize: 12, fontWeight: '800', textAlign: 'center' },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function TxRow({ tx, onPress }: { tx: Tx; onPress: () => void }) {
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const alignText = textStyle.textAlign;
  const writingDirection = textStyle.writingDirection;
  const db = useStore().db;
  const { t, locale } = useI18n();
  const txHidden = db.settings.hideAmounts === true;
  const category = tx.kind === 'transfer' ? undefined : categoryById(db, tx.categoryId);

  const title =
    tx.kind === 'transfer'
      ? t('home.kind.transfer')
      : category
        ? shownName(category.id, category.name, locale)
        : tx.kind === 'income'
          ? t('home.kind.income')
          : t('home.kind.expense');
  const emoji = tx.kind === 'transfer' ? '🔁' : (category?.emoji ?? '📦');
  const accent =
    tx.kind === 'income' ? theme.income : tx.kind === 'expense' ? theme.expense : theme.transfer;
  const soft =
    tx.kind === 'income'
      ? theme.incomeSoft
      : tx.kind === 'expense'
        ? theme.expenseSoft
        : theme.primarySoft;
  const sign = tx.kind === 'income' ? '+' : tx.kind === 'expense' ? '-' : '';

  /** اسم الحساب المعروض — مترجم إن كان افتراضياً لم يعدّله المستخدم */
  const accountLabel = (accountId?: string): string => {
    const account = accountById(db, accountId);
    return account ? shownName(account.id, account.name, locale) : '—';
  };
  const subtitle =
    tx.kind === 'transfer'
      ? `${accountLabel(tx.accountId)} ← ${accountLabel(tx.toAccountId)}`
      : accountLabel(tx.accountId);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        ...rowStyle,
        alignItems: 'center',
        gap: 11,
        paddingVertical: 9,
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 14,
          backgroundColor: soft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontSize: 18, textAlign: 'center', writingDirection }}>{emoji}</Text>
      </View>
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        <Text
          style={[
            { color: theme.text, fontWeight: '800', fontSize: 14.5 },
            { textAlign: alignText, writingDirection },
          ]}
          numberOfLines={1}
        >
          {title}
        </Text>
        <Text
          style={[
            { color: theme.muted, fontSize: 11.5 },
            { textAlign: alignText, writingDirection },
          ]}
          numberOfLines={1}
        >
          {subtitle}
          {tx.note ? ` · ${tx.note}` : ''}
        </Text>
      </View>
      <Text
        style={{ color: accent, fontWeight: '900', fontSize: 14.5, textAlign: alignText, writingDirection }}
        numberOfLines={1}
      >
        {sign}
        {formatMoney(tx.amount, tx.currency, { hidden: txHidden })}
      </Text>
    </Pressable>
  );
}

function QuickAction({
  emoji,
  label,
  tint,
  soft,
  onPress,
}: {
  emoji: string;
  label: string;
  tint: string;
  soft: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { textStyle } = useAppLayout();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        {
          flex: 1,
          alignItems: 'center',
          gap: 7,
          paddingVertical: 13,
          // 🎯 v3.9.2: هدف لمس لا يقلّ عن 48dp في كل الاتجاهات
          minHeight: 48,
          borderRadius: 18,
          backgroundColor: theme.card,
          borderWidth: 1,
          borderColor: theme.border,
          opacity: pressed ? 0.75 : 1,
        },
        cardShadow(theme),
      ]}
    >
      <View
        style={{
          width: 38,
          height: 38,
          borderRadius: 13,
          backgroundColor: soft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontSize: 17, color: tint, textAlign: 'center', writingDirection: textStyle.writingDirection }}>
          {emoji}
        </Text>
      </View>
      <Text style={[textStyle, { color: theme.text, fontWeight: '800', fontSize: 12.5, textAlign: 'center' }]}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * هل عُرض منتقي المستخدمين/المساحات في هذه الجلسة؟
 * يمنع حلقة التنقل: الإقلاع يوجّه إلى `/profiles` عند وجود أكثر من مساحة،
 * وبعد التبديل تعود الرئيسية فتُوجَّه إليه من جديد بلا نهاية. نعرضه مرة واحدة
 * في الجلسة، وبعدها تبقى الرئيسية هي الوجهة دائماً.
 */
let selectorShownThisSession = false;

export default function HomeScreen() {
  const { rowStyle, textStyle } = useAppLayout();
  const alignText = textStyle.textAlign;
  const writingDirection = textStyle.writingDirection;
  const { t, locale, setLocale } = useI18n();
  const { db, theme, ready, profileCount } = useStore();
  const { width } = useWindowDimensions();
  const hide = db.settings.hideAmounts === true;
  const contentMaxWidth = getContentMaxWidth(width);

  /**
   * 🧩 v3.9.2 — حالة الأقسام القابلة للطيّ في الرئيسية.
   *
   * المصدر الوحيد `settings.homeSectionsCollapsed`؛ والغياب = **مطويّ** (الوضع
   * النظيف المرتّب)، فالمستخدم القديم يفتح الرئيسية مرتبة بلا ترحيل. كل طيّ يُكتب
   * في الإعدادات فوراً، فيبقى كما اختاره المستخدم بعد إعادة التشغيل.
   */
  const { updateSettings, updateSettingsNow } = useStore();
  const collapsedSections = db.settings.homeSectionsCollapsed ?? {};
  const detailsCollapsed = collapsedSections.details !== false;
  const toggleSection = React.useCallback(
    (id: string) => {
      const current = db.settings.homeSectionsCollapsed ?? {};
      updateSettings({ homeSectionsCollapsed: { ...current, [id]: current[id] !== true } });
    },
    [db.settings.homeSectionsCollapsed, updateSettings]
  );

  /**
   * ☀️🌙 v3.9.2 — تبديل المظهر السريع من الرأس.
   *
   * القاعدة: الزر يعرض **الوضع الذي ستنتقل إليه** لا الحالي — في الداكن يظهر ☀️
   * وفي الفاتح يظهر 🌙. الضغط يكتب تفضيلاً صريحاً (`light`/`dark`) في الإعدادات
   * الدائمة **قبل** عودة الوعد (`updateSettingsNow`)، فلو أُغلق التطبيق فوراً
   * يبقى الاختيار محفوظاً ويُرسم به من أول إطار عند الفتح التالي على كل الشاشات
   * والنوافذ (الثيم يُشتق من المخزن وحده).
   */
  const effectiveDark = theme.name === 'dark';
  const toggleTheme = React.useCallback(() => {
    const next = effectiveDark ? 'light' : 'dark';
    void updateSettingsNow({ theme: next }).catch(() => {
      // فشل الكتابة المتزامنة لا يمنع التغيير في الذاكرة: الحفظ التلقائي يتولّاه
      updateSettings({ theme: next });
    });
  }, [effectiveDark, updateSettings, updateSettingsNow]);

  /** 🈯 تبديل اللغة السريع (ع / EN) — يحفظ اللغة والعلم عالمياً في التخزين الدائم */
  const toggleLocale = React.useCallback(() => {
    setLocale(locale === 'ar' ? 'en' : 'ar');
  }, [locale, setLocale]);

  // أول استعمال: توجيه مبكر لشاشة الترحيب — فقط بعد اكتمال التحميل من القرص.
  // نُبعّد فقط عن الرئيسية (onboarding/profiles) ولا نعيد التوجيه إلى '/' أبداً —
  // إعادة التوجيه إلى الرئيسية وهي معروضة هي سبب حلقة التنقل والشاشة السوداء.
  const redirectTarget = React.useMemo(() => {
    const target = bootTarget(db, profileCount);
    if (target === '/profiles' && selectorShownThisSession) return '/';
    return target;
  }, [db, profileCount]);
  /**
   * 🈯 بوابة أول تشغيل (`v3.7.1`): لا تنقّل قبل اختيار اللغة، تماماً كما في
   * `_layout.tsx`. بدون هذا الشرط يوجّه هذا الأثر خلف نافذة اللغة (غير مرئي
   * اليوم لأن النافذة تغطيه) — ومع `languageChosen` في التبعيات يحدث التوجيه
   * مرة واحدة، بعد الاختيار، إلى نفس وجهة `bootTarget`.
   */
  const languageChosen = db.settings.hasChosenLanguage === true;
  React.useEffect(() => {
    if (!ready || !languageChosen || redirectTarget === '/') return;
    if (redirectTarget === '/profiles') selectorShownThisSession = true;
    router.replace(redirectTarget);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, redirectTarget, languageChosen]);

  /**
   * شارة «المستخدم · المساحة» النشِطة — قراءة محلية فقط (بلا أي تعديل على المتجر).
   * تُحدَّث عند كل تركيز للشاشة (العودة من منتقي المساحات) وعند تغيّر عدد المساحات.
   */
  const [identity, setIdentity] = React.useState<{ user: string | null; space: string | null }>({
    user: null,
    space: null,
  });
  useFocusEffect(
    React.useCallback(() => {
      let alive = true;
      Promise.all([getActiveUser(), listProfiles(), getActiveProfileId()])
        .then(([activeUser, profiles, activeId]) => {
          if (!alive) return;
          const active = profiles.find((space) => space.id === activeId) ?? profiles[0];
          setIdentity({ user: activeUser?.name ?? null, space: active?.name ?? null });
        })
        .catch(() => {
          if (alive) setIdentity({ user: null, space: null });
        });
      return () => {
        alive = false;
      };
    }, [ready, profileCount])
  );

  /**
   * استئناف وجهة اختصار أندرويد المعلّقة (إن وجدت) عند كل تركيز للرئيسية.
   * الدالة تأتي من `src/lib/pending-route.ts` (عقد مشترك مع وكيل الاختصارات):
   * هي من يقرّر هل هناك وجهة معلّقة بعد نجاح القفل، ولا ترمي أبداً — لذا يُهمَل
   * الناتج عمداً ولا نُدخل أي حالة إلى هذه الشاشة.
   */
  useFocusEffect(React.useCallback(() => { void resumePendingShortcutRoute(); }, []));

  const identityLabel =
    identity.user && identity.space
      ? `${identity.user} · ${identity.space}`
      : identity.space ?? identity.user;
  const totals = monthTotals(db, monthKey(new Date()));
  const groups = groupByDay([...db.txs].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 80), locale);

  return (
    <ResponsiveNavigation>
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <Screen>
        <View
          style={{
            width: '100%',
            maxWidth: contentMaxWidth > 0 ? contentMaxWidth : undefined,
            alignSelf: 'center',
            // 🧩 v3.9.2: مساحات تنفّس أوسع بين بطاقات الشاشة الرئيسية (كانت 14)
            gap: 16,
          }}
        >
        <View style={[rowStyle, { alignItems: 'center', gap: 11 }]}>
          <View style={{ borderRadius: 15, overflow: 'hidden' }}>
            <BrandLogo size={42} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: theme.text, fontSize: 22, fontWeight: '900', textAlign: alignText, writingDirection }}>
              {t('home.title')}
            </Text>
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection }}>
              {t('home.tagline')}
            </Text>
          </View>
          {/*
            ☀️🌙 v3.9.2 — تبديل المظهر السريع بجانب تبديل اللغة (ع / EN)، وكلاهما
            هدف لمس 48×48 مع تسمية وصول تصف **الإجراء** (الوضع الهدف) لا الحالة.
            الاختيار يُحفظ فوراً في الإعدادات الدائمة ويُطبَّق عالمياً.
          */}
          <Pressable
            onPress={toggleTheme}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={effectiveDark ? t('home.theme.toLight') : t('home.theme.toDark')}
            accessibilityState={{ selected: effectiveDark }}
            style={({ pressed }) => ({
              width: 48,
              height: 48,
              minWidth: 48,
              minHeight: 48,
              borderRadius: 999,
              backgroundColor: theme.card,
              borderWidth: 1,
              borderColor: theme.cardBorder ?? theme.border,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Text style={{ fontSize: 18, textAlign: 'center', writingDirection }}>
              {effectiveDark ? '☀️' : '🌙'}
            </Text>
          </Pressable>
          <Pressable
            onPress={toggleLocale}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={locale === 'ar' ? t('home.lang.toEnglish') : t('home.lang.toArabic')}
            style={({ pressed }) => ({
              width: 48,
              height: 48,
              minWidth: 48,
              minHeight: 48,
              borderRadius: 999,
              backgroundColor: theme.card,
              borderWidth: 1,
              borderColor: theme.cardBorder ?? theme.border,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Text
              style={{
                color: theme.primary,
                fontWeight: '900',
                fontSize: 12.5,
                textAlign: 'center',
                writingDirection: 'ltr',
              }}
            >
              {locale === 'ar' ? 'EN' : 'ع'}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/settings')}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('settings.title')}
            style={{
              // 🎯 v3.9.2: هدف لمس 48dp (كان 40) — ترس الإعدادات أوّل ما يُلمس
              width: 48,
              height: 48,
              borderRadius: 999,
              backgroundColor: theme.card,
              borderWidth: 1,
              borderColor: theme.border,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ fontSize: 17, textAlign: 'center', writingDirection }}>⚙️</Text>
          </Pressable>
        </View>

        {/* شارة «المستخدم · المساحة» — نقرة واحدة تفتح مدير المستخدمين والمساحات (القفل بالبصمة هناك) */}
        <View style={{ ...rowStyle, alignItems: 'center' }}>
          <Pressable
            onPress={() => router.push('/profiles')}
            accessibilityRole="button"
            accessibilityLabel={t('home.manageUsers')}
            hitSlop={8}
            style={({ pressed }) => ({
              ...rowStyle,
              alignItems: 'center',
              gap: 7,
              paddingVertical: 7,
              paddingHorizontal: 12,
              // 🎯 v3.9.2: شارة «المستخدم · المساحة» هدف لمس كامل (≥ 48dp)
              minHeight: 48,
              borderRadius: 999,
              backgroundColor: theme.card,
              borderWidth: 1,
              borderColor: theme.border,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Text style={{ fontSize: 12, textAlign: 'center', writingDirection }}>👤</Text>
            <Text
              numberOfLines={1}
              style={{
                color: theme.primary,
                fontWeight: '900',
                fontSize: 12.5,
                maxWidth: 188,
                textAlign: alignText,
                writingDirection,
              }}
            >
              {identityLabel ?? t('profiles.title')}
            </Text>
            <View style={{ width: 1, height: 11, backgroundColor: theme.border }} />
            <Text style={{ color: theme.muted, fontWeight: '700', fontSize: 11, textAlign: alignText, writingDirection }}>
              {t('home.switchSpace')}
            </Text>
            <Text style={{ color: theme.muted, fontSize: 13, fontWeight: '800', textAlign: 'center', writingDirection }}>‹</Text>
          </Pressable>
        </View>

        {/* بطاقة الرصيد الملكية — أول بطاقة تحت الترويسة، وهي مركز الشاشة.
            كل الحساب والجمع بـBigInt داخل المكوّن، وزر العين يقلب hideAmounts. */}
        <RoyalBalanceCard />

        <View style={{ ...rowStyle, gap: 10 }}>
          <QuickAction
            emoji="➖"
            label={t('home.expense')}
            tint={theme.expense}
            soft={theme.expenseSoft}
            onPress={() => router.push({ pathname: '/tx-new', params: { kind: 'expense' } })}
          />
          <QuickAction
            emoji="➕"
            label={t('home.income')}
            tint={theme.income}
            soft={theme.incomeSoft}
            onPress={() => router.push({ pathname: '/tx-new', params: { kind: 'income' } })}
          />
          <QuickAction
            emoji="🔁"
            label={t('home.transfer')}
            tint={theme.transfer}
            soft={theme.primarySoft}
            onPress={() => router.push({ pathname: '/tx-new', params: { kind: 'transfer' } })}
          />
        </View>

        {/* شريط القوالب السريعة: تسجيل الحركة المتكررة بضغطة واحدة */}
        <QuickTemplatesBar />

        <Card style={{ paddingVertical: 14 }}>
          <View style={{ ...rowStyle, alignItems: 'center' }}>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection }}>
                {t('home.monthIncome')}
              </Text>
              <Text style={{ color: theme.income, fontWeight: '900', fontSize: 15, textAlign: alignText, writingDirection }}>
                {formatMoney(totals.income, 'SYP', { hidden: hide })}
              </Text>
              <Text style={{ color: theme.income, fontWeight: '700', fontSize: 12, textAlign: alignText, writingDirection }}>
                {formatMoney(fromSypMinor(totals.income, 'USD', db.settings), 'USD', { hidden: hide })}
              </Text>
            </View>
            <View style={{ width: 1, height: 52, backgroundColor: theme.border }} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection }}>
                {t('home.monthExpense')}
              </Text>
              <Text style={{ color: theme.expense, fontWeight: '900', fontSize: 15, textAlign: alignText, writingDirection }}>
                {formatMoney(totals.expense, 'SYP', { hidden: hide })}
              </Text>
              <Text style={{ color: theme.expense, fontWeight: '700', fontSize: 12, textAlign: alignText, writingDirection }}>
                {formatMoney(fromSypMinor(totals.expense, 'USD', db.settings), 'USD', { hidden: hide })}
              </Text>
            </View>
          </View>
        </Card>

        {/*
          🔔 v3.9.2: تنبيه الديون المستحقة يبقى دائماً في المقدمة (لا يُطوى) لأنه
          أهمّ ما يحتاج نظرة فورية، ثم تأتي الأقسام التحليلية مطويّةً تحته.
        */}
        {debtsDueSoon(db).length > 0 ? (
          <Pressable onPress={() => router.push('/debts')}>
            <Card style={{ paddingVertical: 12, borderWidth: 1, borderColor: theme.expense }}>
              <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
                <Text style={{ fontSize: 16, textAlign: 'center', writingDirection }}>🤝</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13, textAlign: alignText, writingDirection }}>
                    {t('debts.dueTitle')}
                  </Text>
                  <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection }}>
                    {debtsDueSoon(db)
                      .map(({ debt, daysLeft }) => (daysLeft < 0 ? t('debts.overdue', { person: debt.person }) : `${debt.person} · ${t('debts.inDays', { n: daysLeft })}`))
                      .join(' · ')}
                  </Text>
                </View>
                <Text
                  style={{
                    color: theme.primary,
                    fontWeight: '800',
                    fontSize: 16,
                    textAlign: 'center',
                    writingDirection,
                  }}
                >
                  ‹
                </Text>
              </View>
            </Card>
          </Pressable>
        ) : null}

        {/*
          🔒 v3.9.3 — بطاقة الموازنات ظاهرة **دائماً**.
          العطل: كان الشرط `budgetRows(db).length > 0` يخفي البطاقة — وهي الطريق
          الوحيد إلى `/budgets` (لا `router.push('/budgets')` آخر في التطبيق) — فلا
          يستطيع أي مستخدم جديد إنشاء أول موازنة أبداً: ميزة بلا مدخل (رفعته ٤ شخصيات
          في تقرير v3.9.2: ar-tablet-dark، ar-tablet-light، ar-phone-dark، en-phone-dark).
          الآن البطاقة مدخل دائم، وتعرض «أنشئ أول موازنة» عندما لا توجد موازنات.
        */}
        <Pressable onPress={() => router.push('/budgets')}>
            <Card
              style={{
                paddingVertical: 12,
                marginTop: 10,
                borderWidth: 1,
                borderColor: budgetRows(db).some((r) => r.level === 'over')
                  ? theme.expense
                  : budgetRows(db).some((r) => r.level === 'warn')
                    ? theme.transfer
                    : theme.border,
              }}
            >
              <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
                <Text style={{ fontSize: 16, textAlign: 'center', writingDirection }}>🧮</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13, textAlign: alignText, writingDirection }}>
                    {t('budgets.strip')}
                  </Text>
                  <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection }}>
                    {budgetRows(db).length > 0
                      ? t('budgets.stripSummary', {
                          over: budgetRows(db).filter((r) => r.level === 'over').length,
                          warn: budgetRows(db).filter((r) => r.level === 'warn').length,
                        })
                      : t('budgets.createEmpty')}
                  </Text>
                </View>
                <Text
                  style={{
                    color: theme.primary,
                    fontWeight: '800',
                    fontSize: 16,
                    textAlign: 'center',
                    writingDirection,
                  }}
                >
                  ‹
                </Text>
              </View>
            </Card>
          </Pressable>

        {/*
          🧩 v3.9.2 — الأقسام الثانوية (توزيع العملات، صافي الديون، الحركات المتكررة)
          في بطاقة قابلة للطيّ، مطويّة افتراضياً بترويسة واحدة. الاختيار يُحفظ في
          `settings.homeSectionsCollapsed` فلا يختلف ما يراه المستخدم عمّا حُفظ.
        */}
        <CollapsibleSection
          id="details"
          title={t('home.sections.details')}
          icon="🧩"
          summary={t('home.sections.detailsSummary')}
          collapsed={detailsCollapsed}
          onToggle={() => toggleSection('details')}
        >
        {currencyExposure(db).rows.length > 0 ? (
          <Card style={{ marginTop: 10 }}>
            <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13.5, textAlign: alignText, writingDirection }}>
              {t('exposure.title')}
            </Text>
            {currencyExposure(db).rows
              .filter((r) => r.currency !== 'SYP')
              .map((r) => {
                const pct = Math.round(r.share * 100);
                const sens = fxSensitivity(db, r.currency);
                // عزل ثنائي الاتجاه (LRI/PDI): كل جزء رقمي/لاتيني يُغلَّف كي لا يعيد
                // محرّك bidi ترتيبه داخل الجملة العربية. كانت العبارة تظهر مشوّهة
                // بهذا الشكل: «ل.س / 0 ل.س ل.س 0 :±10% USD» بسبب خلط الاتجاهات
                // وتكرار رمز العملة (formatMoney يحمل «ل.س» والقالب يضيفها ثانية).
                const shareText = t('exposure.share', {
                  cur: isolateBidi(r.currency),
                  pct: isolateBidi(String(pct)),
                });
                const impactText = t('exposure.impact', {
                  cur: isolateBidi(r.currency),
                  up: isolateBidi(hide ? '••••' : formatNumber(sens.up, 'SYP')),
                  down: isolateBidi(hide ? '••••' : formatNumber(sens.down, 'SYP')),
                });
                return (
                  <View key={r.currency} style={{ marginTop: 8 }}>
                    <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText, writingDirection }}>
                      {shareText} · {impactText}
                    </Text>
                    <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.cardAlt, marginTop: 4, overflow: 'hidden' }}>
                      <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.gold, width: `${Math.max(2, pct)}%` }} />
                    </View>
                  </View>
                );
              })}
            <Text style={{ color: theme.muted, fontSize: 11, marginTop: 8, textAlign: alignText, writingDirection }}>
              {t('exposure.total', {
                amt: isolateBidi(
                  formatMoney(currencyExposure(db).totalSypMinor, 'SYP', {
                    hidden: db.settings.hideAmounts === true,
                  }),
                ),
              })}
            </Text>
          </Card>
        ) : null}

        {nettingPairs(db).length > 0 ? (
          <Pressable onPress={() => router.push('/debts')}>
            <Card style={{ paddingVertical: 12, marginTop: 10 }}>
              <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
                <Text style={{ fontSize: 16, textAlign: 'center', writingDirection }}>⚖️</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13, textAlign: alignText, writingDirection }}>
                    {t('netting.title')}
                  </Text>
                  <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection }}>
                    {nettingPairs(db)
                      .slice(0, 3)
                      .map(({ person, netSypMinor }) =>
                        netSypMinor > 0
                          ? `${person}: +${formatMoney(netSypMinor, 'SYP', { hidden: db.settings.hideAmounts === true })}`
                          : `${person}: ${formatMoney(netSypMinor, 'SYP', { hidden: db.settings.hideAmounts === true })}`,
                      )
                      .join(' · ')}
                  </Text>
                </View>
                <Text
                  style={{
                    color: theme.primary,
                    fontWeight: '800',
                    fontSize: 16,
                    textAlign: 'center',
                    writingDirection,
                  }}
                >
                  ‹
                </Text>
              </View>
            </Card>
          </Pressable>
        ) : null}

        <Pressable onPress={() => router.push('/recurring')}>
            <Card
              style={{
                paddingVertical: 12,
                marginTop: 10,
                borderWidth: 1,
                borderColor: theme.transfer,
              }}
            >
              <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
                <Text style={{ fontSize: 16, textAlign: 'center', writingDirection }}>🔁</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13, textAlign: alignText, writingDirection }}>
                    {recurringDue(db).length > 0 ? t('recurring.dueTitle') : t('recurring.title')}
                  </Text>
                  <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection }}>
                    {recurringDue(db).length > 0
                      ? recurringDue(db)
                          .map((r) => r.name)
                          .join(' · ')
                      : t('recurring.manageHint')}
                  </Text>
                </View>
                <Text
                  style={{
                    color: theme.primary,
                    fontWeight: '800',
                    fontSize: 16,
                    textAlign: 'center',
                    writingDirection,
                  }}
                >
                  ‹
                </Text>
              </View>
            </Card>
          </Pressable>

        </CollapsibleSection>

        <SectionTitle
          right={
            <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
              {/* إجراءان نصّيان صغيران — أقراص واضحة بإطار وخلفية بدل نص عائم */}
              <LinkPill
                label={t('txList.open')}
                color={theme.text}
                bg={theme.cardAlt}
                onPress={() => router.push('/transactions')}
              />
              <LinkPill
                label={t('home.reportsLink')}
                color={theme.primary}
                bg={theme.card}
                onPress={() => router.push('/reports')}
              />
            </View>
          }
        >
          {t('home.recentTxs')}
        </SectionTitle>

        {groups.length === 0 ? (
          <Card>
            <Empty
              emoji="🧾"
              text={t('home.noTxs')}
              hint={t('home.noTxsHint')}
            />
          </Card>
        ) : (
          groups.map((group) => (
            <Card key={group.day} style={{ paddingVertical: 8, paddingHorizontal: 14 }}>
              <Text
                style={{
                  color: theme.muted,
                  fontSize: 11.5,
                  fontWeight: '800',
                  textAlign: alignText, writingDirection,
                  paddingVertical: 4,
                }}
              >
                {group.label}
              </Text>
              {group.txs.map((tx, index) => (
                <View key={tx.id}>
                  {index > 0 ? <Divider /> : null}
                  <TxRow
                    tx={tx}
                    onPress={() => router.push({ pathname: '/tx-edit', params: { id: tx.id } })}
                  />
                </View>
              ))}
            </Card>
          ))
        )}

        {/* بطاقة أسعار الصرف — آخر الشاشة بعد «آخر الحركات»: وظيفة مساندة لا تزاحم
            بطاقة الرصيد ولا إجراءاتها. مطويّة افتراضياً، والاختيار يُحفظ في الإعدادات. */}
        <RateCard />

        <View style={{ alignItems: 'center', gap: 4, marginTop: 6 }}>
          <BrandLogo size={22} />
          <Text style={[textStyle, { color: theme.muted, fontSize: 10.5, textAlign: 'center' }]}>
            {t('home.footer')}
          </Text>
        </View>
        </View>
      </Screen>
      <TabBar />
      </View>
    </ResponsiveNavigation>
  );
}
