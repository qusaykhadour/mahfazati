import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Btn,
  Card,
  Chip,
  Divider,
  Empty,
  Field,
  Header,
  MoneyText,
  Screen,
  radius,
  useAppLayout,
  useTheme,
} from '../components/ui';
import {
  MasterDetailPlaceholder,
  MasterDetailView,
  PaneScroll,
  ResponsiveNavigation,
  useResponsiveLayout,
} from '../components/ResponsiveNavigation';
import { TabBar } from '../components/TabBar';
import { CURRENCIES, CURRENCY_ORDER, moneyText } from '../lib/money';
import { accountById, categoryById } from '../lib/selectors';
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
import { groupTxsByDay } from '../lib/tx-groups';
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
  const theme = useTheme();
  const { textStyle } = useAppLayout();
  const danger = tone === 'danger';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        // 🎯 v3.9.2: هدف لمس 48dp (كان 40) — قرص الإجراء الصغير
        minHeight: 48,
        minWidth: 48,
        justifyContent: 'center',
        paddingVertical: 9,
        paddingHorizontal: 12,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: theme.cardBorder ?? theme.border,
        backgroundColor: danger ? theme.expenseSoft : theme.cardAlt,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text
        style={[
          textStyle,
          {
            color: danger ? theme.expense : theme.primary,
            fontSize: 12,
            fontWeight: '800',
            textAlign: 'center',
          },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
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
    <ScrollView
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
  const db = useStore().db;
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
  const accent = tx.kind === 'income' ? theme.income : tx.kind === 'expense' ? theme.expense : theme.transfer;
  const soft =
    tx.kind === 'income' ? theme.incomeSoft : tx.kind === 'expense' ? theme.expenseSoft : theme.primarySoft;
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

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => ({
        ...rowStyle,
        alignItems: 'center',
        gap: 11,
        paddingVertical: 9,
        opacity: pressed ? 0.65 : 1,
        backgroundColor: selectMode && selected ? theme.primarySoft : highlighted ? theme.cardAlt : 'transparent',
        borderRadius: 10,
      })}
    >
      {selectMode ? (
        <Text style={{ fontSize: 15, textAlign: 'center', writingDirection: writingDir }}>
          {selected ? '✅' : '⬜'}
        </Text>
      ) : null}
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
        <Text style={{ fontSize: 17, textAlign: 'center', writingDirection: writingDir }}>{emoji}</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          style={{ color: theme.text, fontWeight: '800', fontSize: 14, textAlign: align, writingDirection: writingDir }}
          numberOfLines={1}
        >
          {title}
        </Text>
        <Text
          style={{ color: theme.muted, fontSize: 11.5, textAlign: align, writingDirection: writingDir }}
          numberOfLines={1}
        >
          {subtitle}
          {tx.note ? ` · ${tx.note}` : ''}
        </Text>
      </View>
      {/* عمود المبلغ على الحدّ التابع (trailing) — flex-end منطقي يتبع اتجاه الجذر، لا 'right' مكتوب */}
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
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
          textStyle={{ fontWeight: '900', fontSize: 14 }}
        />
        <Text style={{ color: theme.muted, fontSize: 10, textAlign: align, writingDirection: writingDir }}>
          {tx.date.slice(0, 10)}
        </Text>
      </View>
    </Pressable>
  );
}

