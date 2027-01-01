import { jadePill, jadeHeader } from '../theme/design-tokens';
import { MotionPress, ScreenTransition, StaggerItem } from '../components/JadeMotion';
import { FloatingAddButton } from '../components/FloatingAddButton';
import { searchIndex } from '../lib/wallet-runtime';
import { flags as coreFlags } from '../core/flags';
import { TransactionDetails, useTransactionSelection } from '../components/TransactionDetails';
import { SwipeableTransactionRow } from '../components/SwipeableTransactionRow';
import { isDebtPayment } from '../lib/payment-integrity';
import { KeyboardAwareModal } from '../components/KeyboardAwareModal';
import { AppIcon, resolveAppIconName } from '../components/AppIcon';
import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import { KeyboardScrollView } from '../components/KeyboardScrollView';
import { Text } from '../components/AppText';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Btn,
  Card,
  Chip,
  Divider,
  Empty,
  IconTile,
  Field,
  Header,
  MoneyText,
  Segmented,
  useAppLayout,
  useTheme,
} from '../components/ui';
import {
  MasterDetailPlaceholder,
  MasterDetailView,
  PaneScroll,
  usePaneLayout,
  ResponsiveNavigation,
  useResponsiveLayout,
} from '../components/ResponsiveNavigation';
import { TabBar } from '../components/TabBar';
import { CURRENCY_ORDER, moneyText } from '../lib/money';
import { HIDDEN_AMOUNT } from '../lib/privacy';
import { localDate, localDayKey } from '../lib/date-time';
import { accountById, categoryById, periodTotals } from '../lib/selectors';
import { MAX_MULTI_TX, multiTxHtml } from '../lib/export';
import { sharePdf } from '../lib/share';
import { ReportPreviewModal } from '../components/ReportPreviewModal';
import { reportPreviewTitle } from '../lib/report-preview';
import { requestNotice } from '../lib/confirm-queue';
import { guardPlaintextExport } from '../lib/pdf-guard';
import { requestExportProof } from '../components/ExportProof';
import { getActiveProfileId, listProfiles } from '../lib/profiles';
import { useStore } from '../lib/store';
import { isolateBidi } from '../lib/rtl';
import { useI18n } from '../lib/i18n';
import { isUntouchedDefault, localizeDefaultName } from '../lib/default-names';
import {
  EMPTY_FILTER,
  TX_RANGES,
  activeFilterCount,
  filterTxs,
  type TxFilter,
  type TxKindFilter,
  type TxRange,
} from '../lib/tx-filter';
import { groupTxsByDay, txRenderBlocks, INITIAL_TX_BLOCKS } from '../lib/tx-groups';
import { subscribeAppLocked } from '../lib/lock-signal';
import { paginateTxs } from '../lib/analytics';
import type { Currency, DB, Tx } from '../lib/types';

/** حجم الدفعة الواحدة في قائمة الحركات — عرض تدريجي بدل تصيير كل التاريخ مرة واحدة */
const PAGE_SIZE = 50;

/** مفاتيح ترجمة شرائح النطاق الزمني — بترتيب `TX_RANGES` نفسه */
const RANGE_LABEL: Record<TxRange, string> = {
  today: 'txList.rangeToday',
  week: 'txList.rangeWeek',
  month: 'txList.rangeMonth',
  all: 'txList.rangeAll',
};

/**
 * اسم معروض لحساب/تصنيف افتراضي: يُترجم فقط إن لم يعدّله المستخدم.
 * المنطق كله في `src/lib/default-names.ts` — استدعاء بلا نسخ.
 */
function shownName(id: string, storedName: string, locale: string): string {
  return isUntouchedDefault(id, storedName)
    ? localizeDefaultName(id, storedName, locale)
    : storedName;
}

/** اسم الحساب المعروض (افتراضي مترجم أو اسم المستخدم كما هو) — بديل `accountName` */
function accountLabel(db: DB, accountId: string | undefined, locale: string): string {
  const account = accountById(db, accountId);
  return account ? shownName(account.id, account.name, locale) : '—';
}

/**
 * قرص إجراء صغير (تحديد/مسح المرشِّحات): إطار + خلفية من الثيم في الوضعين،
 * هدف لمس ≥ 40dp، ودور «زر». الشكل فقط — النص والوظيفة كما هما.
 */
