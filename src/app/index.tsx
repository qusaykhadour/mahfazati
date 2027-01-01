import { LinearGradient } from 'expo-linear-gradient';
import { MotionPress, ScreenTransition, StaggerItem } from '../components/JadeMotion';
import { FloatingAddButton } from '../components/FloatingAddButton';
import { HIDDEN_AMOUNT } from '../lib/privacy';
import { actionTiles, elevationFor, jadeHeader, jadeSurfaces } from '../theme/design-tokens';
import { UpdateBanner } from '../components/Updates';
import { UpdateDot } from '../components/ui';
import { useUpdates } from '../lib/update-state';
import { TransactionDetails, useTransactionSelection } from '../components/TransactionDetails';
import { SwipeableTransactionRow } from '../components/SwipeableTransactionRow';
import { isDebtPayment } from '../lib/payment-integrity';
import React from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { Text } from '../components/AppText';
import { router, useFocusEffect } from 'expo-router';
import { BrandLogo } from '../components/BrandLogo';
import { TabBar } from '../components/TabBar';
import { ResponsiveNavigation, useResponsiveLayout } from '../components/ResponsiveNavigation';
import { AppIcon, resolveAppIconName, type AppIconName } from '../components/AppIcon';
import {
  Card,
  Divider,
  MoneyText,
  Screen,
  SectionTitle,
  Btn,
  Empty,
  IconTile,
  useAppLayout,
  useTheme,
} from '../components/ui';
import { RateCard } from '../components/RateCard';
import { NetWorthCard } from '../components/NetWorthCard';
import { RoyalBalanceCard } from '../components/RoyalBalanceCard';
import { QuickTemplatesBar } from '../components/QuickTemplatesBar';
import { CollapsibleSection } from '../components/CollapsibleSection';
import { getContentMaxWidth } from '../theme/design-tokens';
import { recurringDue } from '../lib/recurring';
import { debtsDueSoon, nettingPairs } from '../lib/netting';
import { currencyExposure, fxSensitivity } from '../lib/exposure';
import { convertMinor, currencySymbolOf, formatNumber, moneyText, rateQuote } from '../lib/money';
import { resumePendingShortcutRoute } from '../lib/pending-route';
import { localDayKey, localMonthKey } from '../lib/date-time';
import {
  accountById,
  budgetRows,
  categoryById,
  expensePieBreakdown,
  inMonth,
  monthTotalsWithPricing,
} from '../lib/selectors';
import type { Currency, Tx } from '../lib/types';
import { getRateHistorySpace, rateFreshness } from '../lib/rates';
import { maybeAutoRefreshRates } from '../lib/rates-auto';
import { onboardingAllowedAfterLoad } from '../lib/space-delete';
import { useStore } from '../lib/store';
import { bootTarget } from '../lib/boot';
import { useI18n } from '../lib/i18n';
import { isolateBidi } from '../lib/rtl';
import { localizeLegacyName, isUntouchedDefault, localizeDefaultName } from '../lib/default-names';
import { getActiveUser } from '../lib/profiles';

/**
 * اسم معروض لحساب/تصنيف افتراضي: يُترجم فقط إن لم يعدّله المستخدم.
 * المنطق كله في `src/lib/default-names.ts` — هنا استدعاء فقط، بلا نسخ.
 */
function shownName(id: string, storedName: string, locale: string): string {
  return isUntouchedDefault(id, storedName)
    ? localizeDefaultName(id, storedName, locale)
    : storedName;
}