/** صفّ «عنوان/قيمة» في عمود التفاصيل — محاذاة واتجاه كتابة صريحان من اللغة */
function DetailRow({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const align = textStyle.textAlign;
  const writingDirection = textStyle.writingDirection;
  return (
    <View style={[rowStyle, { alignItems: 'flex-start', gap: 10 }]}>
      <Text
        style={{ color: theme.muted, fontSize: 12, minWidth: 76, textAlign: align, writingDirection }}
      >
        {label}
      </Text>
      <Text
        style={{
          color: theme.text,
          fontSize: 13.5,
          fontWeight: '700',
          flex: 1,
          textAlign: align,
          writingDirection,
        }}
      >
        {value}
      </Text>
    </View>
  );
}

/**
 * تفاصيل حركة واحدة في عمود التفاصيل — تُشتق من السجل المحمّل أصلاً
 * (لا قراءة جديدة من التخزين ولا تصفية إضافية). المبالغ تحترم وضع إخفاء
 * الأرقام عبر `moneyText(..., { hidden })` فلا يتسرّب رقم إلى قارئ الشاشة.
 */
function TxDetail({ tx, onEdit }: { tx: Tx; onEdit: () => void }) {
  const theme = useTheme();
  const { isRTL, rowStyle, textStyle } = useAppLayout();
  const align = textStyle.textAlign;
  const { t, locale } = useI18n();
  const db = useStore().db;
  const hidden = db.settings.hideAmounts === true;
  const category = tx.kind === 'transfer' ? undefined : categoryById(db, tx.categoryId);
  const writingDir = textStyle.writingDirection;
  const title =
    tx.kind === 'transfer'
      ? t('home.kind.transfer')
      : category
        ? shownName(category.id, category.name, locale)
        : tx.kind === 'income'
          ? t('home.kind.income')
          : t('home.kind.expense');
  const emoji = tx.kind === 'transfer' ? '⇄' : category?.emoji ?? '📦';
  const accent = tx.kind === 'income' ? theme.income : tx.kind === 'expense' ? theme.expense : theme.transfer;
  const soft =
    tx.kind === 'income' ? theme.incomeSoft : tx.kind === 'expense' ? theme.expenseSoft : theme.primarySoft;
  /** الإشارة الدلالية للحركة تُمرَّر داخل عزل الاتجاه (forceSign) لا تُكتب خارجه */
  const movementSign: '+' | '-' | undefined =
    tx.kind === 'income' ? '+' : tx.kind === 'expense' ? '-' : undefined;
  const flowArrow = isRTL ? '←' : '→';
  const accountValue =
    tx.kind === 'transfer'
      ? `${accountLabel(db, tx.accountId, locale)} ${flowArrow} ${accountLabel(db, tx.toAccountId, locale)}`
      : accountLabel(db, tx.accountId, locale);
  const kindLabel = t(
    tx.kind === 'income' ? 'home.kind.income' : tx.kind === 'expense' ? 'home.kind.expense' : 'home.kind.transfer'
  );

  return (
    <Card style={{ gap: 12 }}>
      <View style={{ ...rowStyle, alignItems: 'center', gap: 10 }}>
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 15,
            backgroundColor: soft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontSize: 20, textAlign: 'center', writingDirection: writingDir }}>{emoji}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text
            style={{ color: theme.text, fontWeight: '900', fontSize: 16, textAlign: align, writingDirection: writingDir }}
            numberOfLines={2}
          >
            {title}
          </Text>
          <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: align, writingDirection: writingDir }}>
            {kindLabel}
          </Text>
        </View>
      </View>

      <MoneyText
        amount={tx.amount}
        currency={tx.currency}
        hidden={hidden}
        forceSign={movementSign}
        color={accent}
        textStyle={{ fontSize: 26, fontWeight: '900' }}
      />

      <Divider />

      <DetailRow label={t('csv.fieldAccount')} value={accountValue} />
      {category ? (
        <DetailRow
          label={t('csv.fieldCategory')}
          value={`${category.emoji} ${shownName(category.id, category.name, locale)}`}
        />
      ) : null}
      <DetailRow label={t('csv.fieldDate')} value={tx.date.slice(0, 10)} />
      {tx.note ? <DetailRow label={t('csv.fieldNote')} value={tx.note} /> : null}

      <Btn label={t('common.edit')} icon="✏️" onPress={onEdit} />
    </Card>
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

  const [filter, setFilter] = useState<TxFilter>(EMPTY_FILTER);
  const [showFilters, setShowFilters] = useState(false);
  /** الحركة المعروضة في عمود التفاصيل (وضع اللوحي فقط — لا أثر على الهاتف) */
  const [selectedId, setSelectedId] = useState<string | null>(null);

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
    () => ({ accounts: db.accounts, categories: db.categories, hideAmounts }),
    [db.accounts, db.categories, hideAmounts]
  );
  const results = useMemo(() => filterTxs(db.txs, filter, ctx), [db.txs, filter, ctx]);
  /** نافذة العرض: نتائج التصفية مقصوصة على limit — مصدر واحد للحقيقة للتجميع والعدّ */
  const page = useMemo(() => paginateTxs(results, 0, limit), [results, limit]);
  /** 🗓️ مجموعات يومية بعناوين «حركات اليوم / الأمس / التاريخ» — الأحدث أولاً */
  const groups = useMemo(() => groupTxsByDay(page.items, locale), [page.items, locale]);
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
        const stamp = new Date().toISOString().slice(0, 10);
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

  const kindOptions: { value: TxKindFilter | 'all'; label: string; emoji?: string }[] = [
    { value: 'all', label: t('txList.kindAll') },
    { value: 'expense', label: t('tx.kindExpense'), emoji: '➖' },
    { value: 'income', label: t('tx.kindIncome'), emoji: '➕' },
    { value: 'transfer', label: t('tx.kindTransfer'), emoji: '⇄' },
  ];

  /**
   * اختيار صفّ: في وضع التحديد المتعدد يبدّل التحديد، وعلى اللوحي يعرض
   * التفاصيل في العمود الثاني، وعلى الهاتف يفتح شاشة التعديل كما كان.
   */
  const pressTx = (id: string) => {
    if (selectMode) {
      toggleSelect(id);
      return;
    }
    if (isMasterDetail) {
      setSelectedId(id);
      return;
    }
    router.push({ pathname: '/tx-edit', params: { id } });
  };

  /**
   * 🔷 v4.0.0 / Phase 4A-2 — «الحركات» صارت تبويباً جذرياً في الشريط السفلي
   * وفي الـRail، فترويستها `Header` كبقية التبويبات (لا سهم رجوع يخرج من تبويب
   * جذري). رابط البحث العميق `?focus=search` بقي يعمل كما هو.
   */
  const header = <Header title={t('txList.title')} subtitle={t('txList.subtitle')} />;

  /** البحث الشامل + النطاق الزمني + شرائح النوع + لوحة المرشِّحات + العدّاد + التحديد */
  const controls = (
    <>
      <Field
        value={filter.text ?? ''}
        onChangeText={(text) => patch({ text })}
        placeholder={t('txList.searchPh')}
        autoCorrect={false}
        autoFocus={focusSearch}
        returnKeyType="search"
      />

      {/* ── فلتر النطاق الزمني: اليوم · الأسبوع · الشهر · الكل (كل قرص ≥ 48dp) ── */}
      <Text
        style={{
          color: theme.muted,
          fontSize: 12,
          textAlign: align,
          writingDirection: writingDir,
        }}
      >
        {t('txList.range')}
      </Text>
      <View style={{ ...rowStyle, gap: 8, flexWrap: 'wrap' }}>
        {TX_RANGES.map((range) => (
          <Chip
            key={range}
            label={t(RANGE_LABEL[range])}
            active={(filter.range ?? 'all') === range}
            onPress={() => patch({ range })}
          />
        ))}
      </View>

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
              label={`${option.emoji ? `${option.emoji} ` : ''}${option.label}`}
              active={selectedKind}
              onPress={() => patch({ kind: option.value === 'all' ? null : option.value })}
            />
          );
        })}
      </View>

      <Pressable onPress={() => setShowFilters((value) => !value)} accessibilityRole="button">
        <Card style={{ paddingVertical: 12 }}>
          <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 16, textAlign: 'center', writingDirection: writingDir }}>🎛️</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13, textAlign: align, writingDirection: writingDir }}>
                {t('txList.filters')}
              </Text>
              <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: align, writingDirection: writingDir }}>
                {/*
                  🔷 4B-8: عند غياب أي فلتر لا نعرض «مسح المرشِّحات» كعنوان فرعي
                  للبطاقة (كان يبدو كزرّ دائم بلا وظيفة) — نُظهر حالة صريحة هادئة.
                */}
                {hasActiveFilters
                  ? t('txList.activeFilters', { n: isolateBidi(String(active)) })
                  : t('txList.filtersNone')}
              </Text>
            </View>
            <Text style={{ color: theme.primary, fontWeight: '800', fontSize: 15, textAlign: 'center', writingDirection: writingDir }}>
              {showFilters ? '⌃' : '⌄'}
            </Text>
          </View>
        </Card>
      </Pressable>

      {showFilters ? (
        <Card form style={{ gap: 12 }}>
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
                label={`${category.emoji} ${shownName(category.id, category.name, locale)}`}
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
                label={`${CURRENCIES[code].flag} ${currencyLabel(code)}`}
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
        </Card>
      ) : null}

      {/*
        🔷 4A-4: شريط «عرض 0 من 0» وزر «تحديد» يختفيان تماماً عندما لا توجد أي
        حركة مطابقة (`results.length === 0`) — لا شريط فارغ ولا زر تحديد بلا معنى.
      */}
      {results.length === 0 ? null : (
        <View style={{ ...rowStyle, alignItems: 'center', gap: 8, paddingHorizontal: 4 }}>
          <Text style={{ color: theme.muted, fontSize: 12, textAlign: align, flex: 1, writingDirection: writingDir }}>
            {t('tx.loadedCount', { n: page.items.length, total: results.length })}
          </Text>
          {!selectMode ? (
            /* «تحديد» قرص واضح بدل نص قابل للنقر بلا حدود */
            <ActionPill
              label={`☑️ ${t('pdf.select')}`}
              onPress={() => setSelectMode(true)}
            />
          ) : null}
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

  /** القائمة نفسها — تُستخدم بلا تغيير في الهاتف وعمود القائمة على اللوحي */
  const list = (
    <>
      {groups.length === 0 ? (
        <Card style={{ gap: 10 }}>
          <Empty emoji="🔍" text={t('txList.empty')} hint={t('txList.emptyHint')} />
          {/*
            🔷 4A-4: الحالة الفارغة لا تترك المستخدم بلا مخرج — زر زمردي واحد
            `＋ تسجيل أول حركة` يفتح نموذج الحركة، بدل شريط «0 من 0» وزر «تحديد».
          */}
          <Btn
            label={t('txList.firstTx')}
            icon="＋"
            variant="emerald"
            onPress={() => router.push({ pathname: '/tx-new', params: { kind: 'expense' } })}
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
                textAlign: align,
                writingDirection: writingDir,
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
                  selectMode={selectMode}
                  selected={selected.includes(tx.id)}
                  highlighted={isMasterDetail && selectedId === tx.id}
                  onLongPress={() => enterSelect(tx.id)}
                  onPress={() => pressTx(tx.id)}
                />
              </View>
            ))}
          </Card>
        ))
      )}

      {/* زر التحميل التدريجي: يظهر فقط إذا بقي في التصفية أكثر من المعروض */}
      {page.hasMore ? (
        <Btn
          label={t('tx.loadMore')}
          icon="⌄"
          variant="soft"
          onPress={() => setLimit((current) => current + PAGE_SIZE)}
        />
      ) : null}
    </>
  );

  // لوحي: عمودان — القائمة (42%) في جهة البداية والتفاصيل (58%) بعدها
  if (isMasterDetail) {
    const detail = selectedTx ? (
      <TxDetail
        tx={selectedTx}
        onEdit={() => router.push({ pathname: '/tx-edit', params: { id: selectedTx.id } })}
      />
    ) : (
      <MasterDetailPlaceholder
        emoji="📄"
        text={t('masterDetail.txEmpty')}
        hint={t('masterDetail.emptyHint')}
      />
    );

    return (
      <ResponsiveNavigation>
        <MasterDetailView
          master={<PaneScroll>{header}{controls}{list}</PaneScroll>}
          detail={<PaneScroll contentStyle={{ justifyContent: 'flex-start' }}>{detail}</PaneScroll>}
        />
        {exportPreviewGate}
        {/*
          🔷 4A-4: `TabBar` يُركَّب في مسار اللوحي أيضاً («أظهر TabBar دائماً»).
          على العرض >= 768dp يُرجع `TabBar` قيمة `null` تلقائياً لأن الـRail
          يتولّى التنقّل — فلا يظهر شريط مزدوج.
        */}
        <TabBar />
      </ResponsiveNavigation>
    );
  }

  // هاتف (وأي عرض < 768dp): نفس الشاشة السابقة حرفياً
  return (
    <ResponsiveNavigation>
      {/*
        🔷 v4.0.0 / Phase 4A-2 (إصلاح في 4A-3): «الحركات» صارت تبويباً جذرياً،
        فيجب أن يرافقها شريط التنقّل السفلي مثل بقية التبويبات — بدونه لا يستطيع
        مستخدم الهاتف مغادرة الشاشة إلا بزر الرجوع النظامي. على اللوحي يُرجع
        `TabBar` قيمة `null` تلقائياً (الـRail يتولّى التنقّل).
      */}
      <View style={{ flex: 1 }}>
        <Screen>
          {header}
          {controls}
          {list}
        </Screen>
        <TabBar />
      </View>
      {exportPreviewGate}
    </ResponsiveNavigation>
  );
}