function ActionPill({
  label,
  onPress,
  tone = 'soft',
}: {
  label: string;
  onPress: () => void;
  tone?: 'soft' | 'danger';
}) {
  return <Btn label={label} variant={tone === 'danger' ? 'danger' : 'soft'} small onPress={onPress} />;
}

/**
 * 🔷 Phase 4B-4 — صفّ أقراص أفقي قابل للتمرير.
 *
 * العطل الميداني: لوحة المرشِّحات كانت ترصف كل أقراص الحسابات والتصنيفات
 * والعملات في صفوف `flexWrap` عمودية، فتصير ٢٢ زراً ضخماً تدفع «مسح الفلاتر»
 * خارج الشاشة. الآن كل مجموعة صفٌّ أفقي واحد يُمرَّر جانبياً، والمسح زرٌّ واحد.
 * التمرير يبدأ من جهة اللغة (`rowStyle` = `row-reverse` في العربية) فلا يبدأ
 * المستخدم العربي من يسار القائمة.
 */
function ChipsRow({ children }: { children: React.ReactNode }) {
  const { rowStyle } = useAppLayout();
  return (
    <ScrollView keyboardShouldPersistTaps="handled"
      horizontal
      showsHorizontalScrollIndicator={false}
      /* في العربية يبدأ التمرير من اليمين، وفي الإنجليزية من اليسار */
      contentContainerStyle={[rowStyle, { gap: 8, paddingVertical: 2, flexGrow: 1 }]}
      style={{ width: '100%', flexGrow: 0 }}
      accessibilityRole="list"
    >
      {children}
    </ScrollView>
  );
}

/**
 * شاشة المعاملات الكاملة: بحث نصي فوري + مرشِّحات (الحساب، التصنيف، العملة، النوع، نطاق التاريخ).
 * كل التصفية في الذاكرة على بيانات محلية مشفّرة — بلا أي شبكة.
 * العرض تدريجي: 50 حركة أولاً وزر «تحميل المزيد» يكشف ما بعدها.
 *
 * `v3.6.0`: على اللوحي (>= 768dp) تعمل الشاشة بـMaster-Detail — القائمة 42% في
 * جهة البداية والتفاصيل 58% بعدها، واختيار صفّ يعرض تفاصيله في المكان بدل دفع
 * مسار جديد. تحت 768dp المسار كما كان حرفياً (نفس المكوّنات ونفس التنقّل).
 */