function TxRow({ tx, onPress }: { tx: Tx; onPress: () => void }) {
  const theme = useTheme();
  const { isRTL, rowStyle, textStyle } = useAppLayout();
  const alignText = textStyle.textAlign;
  const writingDirection = textStyle.writingDirection;
  const store = useStore();
  const db = store.db;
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
  const emoji = tx.kind === 'transfer' ? '⇄' : (category?.emoji ?? '📦');
  const accent =
    txHidden ? theme.muted : tx.kind === 'income' ? theme.income : tx.kind === 'expense' ? theme.expense : theme.transfer;
  /** اسم الحساب المعروض — مترجم إن كان افتراضياً لم يعدّله المستخدم */
  const accountLabel = (accountId?: string): string => {
    const account = accountById(db, accountId);
    return account ? shownName(account.id, account.name, locale) : '—';
  };
  const subtitle =
    tx.kind === 'transfer'
      ? `${accountLabel(tx.accountId)} ${locale==='ar'?'←':'→'} ${accountLabel(tx.toAccountId)}`
      : accountLabel(tx.accountId);

  const swipeEnabled = !isDebtPayment(tx) && !store.ledgerBlocked && store.ready;
  return (
    <SwipeableTransactionRow
      enabled={swipeEnabled}
      rtl={isRTL}
      onEdit={() => router.push({ pathname: '/tx-edit', params: { id: tx.transferGroupId ?? tx.id } })}
      onDelete={() => store.removeTx(tx.id)}
    >
    {(guardPress) => (
    <Pressable
      onPress={guardPress(onPress)}
      style={({ pressed }) => ({
        ...rowStyle,
        alignItems: 'center',
        gap: 10, minHeight: 66,
        paddingVertical: 9,
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <IconTile name={resolveAppIconName(emoji)} tone={txHidden ? 0 : Math.max(0,db.categories.findIndex(c=>c.id===tx.categoryId))} />
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        <Text
          style={[
            { color: theme.text, fontWeight: '600', fontSize: 15 },
            { textAlign: alignText, writingDirection },
          ]}
          numberOfLines={1}
        >
          {title}
        </Text>
        <Text
          style={[
            { color: theme.muted, fontSize: 13 },
            { textAlign: alignText, writingDirection },
          ]}
          numberOfLines={1}
        >
          {subtitle}
            {!txHidden && tx.note ? ` · ${tx.note}` : ''}
        </Text>
      </View>
      {/*
        🔷 Phase 4B-3: الرقم والرمز في `<Text>`ين منفصلين عبر `MoneyText`، والإشارة
        (+ دخل / − مصروف) تُلصق بالرقم داخل كتلته فلا تقفز إلى طرف السطر.
      */}
      <MoneyText
        amount={tx.amount}
        currency={tx.currency}
        hidden={txHidden}
        forceSign={tx.kind === 'income' ? '+' : tx.kind === 'expense' ? '-' : undefined}
        color={accent}
        align="end" fitNumber style={{ maxWidth: '57%' }} textStyle={{ fontWeight: '600', fontSize: 15 }}
      />
    </Pressable>
    )}
    </SwipeableTransactionRow>
  );
}

function QuickAction({ icon, label, kind, onPress }: {
  icon: AppIconName; label: string; kind: keyof typeof actionTiles; onPress: () => void;
}) {
  const theme = useTheme();
  const tile = actionTiles[kind];
  const tint = tile[theme.name];
  return (
    <MotionPress onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={{ flex: 1, alignItems: 'center', gap: 6, paddingVertical: 12, minHeight: 90, borderRadius: 18,
        backgroundColor: theme.card, borderWidth: 1, borderColor: tile.border,
        ...(theme.name === 'light' ? elevationFor(theme.name) : {}) }}>
      <LinearGradient pointerEvents="none" colors={[tile.fill, 'transparent']} start={{ x: 0.1, y: 0 }}
        end={{ x: 1, y: 1.25 }} style={{ position: 'absolute', inset: 0, borderRadius: 17 }} />
      <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: tile.fill,
        alignItems: 'center', justifyContent: 'center' }}>
        <AppIcon name={icon} color={tint} size={20} />
      </View>
      <Text style={{ color: tint, fontWeight: '700', fontSize: 14, textAlign: 'center' }}>{label}</Text>
    </MotionPress>
  );
}

function Insight({ icon, children, route }: {
  icon: AppIconName; children: string; route: '/reports' | '/debts';
}) {
  const theme = useTheme();
  const { rowStyle, textStyle, isRTL } = useAppLayout();
  return (
    <MotionPress accessibilityRole="button" onPress={() => router.push(route)}
      style={[rowStyle, { backgroundColor: jadeSurfaces[theme.name].tint, gap: 10, alignItems: 'center',
        borderColor: jadeSurfaces[theme.name].edge, borderWidth: 1,
        borderRadius: 14, paddingVertical: 11, paddingHorizontal: 12, minHeight: 56 }]}>
      <AppIcon name={icon} color={theme.primary} size={20} />
      <Text style={[textStyle, { flex: 1, color: jadeSurfaces[theme.name].label, fontSize: 14, fontWeight: '500' }]}>{children}</Text>
      <AppIcon name={isRTL ? 'chevron-left' : 'chevron-right'} color={theme.primary} size={16} />
    </MotionPress>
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
  const [detailId, setDetailId] = useTransactionSelection();
  const { isRTL, rowStyle, textStyle } = useAppLayout();
  const alignText = textStyle.textAlign;
  const writingDirection = textStyle.writingDirection;
  const { t, locale, setLocale } = useI18n();
  const { db, theme, ready, profileCount, bootReady } = useStore();
  const { width } = useWindowDimensions();
  const { isMasterDetail } = useResponsiveLayout();
  const hide = db.settings.hideAmounts === true;
  const contentMaxWidth = getContentMaxWidth(width);

  /**
   * 🧩 v3.9.2 — حالة الأقسام القابلة للطيّ في الرئيسية.
   *
   * المصدر الوحيد `settings.homeSectionsCollapsed`؛ والغياب = **مطويّ** (الوضع
   * النظيف المرتّب)، فالمستخدم القديم يفتح الرئيسية مرتبة بلا ترحيل. كل طيّ يُكتب
   * في الإعدادات فوراً، فيبقى كما اختاره المستخدم بعد إعادة التشغيل.
   */
  const { version: updateVersion } = useUpdates();
  const { updateSettings, updateSettingsNow } = useStore();
  const collapsedSections = db.settings.homeSectionsCollapsed ?? {};
  const detailsCollapsed = collapsedSections.details !== false;
  const toggleSection = React.useCallback(
    (id: string) => {
      const current = db.settings.homeSectionsCollapsed ?? {};
      updateSettings({ homeSectionsCollapsed: { ...current, [id]: current[id] === false } });
    },
    [db.settings.homeSectionsCollapsed, updateSettings]
  );

  /**
   * 💱 v4.0.0 / Phase 4B-1 — التحديث التلقائي لأسعار الصرف: **طلب واحد فقط**.
   *
   * كان الحارس `useRef` داخل المكوّن (يُصفَّر مع كل Remount) فتسافر عشرات الطلبات
   * عند التنقّل. الآن القفل **ذاكري على مستوى الوحدة** في `lib/rates-auto.ts`
   * (Singleton Flag + نافذة ٣٠ دقيقة + منع التوازي)، فلا يتبع دورة حياة أي شاشة.
   * الأسعار المحفوظة تُستخدم كما هي عند الفشل، وفشل CORS على الويب يُبتلع بصمت
   * داخل `maybeAutoRefreshRates` (لا رمي ولا تلويث Console).
   */
  const latestRates = React.useRef(db.settings.rates);
  React.useEffect(() => { latestRates.current = db.settings.rates; }, [db.settings.rates]);
  React.useEffect(() => {
    if (!ready) return;
    const requestedSpace = getRateHistorySpace();
    void maybeAutoRefreshRates(db.settings).then((result) => {
      if (!result || requestedSpace !== getRateHistorySpace()) return;
      const currentRates = latestRates.current;
      let nextRates: typeof currentRates | undefined;
      for (const code of result.found) {
        const quote = result.quotes[code];
        if (!quote || currentRates[code]?.parallel !== db.settings.rates[code]?.parallel) continue;
        nextRates ??= { ...currentRates };
        nextRates[code] = {
          parallel: quote,
          official: currentRates[code]?.official ?? { buy: 0, sell: 0, manual: true },
        };
      }
      if (nextRates) updateSettings({ rates: nextRates });
    });
  }, [ready, db.settings, updateSettings]);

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
    /**
     * 🔒 Phase 4B-8 — بوابة «حالة وسطية» قبل أي توجيه إلى الترحيب.
     *
     * العطل الميداني: بعد حذف مساحة فرعية مع بقاء الأولى، قفز التطبيق إلى
     * `/onboarding`. الشاشة الرئيسية تبقى مركّبة تحت شاشة المساحات، فإذا قرأت
     * مخزوناً افتراضياً لحظياً (`welcomed: false` من نطاق لم يُحمَّل بعد) بينما
     * `bootReady` لم يستقرّ بعد، رأى هذا الأثر وجهة الترحيب ونفّذها.
     *
     * `onboardingAllowedAfterLoad` تجمع الشرطين معاً: اكتمال التحميل (`bootReady`)
     * **و** عدم بقاء أي مساحة. فبقاء مساحة واحدة — حتى مع بيانات محلية قديمة
     * تحمل `welcomed: false` — لا يوجّه إلى الترحيب في أي لحظة.
     */
    if (!onboardingAllowedAfterLoad(db.settings.welcomed === true, profileCount, bootReady)) {
      return '/';
    }
    const target = bootTarget(db, profileCount);
    if (target === '/profiles' && selectorShownThisSession) return '/';
    return target;
  }, [db, profileCount, bootReady]);
  /**
   * 🈯 بوابة أول تشغيل (`v3.7.1`): لا تنقّل قبل اختيار اللغة، تماماً كما في
   * `_layout.tsx`. بدون هذا الشرط يوجّه هذا الأثر خلف نافذة اللغة (غير مرئي
   * اليوم لأن النافذة تغطيه) — ومع `languageChosen` في التبعيات يحدث التوجيه
   * مرة واحدة، بعد الاختيار، إلى نفس وجهة `bootTarget`.
   */
  const languageChosen = db.settings.hasChosenLanguage === true;
  React.useEffect(() => {
    if (!ready || !bootReady || !languageChosen || redirectTarget === '/') return;
    if (redirectTarget === '/profiles') selectorShownThisSession = true;
    router.replace(redirectTarget);
  }, [ready, bootReady, redirectTarget, languageChosen]);

  /**
   * شارة «المستخدم · المساحة» النشِطة — قراءة محلية فقط (بلا أي تعديل على المتجر).
   * تُحدَّث عند كل تركيز للشاشة (العودة من منتقي المساحات) وعند تغيّر عدد المساحات.
   */
  const [identity, setIdentity] = React.useState<{user: string | null}>({user:null});
  useFocusEffect(React.useCallback(()=>{
    if (!ready || profileCount < 1) return;
    let alive = true;
    getActiveUser().then(user=>{ if (alive) setIdentity({user:user?.name ?? null}); })
      .catch(()=>{ if (alive) setIdentity({user:null}); });
    return ()=>{alive=false;};
  },[ready,profileCount]));

  /**
   * استئناف وجهة اختصار أندرويد المعلّقة (إن وجدت) عند كل تركيز للرئيسية.
   * الدالة تأتي من `src/lib/pending-route.ts` (عقد مشترك مع وكيل الاختصارات):
   * هي من يقرّر هل هناك وجهة معلّقة بعد نجاح القفل، ولا ترمي أبداً — لذا يُهمَل
   * الناتج عمداً ولا نُدخل أي حالة إلى هذه الشاشة.
   */
  useFocusEffect(React.useCallback(() => { void resumePendingShortcutRoute(); }, []));

  const now = new Date();
  const month = localMonthKey(now);
  const totals = React.useMemo(() => monthTotalsWithPricing(db, month), [db, month]);
  const budgetSummary = React.useMemo(() => {
    if (hide) return null;
    const rows = budgetRows(db, month);
    let over = 0;
    let warn = 0;
    let incomplete = false;
    let hasPriced = false;
    for (const row of rows) {
      if (row.level === 'over') over++;
      if (row.level === 'warn') warn++;
      if (row.isPartialTotal) incomplete = true;
      if (row.spentMinor !== null) hasPriced = true;
    }
    return { count: rows.length, over, warn, incomplete, hasPriced };
  }, [db, month, hide]);
  const hasUsdRate = rateQuote(db.settings, 'USD').buy > 0;
  const monthlyLiveCurrencies = React.useMemo(() => {
    const income = new Set<Currency>(['USD']);
    const expense = new Set<Currency>(['USD']);
    if (!hide) for (const tx of db.txs) {
      // Historical snapshots intentionally never expire; only live rates affect this badge.
      if (tx.kind === 'transfer' || tx.currency === 'SYP' || !tx.amount ||
        (tx.appliedRate && Number.isFinite(tx.appliedRate.buy) && tx.appliedRate.buy > 0) || !inMonth(tx.date, month)) continue;
      (tx.kind === 'income' ? income : expense).add(tx.currency);
    }
    return { income, expense };
  }, [db.txs, hide, month]);
  const rateAgeLabel = (kind: 'income' | 'expense'): string | null => {
    if (hide || !totals[kind]) return null;
    const freshness = rateFreshness(Array.from(monthlyLiveCurrencies[kind], code => rateQuote(db.settings, code)));
    if (!freshness.stale) return null;
    if (freshness.ageHours === null) return locale === 'ar' ? 'عمر سعر الصرف غير معروف' : 'Rate age unknown';
    const hours = isolateBidi(String(freshness.ageHours));
    return locale === 'ar' ? `سعر قديم · ${hours} س` : `Stale rate · ${hours} h`;
  };
  const leading = React.useMemo(() => hide || totals.expense <= 0 ? undefined :
    expensePieBreakdown(db, month)[0], [db, month, hide, totals.expense]);
  const due = hide ? [] : debtsDueSoon(db);
  const exposure = hide ? null : currencyExposure(db);
  const net = totals.income - totals.expense;
  const headerAction = { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' } as const;
  /**
   * 🔷 v4.0.0 / Phase 4A-3 — «أحدث حركات اليوم»: آخر ٤ حركات لليوم الحالي فقط،
   * من الأحدث للأقدم، داخل بطاقة مدمجة واحدة. قائمة التاريخ الكامل صارت في شاشة
   * «الحركات» (تبويب جذري منذ 4A-2)، فالتكرار هنا تشتيت لا فائدة.
   */
  const todayKey = localDayKey(now);
  const todayTxs = React.useMemo(
    () =>
      db.txs
        .filter((tx) => localDayKey(tx.date) === todayKey)
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
        .slice(0, 4),
    [db.txs, todayKey]
  );

  const monthlyNews = db.accounts.some(account => !account.archived) ? (
    <>
        <Card style={{ gap: 12 }}>
          <View style={[rowStyle, { alignItems: 'stretch' }]}>
            {(['income', 'expense'] as const).map(kind => {
              const ageLabel = rateAgeLabel(kind);
              const usd = !hide && totals.available[kind] && hasUsdRate ? convertMinor(totals[kind], 'SYP', 'USD', db.settings) : null;
              return (
                <React.Fragment key={kind}>
                  {kind === 'expense' && <View style={{ width: 1, backgroundColor: theme.border, marginHorizontal: 12 }} />}
                  <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                    <Text style={[textStyle, { color: theme.muted, fontSize: 13 }]}>
                      {kind === 'income' ? t('home.monthIncome') : t('home.monthExpense')}
                    </Text>
                     {hide ? <Text style={[textStyle, { color: theme.text, fontSize: 16 }]}>{HIDDEN_AMOUNT}</Text>
                       : !totals.available[kind] ? <Text style={[textStyle, { color: theme.muted }]}>{t('rates.totalUnavailable')}</Text>
                       : <>
                         <MoneyText amount={totals[kind]} currency="SYP" fitNumber unitSize={11}
                           color={theme.text} textStyle={{ fontWeight: '600', fontSize: 16 }} />
                         {usd !== null ? <MoneyText amount={usd} currency="USD"
                           fitNumber unitSize={11} color={theme.muted} textStyle={{ fontWeight: '600', fontSize: 15 }} />
                           : <Text style={[textStyle, { color: theme.muted }]}>{t('rates.totalUnavailable')}{' · USD'}</Text>}
                       </>}
                    {ageLabel && <Text style={[textStyle, { color: theme.muted, fontSize: 11 }]}>{ageLabel}</Text>}
                  </View>
                </React.Fragment>
              );
            })}
          </View>
          <View style={[rowStyle, { borderTopWidth: 1, borderTopColor: theme.border, alignItems: 'center',
            justifyContent: 'space-between', paddingTop: 12, gap: 8 }]}>
            <Text style={[textStyle, { color: theme.text, fontSize: 13 }]}>{t('home.monthNet')}</Text>
             {hide || !totals.available.net ? (
               <Text style={[textStyle, { color: theme.text, fontSize: 16 }]}>
                 {hide ? HIDDEN_AMOUNT : t('rates.totalUnavailable')}
               </Text>
             ) : <MoneyText amount={net} currency="SYP" fitNumber unitSize={11} align="end"
               style={{ flex: 1 }} color={!net ? theme.text : net < 0 ? theme.expense : theme.income}
               textStyle={{ fontSize: 16, fontWeight: '600' }} />}
          </View>
          {!hide && totals.isPartialTotal && (
            <Text accessibilityLiveRegion="polite" style={[textStyle, { color: theme.muted, fontSize: 13 }]}>
              {t('rates.partialTotal')}
            </Text>
          )}
        </Card>
          {!hide && (leading || due.length > 0) ? (
            <View style={{ gap: 6 }}>
              <SectionTitle>{t('home.insightsHeading')}</SectionTitle>
              {leading && <Insight icon="chart-pie" route="/reports">
                {t('home.leadingSpend', { name: shownName(leading.categoryId, leading.name, locale),
                   percent: isolateBidi(leading.percentage + '%') })}
              </Insight>}
              {due.length > 0 && <Insight icon="calendar-clock" route="/debts">
                {due.map(({ debt, daysLeft }) => daysLeft < 0 ? t('debts.overdue', { person: debt.person })
                  : debt.person + ' · ' + t('debts.inDays', { n: daysLeft })).join(' · ')}
              </Insight>}
            </View>
          ) : null}
    </>
  ) : (
    <Card style={{gap:14}}>
      <Empty emoji="wallet" text={t('accounts.empty')} hint={t('accounts.emptyHint')} />
      <Btn label={t('accounts.add')} icon="plus" onPress={() => router.push('/account-form')} />
    </Card>
  );

  return (
    <ResponsiveNavigation overlay={
      <FloatingAddButton label={t('common.add')}
        onPress={() => router.push({ pathname: '/tx-new', params: { kind: 'expense' } })} />
    }>
      <View style={{ flex: 1 }}>
      <ScreenTransition style={{ flex: 1 }} variant="sharedAxisX" rtl={isRTL}>
      <Screen>
        <View
          style={{
            width: '100%',
            maxWidth: contentMaxWidth > 0 ? contentMaxWidth : undefined,
            alignSelf: 'center',
            gap: 18,
            paddingBottom: 72,
          }}
        >
        <View style={[rowStyle, { flexDirection: isMasterDetail ? rowStyle.flexDirection : 'column', gap: isMasterDetail ? 24 : 18 }]}>
          <View style={{ flex: isMasterDetail ? 1 : undefined, minWidth: isMasterDetail ? 400 : 0, gap: 18 }}>
        <View style={[rowStyle, { alignItems: 'center', minHeight: 65, gap: 2, marginHorizontal: -4 }]}>
          <View style={{flex: 1, minWidth: 0, minHeight: 48, justifyContent: 'center', paddingHorizontal: 4}}>
            <Text numberOfLines={1} style={[textStyle, { fontSize: 19, fontWeight: '700', color: theme.text }]}>
              {identity.user ? t('home.greeting', { name: localizeLegacyName(identity.user, locale) }) : t('home.welcome')}
            </Text>
            <Text style={[textStyle,{color:theme.muted,fontSize:13}]}>{t('wallet.name')}</Text>
          </View>
          <Pressable onPress={toggleTheme} accessibilityRole="button" accessibilityState={{ selected: effectiveDark }}
            accessibilityLabel={effectiveDark ? t('home.theme.toLight') : t('home.theme.toDark')} style={headerAction}>
            <View style={jadeHeader}>
              <AppIcon name={effectiveDark ? 'sun' : 'moon'} size={22} color={theme.text} />
            </View>
          </Pressable>
          <Pressable onPress={toggleLocale} accessibilityRole="button" style={headerAction}
            accessibilityLabel={locale === 'ar' ? t('home.lang.toEnglish') : t('home.lang.toArabic')}>
            <View style={jadeHeader}>
              <Text style={{ color: theme.text, fontWeight: '500', fontSize: 13 }}>{locale === 'ar' ? 'EN' : 'ع'}</Text>
            </View>
          </Pressable>
          <Pressable onPress={() => updateVersion
            ? router.push({ pathname: '/settings', params: { panel: 'about' } })
            : router.push('/settings')} accessibilityRole="button"
            accessibilityLabel={t(updateVersion ? 'update.settingsBadge' : 'settings.title')} style={headerAction}>
            <View style={jadeHeader}>
              <AppIcon name="settings" color={theme.text} size={20} />
              <UpdateDot />
            </View>
          </Pressable>
        </View>
        <UpdateBanner />
        <StaggerItem entryKey="home:hero" index={0}>
          <RoyalBalanceCard />
        </StaggerItem>

        <View style={{ ...rowStyle, gap: 10 }}>
          <StaggerItem entryKey="home:quick:expense" index={1} style={{ flex: 1 }}>
            <QuickAction
              icon="arrow-up-right"
              label={t('home.expense')}
              kind="expense"
              onPress={() => router.push({ pathname: '/tx-new', params: { kind: 'expense' } })}
            />
          </StaggerItem>
          <StaggerItem entryKey="home:quick:income" index={2} style={{ flex: 1 }}>
            <QuickAction
              icon="arrow-down-left"
              label={t('home.income')}
              kind="income"
              onPress={() => router.push({ pathname: '/tx-new', params: { kind: 'income' } })}
            />
          </StaggerItem>
          <StaggerItem entryKey="home:quick:transfer" index={3} style={{ flex: 1 }}>
            <QuickAction
              icon="arrow-right-left"
              label={t('home.transfer')}
              kind="transfer"
              onPress={() => router.push({ pathname: '/tx-new', params: { kind: 'transfer' } })}
            />
          </StaggerItem>
        </View>
            {!isMasterDetail && <StaggerItem entryKey="home:monthly" index={4}>{monthlyNews}</StaggerItem>}
            <SectionTitle right={
              <Pressable onPress={() => router.push('/transactions')} accessibilityRole="button"
                style={{minHeight:48,minWidth:48,justifyContent:'center'}}>
                <Text style={{color:theme.primary,fontSize:14,fontWeight:'600'}}>{t('home.allTxs')}</Text>
              </Pressable>
            }>{t('home.todayTxs')}</SectionTitle>
            <Card style={{ paddingVertical: 0, paddingHorizontal: 14 }}>
          {todayTxs.length === 0 ? (
            <Text
              style={{
                color: theme.muted,
                fontSize: 12,
                textAlign: alignText,
                writingDirection,
                paddingVertical: 10,
              }}
            >
              {t('home.todayTxsEmpty')}
            </Text>
          ) : (
            todayTxs.map((tx, index) => (
              <View key={tx.id}>
                {index > 0 ? <Divider /> : null}
                <StaggerItem entryKey={`home:tx:${tx.id}`} index={5 + index}>
                  <TxRow
                    tx={tx}
                    onPress={() => setDetailId(tx.id)}
                  />
                </StaggerItem>
              </View>
            ))
          )}
            </Card>
          </View>
          <View style={{ width:isMasterDetail?384:undefined, minWidth:isMasterDetail?320:0, flexShrink:1, gap:18 }}>
            {isMasterDetail && <StaggerItem entryKey="home:monthly" index={4}>{monthlyNews}</StaggerItem>}
            <QuickTemplatesBar />
        <CollapsibleSection
          id="budgets"
          title={t('budgets.strip')}
          icon="chart-pie"
          summary={t('home.sections.budgetsSummary')}
          collapsed={collapsedSections.budgets !== false}
          onToggle={() => toggleSection('budgets')}
        >
        <Pressable onPress={() => router.push('/budgets')}>
            <Card
              style={{
                paddingVertical: 12,
                marginTop: 10,
                borderWidth: 1,
                borderColor: budgetSummary?.over
                  ? theme.expense
                  : budgetSummary?.warn
                    ? theme.transfer
                    : theme.border,
              }}
            >
              <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
                <AppIcon name="chart-pie" size={20} color={theme.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13, textAlign: alignText, writingDirection }}>
                    {t('budgets.strip')}
                  </Text>
                  <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection }}>
                    {!budgetSummary ? HIDDEN_AMOUNT : budgetSummary.incomplete
                      ? t(budgetSummary.hasPriced ? 'rates.partialTotal' : 'rates.totalUnavailable')
                      : budgetSummary.count > 0
                        ? t('budgets.stripSummary', { over: budgetSummary.over, warn: budgetSummary.warn })
                        : t('budgets.createEmpty')}
                  </Text>
                </View>
                <AppIcon name={locale === "ar" ? "chevron-left" : "chevron-right"} color={theme.primary} size={18} />
              </View>
            </Card>
          </Pressable>
        </CollapsibleSection>

        {/*
          🧩 v3.9.2 — الأقسام الثانوية (توزيع العملات، صافي الديون، الحركات المتكررة)
          في بطاقة قابلة للطيّ، مطويّة افتراضياً بترويسة واحدة. الاختيار يُحفظ في
          `settings.homeSectionsCollapsed` فلا يختلف ما يراه المستخدم عمّا حُفظ.
        */}
        <CollapsibleSection
          id="details"
          title={t('home.sections.details')}
          icon="layers"
          summary={t('home.sections.detailsSummary')}
          collapsed={detailsCollapsed}
          onToggle={() => toggleSection('details')}
        >
        {exposure && exposure.rows.length > 0 ? (
          <Card style={{ marginTop: 10 }}>
            <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13.5, textAlign: alignText, writingDirection }}>
              {t('exposure.title')}
            </Text>
            {exposure.rows.map((r) => {
                const pct = r.sharePct;
                const sens = r.currency === 'SYP' ? null : fxSensitivity(db, r.currency);
                if (pct === null || sens?.up === null || sens?.down === null) {
                  return <Text key={r.currency} style={[textStyle, { color: theme.muted }]}>
                    {isolateBidi(r.currency)}{' · '}{t('rates.unavailable')}
                  </Text>;
                }
                /**
                 * 🔷 Phase 4B-8 — «مؤشر التعرض للعملة» صار ثلاثة أسطر فيزيائية
                 * منفصلة بدل جملة واحدة مختلطة الاتجاهات.
                 *
                 * العطل الميداني: كانت الجملة تُركَّب داخل `<Text>` واحد بقوالب
                 * `exposure.share` + `exposure.impact`، فتظهر مقلوبة ومكرّرة الرمز:
                 * «ل.س / 0 ل.س ل.س 0 :±10% USD». السبب بنيوي: رقمٌ لاتيني + كود
                 * عملة لاتيني + كلمة عربية في فقرة RTL واحدة، فيعيد محرّك bidi
                 * ترتيب الكتل ولا ينفع معه محرف العزل وحده.
                 * الحلّ: كل كتلة `<Text>` مستقلة (Flexbox هو من يرتّبها)، ورمز
                 * العملة في `<Text>` ثالث صريح — فلا شيء يعيد ترتيب نفسه.
                 */
                const unit = currencySymbolOf('SYP', locale);
                const upText = sens && (hide ? HIDDEN_AMOUNT : formatNumber(sens.up, 'SYP'));
                const downText = sens && (hide ? HIDDEN_AMOUNT : formatNumber(sens.down, 'SYP'));
                return (
                  <View key={r.currency} style={{ marginTop: 10, gap: 4 }}>
                    {/* السطر ١: العملة ثم النسبة ثم «من ثروتك» — ثلاث كتل منفصلة */}
                    <View style={[rowStyle, { alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }]}>
                      <Text style={{ color: theme.text, fontSize: 12, fontWeight: '800' }}>
                        {r.currency}
                      </Text>
                      <Text
                        style={{
                          color: theme.muted,
                          fontSize: 12,
                          writingDirection: 'ltr',
                          fontVariant: ['tabular-nums'],
                        }}
                      >
                        {`${pct}%`}
                      </Text>
                      <Text style={{ color: theme.muted, fontSize: 12 }}>
                        {t('exposure.shareSuffix')}
                      </Text>
                    </View>
                    {sens && <>
                    {/* السطر ٢: عنوان الأثر عند تحرك ±10% */}
                    <Text style={{ color: theme.muted, fontSize: 11, textAlign: alignText, writingDirection }}>
                      {t('exposure.impactLead', {
                        cur: isolateBidi(r.currency),
                        change: isolateBidi('±10%'),
                      })}
                    </Text>
                    {/* السطر ٣: ▲ المبلغ ▲ · ▼ المبلغ ▼ — الرقم ثم الرمز، كتلتان لكل قيمة */}
                    <View style={[rowStyle, { alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }]}>
                      <Text style={{ color: theme.transfer, fontSize: 11, fontWeight: '900' }}>▲</Text>
                      <Text
                        style={{
                          color: theme.text,
                          fontSize: 11,
                          fontWeight: '700',
                          writingDirection: 'ltr',
                          fontVariant: ['tabular-nums'],
                        }}
                      >
                        {upText}
                      </Text>
                      <Text style={{ color: theme.muted, fontSize: 11 }}>{unit}</Text>
                      <Text style={{ color: theme.muted, fontSize: 11 }}>·</Text>
                      <Text style={{ color: theme.expense, fontSize: 11, fontWeight: '900' }}>▼</Text>
                      <Text
                        style={{
                          color: theme.text,
                          fontSize: 11,
                          fontWeight: '700',
                          writingDirection: 'ltr',
                          fontVariant: ['tabular-nums'],
                        }}
                      >
                        {downText}
                      </Text>
                      <Text style={{ color: theme.muted, fontSize: 11 }}>{unit}</Text>
                    </View>
                    </>}
                    <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.cardAlt, marginTop: 2, overflow: 'hidden' }}>
                      <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.gold, width: `${pct}%` }} />
                    </View>
                  </View>
                );
              })}
            {/* الثروة الإجمالية: تسميةٌ في `<Text>` ومبلغٌ في `MoneyText` — لا نصّ مختلط */}
            <View style={[rowStyle, { alignItems: 'baseline', gap: 6, marginTop: 10 }]}>
              <Text style={{ color: theme.muted, fontSize: 11 }}>
                {t('exposure.totalLabel')}
              </Text>
              {exposure.totalSypMinor === null ? (
                <Text style={[textStyle, { color: theme.muted }]}>{t('rates.totalUnavailable')}</Text>
              ) : <MoneyText
                amount={exposure.totalSypMinor}
                currency="SYP"
                hidden={db.settings.hideAmounts === true}
                color={theme.muted}
                textStyle={{ fontSize: 11, fontWeight: '800' }}
              />}
            </View>
          </Card>
        ) : null}

        {!hide && nettingPairs(db).length > 0 ? (
          <Pressable onPress={() => router.push('/debts')}>
            <Card style={{ paddingVertical: 12, marginTop: 10 }}>
              <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
                <AppIcon name="handshake" size={20} color={theme.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13, textAlign: alignText, writingDirection }}>
                    {t('netting.title')}
                  </Text>
                  <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection }}>
                    {nettingPairs(db)
                      .slice(0, 3)
                      .map(({ person, netSypMinor }) =>
                        `${person}: ${netSypMinor === null ? t('rates.unavailable') : moneyText(netSypMinor, 'SYP', {
                          // الإشارة تُلصق بالرقم **داخل** كتلة العزل، فلا تقفز لطرف السطر
                          sign: netSypMinor > 0,
                          hidden: db.settings.hideAmounts === true,
                        })}`,
                      )
                      .join(' · ')}
                  </Text>
                </View>
                <AppIcon name={locale === "ar" ? "chevron-left" : "chevron-right"} color={theme.primary} size={18} />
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
                <AppIcon name="repeat" color={theme.primary} size={20} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13, textAlign: alignText, writingDirection }}>
                    {!hide && recurringDue(db).length > 0 ? t('recurring.dueTitle') : t('recurring.title')}
                  </Text>
                  <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection }}>
                    {!hide && recurringDue(db).length > 0
                      ? recurringDue(db)
                          .map((r) => r.name)
                          .join(' · ')
                      : t('recurring.manageHint')}
                  </Text>
                </View>
                <AppIcon name={locale === "ar" ? "chevron-left" : "chevron-right"} color={theme.primary} size={18} />
              </View>
            </Card>
          </Pressable>

        </CollapsibleSection>

        {/*
          🧩 v4.0.0 / Phase 4A-3 — «الثروة الإجمالية» + «أسعار الصرف» في قسم واحد
          قابل للطيّ **مغلق افتراضياً** (`homeSectionsCollapsed` — الغياب = مطويّ):
          بطاقة الرصيد العلوية تبقى وحدها مركز الشاشة عند الفتح.
        */}
        <CollapsibleSection
          id="netWorthRates"
          title={t('home.sections.netWorthRates')}
          icon="landmark"
          summary={t('home.sections.netWorthRatesSummary')}
          collapsed={collapsedSections.netWorthRates !== false}
          onToggle={() => toggleSection('netWorthRates')}
        >
          <NetWorthCard />
          <RateCard />
        </CollapsibleSection>
          </View>
        </View>

        <View style={{ alignItems: 'center', gap: 4, marginTop: 6 }}>
          <BrandLogo size={22} />
          {/*
            🔷 Phase 4B-8 — تذييل «محفظتي · بيانات محلية 100%» بكتلتين منفصلتين.

            العطل الميداني: كان التذييل نصاً واحداً فيه عربي + نسبة مئوية، فيقفز
            «%» إلى أول السطر («% محفظتي · بيانات محلية 100») أو ينقلب «100%»
            رغم عزل الاتجاه. القاعدة الذهبية هنا: الرقم والرمز لا يُرسمان في فقرة
            RTL واحدة أبداً.
            الحلّ: نصّ التذييل مقسوم مسبقاً في الكتالوج إلى جزأين
            (`home.footer` بلا علامة النسبة، و`home.footerPercent` = «100%»)،
            وكل جزء `<Text>` مستقل داخل صفّ `rowStyle` — فيرسم Flexbox الترتيب
            العربي من اليمين لليسار بلا أي تدخّل من bidi.
          */}
          <View style={[rowStyle, { alignItems: 'baseline', justifyContent: 'center', gap: 4 }]}>
            <Text style={[textStyle, { color: theme.muted, fontSize: 10.5 }]}>
              {t('home.footer')}
            </Text>
            <Text
              style={{
                color: theme.muted,
                fontSize: 10.5,
                writingDirection: 'ltr',
                fontVariant: ['tabular-nums'],
              }}
            >
              {'\u2066' + t('home.footerPercent') + '\u2069'}
            </Text>
          </View>
        </View>
        </View>
      </Screen>
      </ScreenTransition>
      <TransactionDetails id={detailId} onClose={() => setDetailId(null)} />
      <TabBar />
      </View>
    </ResponsiveNavigation>
  );
}