function TxRow({
  tx,
  onPress,
  onLongPress,
  selectMode = false,
  selected = false,
  highlighted = false,
}: {
  tx: Tx;
  onPress: () => void;
  onLongPress?: () => void;
  selectMode?: boolean;
  selected?: boolean;
  /** الصفّ المعروض الآن في عمود التفاصيل (وضع اللوحي فقط) */
  highlighted?: boolean;
}) {
  const theme = useTheme();
  const { isRTL, rowStyle, textStyle } = useAppLayout();
  const align = textStyle.textAlign;
  const { t, locale } = useI18n();
  const router = useRouter();
  const store = useStore();
  const db = store.db;
  const hidden = db.settings.hideAmounts === true;
  const category = tx.kind === 'transfer' ? undefined : categoryById(db, tx.categoryId);
  const title =
    tx.kind === 'transfer'
      ? t('home.kind.transfer')
      : category
        ? shownName(category.id, category.name, locale)
        : tx.kind === 'income'
          ? t('home.kind.income')
          : t('home.kind.expense');
  const emoji = tx.kind === 'transfer' ? '⇄' : category?.emoji ?? '📦';
  const accent = hidden ? theme.muted : tx.kind === 'income' ? theme.income : tx.kind === 'expense' ? theme.expense : theme.transfer;
  const { isRail } = useResponsiveLayout();
  /** الإشارة الدلالية للحركة تُمرَّر داخل عزل الاتجاه (forceSign) لا تُكتب خارجه */
  const movementSign: '+' | '-' | undefined =
    tx.kind === 'income' ? '+' : tx.kind === 'expense' ? '-' : undefined;

  /** سهم اتجاه التحويل يتبع اتجاه القراءة: «من ← إلى» بالعربية و«from → to» بالإنجليزية */
  const flowArrow = isRTL ? '←' : '→';
  const subtitle =
    tx.kind === 'transfer'
      ? `${accountLabel(db, tx.accountId, locale)} ${flowArrow} ${accountLabel(db, tx.toAccountId, locale)}`
      : accountLabel(db, tx.accountId, locale);

  /** اتجاه الكتابة الصريح: يمنع bidi من قلب التاريخ والأرقام داخل السطر العربي */
  const writingDir = textStyle.writingDirection;

  const swipeEnabled = !selectMode && !isDebtPayment(tx) && !store.ledgerBlocked && store.ready;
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
      accessibilityRole={selectMode ? 'checkbox' : 'button'}
      accessibilityState={selectMode ? { checked: selected } : undefined}
      onLongPress={onLongPress}
      style={({ pressed }) => ({
        ...rowStyle,
        alignItems: 'center',
        gap: 10,
        minHeight: 66,
        paddingVertical: 9,
        opacity: pressed ? 0.65 : 1,
        backgroundColor: selectMode && selected ? theme.primarySoft : highlighted ? theme.primarySoft : 'transparent',
        borderRadius: 10,
      })}
    >
      <IconTile name={selectMode ? selected ? "square-check" : "square" : resolveAppIconName(emoji)}
        tone={selectMode || hidden ? 0 : Math.max(0, db.categories.findIndex(c => c.id === tx.categoryId))} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          style={{ color: theme.text, fontWeight: '600', fontSize: 15, lineHeight: 22, textAlign: align, writingDirection: writingDir }}
          numberOfLines={1}
        >
          {title}
        </Text>
        <Text
          style={{ color: theme.muted, fontSize: 13, lineHeight: 20, textAlign: align, writingDirection: writingDir }}
          numberOfLines={1}
        >
          {subtitle}
          {tx.linkedTransferRole ? ' · '+t('tx.linked') : !hidden && tx.note ? ` · ${tx.note}` : ''}
        </Text>
          {!hidden && !tx.transferGroupId && tx.transferFx?.differenceMinor ? (
            <Text style={{color:theme.muted,fontSize:13,textAlign:align}}>
              {t(tx.transferFx.differenceMinor<0?'tx.fxGain':'tx.fxFee')} · {moneyText(Math.abs(tx.transferFx.differenceMinor),tx.transferFx.currency)}
            </Text>
          ) : null}
      </View>
      {/* عمود المبلغ على الحدّ التابع (trailing) — flex-end منطقي يتبع اتجاه الجذر، لا 'right' مكتوب */}
      <View style={{ alignItems: 'flex-end', maxWidth: '57%', gap: 2 }}>
        {/*
          🔷 Phase 4B-4: الرقم والرمز في `<Text>`ين منفصلين عبر `MoneyText` — يظهر
          «-125,000 ل.س» بالترتيب الصحيح في Chrome، والإشارة ملتصقة بالرقم.
        */}
        <MoneyText
          amount={tx.amount}
          currency={tx.currency}
          hidden={hidden}
          forceSign={movementSign}
          color={accent}
          fitNumber align="end" textStyle={{ fontWeight: '600', fontSize: isRail ? 17 : 15 }}
        />
        <Text style={{ color: theme.muted, fontSize: 11, textAlign: align, writingDirection: writingDir }}>
          {localDate(tx.date).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}
        </Text>
      </View>
    </Pressable>
    )}
    </SwipeableTransactionRow>
  );
}

export default function TransactionsScreen() {
  const router = useRouter();
  // اختصار البحث من لانشر أندرويد: `mahfazati://transactions?focus=search` يفتح
  // الشاشة ويضع المؤشر في حقل البحث مباشرة. لا حفظ ولا تنفيذ تلقائي — تركيز فقط.
  const params = useLocalSearchParams<{ focus?: string }>();
  const focusSearch = params.focus === 'search';
  const theme = useTheme();
  const { isRTL, rowStyle, textStyle } = useAppLayout();
  const align = textStyle.textAlign;
  const { t, locale, currencyLabel } = useI18n();
  const { db } = useStore();
  const { isMasterDetail } = useResponsiveLayout();
  const pane = usePaneLayout();

  const [filter, setFilter] = useState<TxFilter>(EMPTY_FILTER);
  const [showFilters, setShowFilters] = useState(false);
  /** الحركة المعروضة في عمود التفاصيل (وضع اللوحي فقط — لا أثر على الهاتف) */
  const [selectedId, setSelectedId] = useTransactionSelection();

  // نافذة العرض التدريجي: كل ضغطة على «تحميل المزيد» تضيف دفعة، وأي تغيير مرشِّح يعيدها 50
  const [limit, setLimit] = useState(PAGE_SIZE);

  // التحديد المتعدد لتصدير PDF مجمّع — بسقف MAX_MULTI_TX حركة
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  /**
   * 🔒 تفريغ البحث عند قفل التطبيق: نص البحث بيانات حساسة تعيش في حالة الواجهة
   * (اسم حساب/ملاحظة/مبلغ بحث عنه المستخدم). `LockGate` هو من يشعر بالقفل،
   * و`subscribeAppLocked` تُبلّغنا لحظة وقوعه فنُفرّغ النص ونعيد النافذة لأول
   * دفعة — فلا يبقى نص المستخدم معروضاً عند أول فتح. لا يمسّ هذا أي منطق قفل.
   */
  useEffect(
    () =>
      subscribeAppLocked(() => {
        setFilter((current) => (current.text ? { ...current, text: '' } : current));
        setLimit(PAGE_SIZE);
      }),
    []
  );

  /** اتجاه الكتابة الصريح للنصوص الثابتة في الشاشة */
  const writingDir = textStyle.writingDirection;

  /** 👁️ وضع إخفاء المبالغ يمنع البحث بالأرقام — يمرّ إلى مِرشِّح النص */
  const hideAmounts = db.settings.hideAmounts === true;
  const ctx = useMemo(
    () => ({ accounts: db.accounts, categories: db.categories, hideAmounts, searchText:coreFlags.sessionCacheV1 ? searchIndex(db) : undefined }),
    [db, hideAmounts]
  );
  // Invalidate relative ranges and headings together on the first render of a new local day.
  const today = new Date().setHours(0, 0, 0, 0);
  const results = useMemo(() => filterTxs(db.txs, filter, ctx, new Date(today)), [db.txs, filter, ctx, today]);
  /** نافذة العرض: نتائج التصفية مقصوصة على limit — مصدر واحد للحقيقة للتجميع والعدّ */
  const summary = useMemo(() => hideAmounts ? null : periodTotals(results, db.settings),
    [hideAmounts, results, db.settings]);
  const page = useMemo(() => paginateTxs(results, 0, limit), [results, limit]);
  /** 🗓️ مجموعات يومية بعناوين «حركات اليوم / الأمس / التاريخ» — الأحدث أولاً */
  const blocks = useMemo(() => txRenderBlocks(groupTxsByDay(page.items, locale, new Date(today))),
    [page.items, locale, today]);
  /** v4.6.0 / M2 — ترتيب ظهور الحركات المرئية (أول 8 فقط يتدرّج، والبقية فوراً). */
  const rowIndexById = useMemo(() => {
    const map = new Map<string, number>();
    let order = 1;
    for (const group of blocks) for (const tx of group.txs) map.set(tx.id, order++);
    return map;
  }, [blocks]);
  const active = activeFilterCount(filter);
  /**
   * 🔷 Phase 4B-8 — هل هناك فلتر فعلي مُطبَّق الآن؟
   * يُستعمل لإخفاء «مسح المرشِّحات» تماماً عندما لا شيء لمسحه (كان يظهر دائماً
   * تحت عنوان بطاقة المرشِّحات المطويّة، فيبدو زراً بلا وظيفة).
   */
  const hasActiveFilters = active > 0;

  /**
   * عمود التفاصيل يُشتق من النتائج المحمّلة أصلاً (بحث O(n) واحد على قائمة
   * مستقلة عن طول التاريخ) — لا قراءة جديدة ولا مرور متداخل.
   */
  const selectedTx = useMemo(
    () => (selectedId ? results.find((tx) => tx.id === selectedId) ?? null : null),
    [selectedId, results]
  );

  /** أي تغيير مرشِّح يصفّر النافذة إلى 50 — كي لا تبقى قائمة طويلة بعد تضييق النتائج */
  const patch = (next: Partial<TxFilter>) => {
    setFilter((current) => ({ ...current, ...next }));
    setLimit(PAGE_SIZE);
  };

  /** تصفير كل المرشِّحات + إعادة النافذة لأول دفعة */
  const clearFilters = () => {
    setFilter(EMPTY_FILTER);
    setLimit(PAGE_SIZE);
  };

  const enterSelect = (id: string) => {
    setSelectMode(true);
    setSelected([id]);
  };

  const toggleSelect = (id: string) => {
    setSelected((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= MAX_MULTI_TX) return current;
      return [...current, id];
    });
  };

  /** «تحديد الكل» يقتصر على المعروض حالياً — بلا تحميل باقي التاريخ في الذاكرة */
  const selectAllVisible = () => {
    setSelected(page.items.slice(0, MAX_MULTI_TX).map((tx) => tx.id));
  };

  /**
   * 👁️ v3.9.2 — تصدير الحركات المحددة: **معاينة أولاً**، ثم مشاركة صريحة عبر
   * `sharePdf` (حارس التصدير + مجلد محفظتي + تنظيف الكاش). لا نافذة نظامية تلقائية.
   */
  const [exportPreview, setExportPreview] = useState<{
    html: string;
    title: string;
    fileName: string;
    summary: string;
  } | null>(null);

  const exportSelected = () => {
    const chosen = results.filter((tx) => selected.includes(tx.id)).slice(0, MAX_MULTI_TX);
    if (chosen.length === 0) {
      void requestNotice(t('pdf.empty'), { icon: '🧾' });
      return;
    }
    void (async () => {
      try {
        const [profiles, activeId] = await Promise.all([listProfiles(), getActiveProfileId()]);
        const profileName = profiles.find((profile) => profile.id === activeId)?.name;
        const { html } = multiTxHtml(db, chosen, {
          locale,
          profileName,
          reveal: true,
          title: t('pdf.multiTitle'),
        });
        const stamp = localDayKey(new Date());
        setExportPreview({
          html,
          title: reportPreviewTitle('selected', locale, t('txList.count', { n: chosen.length })),
          fileName: `mahfazati-selected-${stamp}.pdf`,
          summary: t('txList.count', { n: chosen.length }),
        });
      } catch {
        void requestNotice(t('pdf.failed'), { icon: '⚠️' });
      }
    })();
  };

  /** المشاركة من داخل المعاينة: حارس التصدير أولاً (لا ملف غير مشفّر بلا إثبات حضور) */
  const shareExportPreview = async (): Promise<boolean> => {
    if (!exportPreview) return false;
    const allowed = await guardPlaintextExport({
      kind: 'pdf',
      hideAmounts: db.settings.hideAmounts === true,
      t,
      verify: () => requestExportProof('pdf'),
    });
    if (!allowed) return false;
    const ok = await sharePdf(exportPreview.html, exportPreview.fileName);
    if (ok) {
      setSelected([]);
      setSelectMode(false);
    }
    return ok;
  };

  /**
   * 👁️ v3.9.2 — بوابة المعاينة: تُركَّب في مساري العرض (الهاتف واللوحي) بنفس
   * العنصر، فلا يبقى مسار تصدير يفتح المشاركة النظامية بلا مراجعة المستخدم.
   */
  const exportPreviewGate = (
    <ReportPreviewModal
      visible={exportPreview !== null}
      title={exportPreview?.title ?? ''}
      html={exportPreview?.html ?? ''}
      summary={exportPreview?.summary}
      hideAmounts={db.settings.hideAmounts === true}
      onShare={shareExportPreview}
      onClose={() => setExportPreview(null)}
    />
  );

  const kindOptions: { value: TxKindFilter | 'all'; label: string }[] = [
    { value: 'all', label: t('txList.kindAll') },
    { value: 'expense', label: t('tx.kindExpense') },
    { value: 'income', label: t('tx.kindIncome') },
    { value: 'transfer', label: t('tx.kindTransfer') },
  ];

  /**
   * اختيار صفّ: في وضع التحديد المتعدد يبدّل التحديد، وعلى اللوحي يعرض
   * التفاصيل في العمود الثاني، وعلى الهاتف يفتح نافذة التفاصيل.
   */
  const pressTx = (id: string) => {
    if (selectMode) {
      toggleSelect(id);
      return;
    }
    setSelectedId(id);
  };

  /**
   * 🔷 v4.0.0 / Phase 4A-2 — «الحركات» صارت تبويباً جذرياً في الشريط السفلي
   * وفي الـRail، فترويستها `Header` كبقية التبويبات (لا سهم رجوع يخرج من تبويب
   * جذري). رابط البحث العميق `?focus=search` بقي يعمل كما هو.
   */
  const header = <Header title={t('txList.title')} right={
    <View style={[rowStyle, { alignItems: 'center', gap: 10 }]}>
      {results.length > 0 && !selectMode && (
        <MotionPress accessibilityRole="button" onPress={() => setSelectMode(true)} style={{ minWidth: 48, minHeight: 48, justifyContent: 'center' }}>
          <Text style={{ color: theme.primary, fontSize: 14, fontWeight: '600' }}>{t('pdf.select')}</Text>
        </MotionPress>
      )}
      <MotionPress accessibilityRole="button" accessibilityLabel={t('common.add')}
        onPress={() => router.push({ pathname: '/tx-new', params: { kind: 'expense' } })}
        hitSlop={5} style={[jadeHeader, { backgroundColor: theme.addSurface, borderColor: theme.addBorder, borderWidth: 1.5 }]}>
        <AppIcon name="plus" color={theme.onAddSurface ?? theme.primary} size={22} />
      </MotionPress>
    </View>
  } />;
  const controls = (
    <>
      <View style={[rowStyle, { alignItems: 'flex-end', gap: 14 }]}>
        <View style={{ flex: 1, minWidth: 0 }}>
      <Field
        label={t('ns.search.title')}
        value={filter.text ?? ''}
        onChangeText={(text) => patch({ text })}
        placeholder={t('txList.searchPh')}
              inputStyle={{ paddingHorizontal: 14, borderColor: theme.muted }}
        autoCorrect={false}
        autoFocus={focusSearch}
        returnKeyType="search"
      />

        </View>
        <MotionPress onPress={() => setShowFilters(true)} accessibilityRole="button"
          accessibilityLabel={hasActiveFilters ? t('txList.activeFilters', { n: isolateBidi(String(active)) }) : t('txList.filters')}
          accessibilityState={{ expanded: showFilters, selected: hasActiveFilters }}
            hitSlop={5} style={[jadeHeader, { marginBottom: 7 }, hasActiveFilters && jadePill(theme.name, true)]}>
          <AppIcon name="sliders-horizontal" color={theme.primary} size={22} />
        </MotionPress>
      </View>
      <Segmented<TxRange> options={TX_RANGES.map(range => ({ value: range, label: t(RANGE_LABEL[range]) }))}
        value={filter.range ?? 'all'} onChange={range => patch({ range })} />
      <StaggerItem entryKey="tx:summary" index={0}>
        <Card style={[rowStyle, { flexWrap: 'wrap', gap: 8, padding: 12 }]}>
          {(['income', 'expense', 'net'] as const).map(key => {
            const amount = summary?.[key];
            const ink = amount == null ? theme.text : key === 'expense' || (key === 'net' && amount < 0)
              ? theme.expense : theme.income;
            return <View key={key} style={{ flex: 1, minWidth: amount != null && Math.abs(amount) >= 10000000 ? 150 : 78, gap: 4 }}>
              <Text style={[textStyle, { fontSize: 13, fontWeight: '600', color: theme.muted }]}>{t('reports.' + key)}</Text>
              {amount != null
                ? <MoneyText amount={amount} currency="SYP" fitNumber
                    unitSize={11} color={ink} textStyle={{ fontSize: 15, fontWeight: '700' }} />
                : <Text style={[textStyle, { color: theme.muted }]}>
                    {hideAmounts ? HIDDEN_AMOUNT : amount === null ? t('rates.totalUnavailable') : '—'}
                  </Text>}
            </View>;
          })}
          {summary?.isPartialTotal && summary.net !== null && (
            <Text style={[textStyle, { width: '100%', color: theme.muted }]}>{t('rates.partialTotal')}</Text>
          )}
        </Card>
      </StaggerItem>
      <KeyboardAwareModal visible={showFilters} presentation="sheet" title={t('txList.filters')}
        onClose={() => setShowFilters(false)}
        footer={<Btn label={t('txList.showResults')} onPress={() => setShowFilters(false)} />}>
      {/* ── شريط تصنيف النوع: الكل · صرف · دخل · تحويل ── */}
      <Text
        style={{
          color: theme.muted,
          fontSize: 12,
          textAlign: align,
          writingDirection: writingDir,
        }}
      >
        {t('txList.kind')}
      </Text>
      <View style={{ ...rowStyle, gap: 8, flexWrap: 'wrap' }}>
        {kindOptions.map((option) => {
          const isAll = option.value === 'all';
          const selectedKind = isAll ? !filter.kind : filter.kind === option.value;
          return (
            <Chip
              key={option.value}
              label={option.label}
              active={selectedKind}
              onPress={() => patch({ kind: option.value === 'all' ? null : option.value })}
            />
          );
        })}
      </View>


          <Text style={{ color: theme.muted, fontSize: 12, textAlign: align, writingDirection: writingDir }}>
            {t('tx.account')}
          </Text>
          <ChipsRow>
            <Chip
              label={t('txList.allAccounts')}
              active={!filter.accountId}
              onPress={() => patch({ accountId: null })}
            />
            {db.accounts.map((account) => (
              <Chip
                key={account.id}
                label={shownName(account.id, account.name, locale)}
                active={filter.accountId === account.id}
                onPress={() => patch({ accountId: account.id })}
              />
            ))}
          </ChipsRow>

          <Text style={{ color: theme.muted, fontSize: 12, textAlign: align, writingDirection: writingDir }}>
            {t('tx.category')}
          </Text>
          <ChipsRow>
            <Chip
              label={t('txList.allCategories')}
              active={!filter.categoryId}
              onPress={() => patch({ categoryId: null })}
            />
            {db.categories.map((category) => (
              <Chip
                key={category.id}
                label={`${shownName(category.id, category.name, locale)}`}
                color={category.color}
                active={filter.categoryId === category.id}
                onPress={() => patch({ categoryId: category.id })}
              />
            ))}
          </ChipsRow>

          <Text style={{ color: theme.muted, fontSize: 12, textAlign: align, writingDirection: writingDir }}>
            {t('accounts.form.currency')}
          </Text>
          <ChipsRow>
            <Chip
              label={t('txList.allCurrencies')}
              active={!filter.currency}
              onPress={() => patch({ currency: null })}
            />
            {CURRENCY_ORDER.map((code: Currency) => (
              <Chip
                key={code}
                label={currencyLabel(code)}
                active={filter.currency === code}
                onPress={() => patch({ currency: code })}
              />
            ))}
          </ChipsRow>

          <View style={{ ...rowStyle, gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Field
                label={t('txList.dateFrom')}
                value={filter.from ?? ''}
                onChangeText={(text) => patch({ from: text.trim() || null })}
                placeholder="2026-01-01"
                autoCapitalize="none"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Field
                label={t('txList.dateTo')}
                value={filter.to ?? ''}
                onChangeText={(text) => patch({ to: text.trim() || null })}
                placeholder="2026-12-31"
                autoCapitalize="none"
              />
            </View>
          </View>

          {/*
            🔷 Phase 4B-8 — «مسح المرشِّحات» يظهر **فقط** عند وجود فلتر فعلي
            (`hasActiveFilters === true`). مع فلاتر فارغة لا شيء يُمسح، فالزر
            كان يشغل مساحة ويوهم بوجود حالة غير قائمة.
          */}
          {hasActiveFilters ? (
            <View style={{ ...rowStyle, justifyContent: 'center' }}>
              <ActionPill label={t('txList.clear')} tone="danger" onPress={clearFilters} />
            </View>
          ) : null}
      </KeyboardAwareModal>

      {/*
        🔷 4A-4: شريط «عرض 0 من 0» وزر «تحديد» يختفيان تماماً عندما لا توجد أي
        حركة مطابقة (`results.length === 0`) — لا شريط فارغ ولا زر تحديد بلا معنى.
      */}
      {results.length === 0 ? null : (
        <View style={{ ...rowStyle, alignItems: 'center', gap: 8, paddingHorizontal: 4 }}>
          <Text style={{ color: theme.muted, fontSize: 12, textAlign: align, flex: 1, writingDirection: writingDir }}>
            {t('tx.loadedCount', { n: page.items.length, total: results.length })}
          </Text>
        </View>
      )}

      {selectMode ? (
        <Card style={{ gap: 8 }}>
          <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13, textAlign: align, writingDirection: writingDir }}>
            {t('pdf.selectedCount', { n: selected.length })}
          </Text>
          <View style={{ ...rowStyle, gap: 8 }}>
            <Btn label={t('pdf.selectAll')} variant="soft" style={{ flex: 1 }} onPress={selectAllVisible} />
            <Btn
              label={t('pdf.multi')}
              style={{ flex: 1 }}
              disabled={selected.length === 0}
              onPress={exportSelected}
            />
          </View>
          <Btn
            label={t('pdf.cancelSelect')}
            variant="ghost"
            onPress={() => {
              setSelectMode(false);
              setSelected([]);
            }}
          />
          <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: align, writingDirection: writingDir }}>
            {t('pdf.maxNote', { n: MAX_MULTI_TX })}
          </Text>
        </Card>
      ) : null}
    </>
  );

  const list = (
    <View style={pane.frame}>
      <FlatList
        keyboardShouldPersistTaps="handled"
        renderScrollComponent={props => <KeyboardScrollView {...props} bottomOverlay={pane.bottomOverlay} />}
        contentContainerStyle={[pane.content, !selectMode && { paddingBottom: Number(pane.content.paddingBottom ?? 0) + 72 }]}
        showsVerticalScrollIndicator={false}
        data={blocks}
        initialNumToRender={INITIAL_TX_BLOCKS}
        maxToRenderPerBatch={INITIAL_TX_BLOCKS}
        windowSize={5}
        ListHeaderComponent={<View style={{ gap: 18 }}>{header}{controls}</View>}
        ListEmptyComponent={
          <Card style={{ gap: 10, marginTop: 18 }}>
            <Empty emoji="search" art="transactions" text={db.txs.length ? t('txList.empty') : t('txList.newWallet')}
              hint={db.txs.length ? t('txList.emptyHint') : t('txList.firstTx')} />
            {/*
              🔷 4A-4: الحالة الفارغة لا تترك المستخدم بلا مخرج — زر زمردي واحد
              `＋ تسجيل أول حركة` يفتح نموذج الحركة، بدل شريط «0 من 0» وزر «تحديد».
            */}
            <Btn
              label={db.txs.length ? t('txList.clear') : t('txList.firstTx')}
              icon={db.txs.length ? 'refresh' : 'plus'}
              variant="emerald"
              onPress={db.txs.length ? clearFilters : () => router.push({ pathname: '/tx-new', params: { kind: 'expense' } })}
            />
          </Card>
        }
        renderItem={({ item: group }) => (
          <View style={{ gap: 6, marginTop: group.first ? 18 : 0 }}>
            {group.first && <Text
              style={{
                color: theme.muted,
                fontSize: 11.5,
                fontWeight: '800',
                textAlign: align,
                writingDirection: writingDir,
                paddingVertical: 4,
              }}
            >
              {group.label}
            </Text>}
            <Card style={[
              { paddingVertical: 0, paddingHorizontal: 14 },
              !group.first && { borderTopWidth: 0, borderTopLeftRadius: 0, borderTopRightRadius: 0 },
              !group.last && { borderBottomWidth: 0, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
            ]}>
              {group.txs.map((tx, index) => (
                <View key={tx.id}>
                  {index > 0 || !group.first ? <Divider /> : null}
                  <StaggerItem entryKey={`tx:${tx.id}`} index={rowIndexById.get(tx.id) ?? 99}>
                    <TxRow
                      tx={tx}
                      selectMode={selectMode}
                      selected={selected.includes(tx.id)}
                      highlighted={isMasterDetail && selectedId === tx.id}
                      onLongPress={() => enterSelect(tx.id)}
                      onPress={() => pressTx(tx.id)}
                    />
                  </StaggerItem>
                </View>
              ))}
            </Card>
          </View>
        )}
        ListFooterComponent={page.hasMore ? (
          <Btn style={{ marginTop: 18 }}
            label={t('tx.loadMore')}
            icon="⌄"
            variant="soft"
            onPress={() => setLimit((current) => current + PAGE_SIZE)}
          />
        ) : undefined}
      />
    </View>
  );

  // Keep filters, list position and preview mounted when the split changes.
    const detail = selectedTx ? (
      <TransactionDetails inline id={selectedTx.id} onClose={() => setSelectedId(null)} />
    ) : (
      <MasterDetailPlaceholder
        emoji="file-text"
        text={t('masterDetail.txEmpty')}
        hint={t('masterDetail.emptyHint')}
      />
    );

    return (
      <ResponsiveNavigation overlay={!selectMode ? (
        <FloatingAddButton label={t('common.add')}
          onPress={() => router.push({ pathname: '/tx-new', params: { kind: 'expense' } })} />
      ) : null}>
        <ScreenTransition style={{ flex: 1 }} variant="sharedAxisX" rtl={isRTL}>
        <MasterDetailView
          master={list}
          detail={<PaneScroll contentStyle={{ justifyContent: 'flex-start' }}>{isMasterDetail ? detail : null}</PaneScroll>}
        />
        </ScreenTransition>
        {!isMasterDetail && selectedTx && <TransactionDetails id={selectedTx.id} onClose={() => setSelectedId(null)} />}
        {exportPreviewGate}
        <TabBar />
      </ResponsiveNavigation>
    );
}
