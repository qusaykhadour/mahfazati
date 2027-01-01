import { jadeHeader } from '../theme/design-tokens';
import { MotionPress, ScreenTransition, StaggerItem } from '../components/JadeMotion';
import { HIDDEN_AMOUNT } from '../lib/privacy';
import { jadeSurfaces } from '../theme/design-tokens';
import { wholePercentages } from '../lib/whole-percentages';
import { AppIcon, resolveAppIconName } from '../components/AppIcon';
import React, { useMemo, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { Text } from '../components/AppText';
import { TabBar } from '../components/TabBar';
import { ResponsiveNavigation, useResponsiveLayout } from '../components/ResponsiveNavigation';
import { PieChart } from '../components/PieChart';
import {
  Card,
  Chip,
  Divider,
  Empty,
  Header,
  MoneyText,
  ProgressBar,
  RoyalPanel,
  Screen,
  SectionTitle,
  useAppLayout,
} from '../components/ui';
import { CURRENCY_ORDER, fromSypMinor, moneyText, rateQuote } from '../lib/money';
import { LineChart } from '../components/LineChart';
import { RateChart } from '../components/RateChart';
import { monthlyCompare } from '../lib/monthly-compare';
import { localMonthKey } from '../lib/date-time';
import { monthlyStatementHtml } from '../lib/export';
import { ReportPreviewModal } from '../components/ReportPreviewModal';
import { LocalInsightsCard } from '../components/LocalInsightsCard';
import { getProfileScope } from '../lib/storage';
import { reportPreviewTitle } from '../lib/report-preview';
import { sharePdf } from '../lib/share';
import { guardPlaintextExport } from '../lib/pdf-guard';
import { requestExportProof } from '../components/ExportProof';
import { getActiveProfileId, listProfiles } from '../lib/profiles';
import type { Currency } from '../lib/types';
import {
  categoryBreakdown,
  expensePieSlices,
  monthLabel,
  shiftMonth,
  monthlySeries,
  type TotalStatus,
} from '../lib/selectors';
import { topCategoriesForYear, yearSummaries } from '../lib/analytics';
import type { YearSummary } from '../lib/analytics';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { isUntouchedDefault, localizeDefaultName } from '../lib/default-names';
import { getContentMaxWidth, tilePalette } from '../theme/design-tokens';
import { isolateBidi } from '../lib/rtl';

/** اسم تصنيف معروض: يُترجم فقط إن كان افتراضياً ولم يعدّله المستخدم */
function shownName(id: string, storedName: string, locale: string): string {
  return isUntouchedDefault(id, storedName)
    ? localizeDefaultName(id, storedName, locale)
    : storedName;
}

/** صف سنة في «مقارنة السنوات»: ملخّص السنة + أعلى تصنيفاتها + الفرق عن السنة السابقة */
interface YearRow extends YearSummary {
  top: Array<{ id: string; name: string; color: string; totalSypMinor: number }>;
  deltaPct: number | null;
}

function incomplete(status: TotalStatus = 'complete') {
  return status !== 'complete';
}

function comparableNet(row?: YearSummary) {
  return row && !incomplete(row.netStatus) ? row.netSypMinor : null;
}

export default function ReportsScreen() {
  const { isRTL, rowStyle, textStyle } = useAppLayout();
  const alignText = textStyle.textAlign;
  const writingDir = textStyle.writingDirection;
  const { t, currencyLabel, locale } = useI18n();
  const { db, theme } = useStore();
  const { width } = useWindowDimensions();
  const contentMaxWidth = getContentMaxWidth(width);
  const { isMasterDetail: twoColumns } = useResponsiveLayout();
  const now = new Date();
  const currentMonth = localMonthKey(now);
  const [selectedMonth, setMonth] = useState<string | null>(null);
  const month = selectedMonth ?? currentMonth;
  const atCurrentMonth = month >= currentMonth;
  const [rateCurrency, setRateCurrency] = useState<Currency>('USD');
  const hide = db.settings.hideAmounts === true;

  /**
   * اتجاه الكتابة الصريح لكل نص يأتي من `textStyle` (لغة التطبيق).
   * `textAlign` وحدها لا تكفي: الأرقام والتواريخ في سطر عربي يعيد bidi ترتيبها
   * إذا لم يُثبَّت `writingDirection` على نفس النص.
   */

  const compare = useMemo(() => monthlyCompare(db, month), [db, month]);
  const totals = compare.current;
  const hasUsdRate = rateQuote(db.settings, 'USD').buy > 0;
  const slices = useMemo(() => expensePieSlices(db, month), [db, month]);
  const incomeSlices = useMemo(() => categoryBreakdown(db, 'income', month), [db, month]);

  const pctLabel = (value: number | null) =>
    hide ? HIDDEN_AMOUNT : value == null ? null : `${value > 0 ? '+' : ''}${value}%`;

  // A rate update can change availability even when the transaction count is unchanged.
  const years = useMemo(() => yearSummaries(db, 10), [db]);

  const yearRows = useMemo<YearRow[]>(() => {
    const byYear = new Map(years.map((summary) => [summary.year, summary]));
    return years.map((summary) => {
      const previous = comparableNet(byYear.get(summary.year - 1));
      const current = comparableNet(summary);
      const deltaPct = current !== null && previous !== null && previous !== 0
        ? Math.round(((current - previous) / Math.abs(previous)) * 100) : null;
      return {
        ...summary,
        top: incomplete(summary.expenseStatus) ? [] : topCategoriesForYear(db, summary.year, 3),
        deltaPct,
      };
    });
  }, [db, years]);

  /** أكبر صافي (بالقيمة المطلقة) — مرجع طول أشرطة السنوات، بلا قسمة على صفر */
  const maxAbsNet = useMemo(
    () => Math.max(1, ...yearRows.map(comparableNet).filter(value => value !== null).map(Math.abs)),
    [yearRows]
  );

  const { incomeMinor: income, expenseMinor: expense, netMinor: net } = totals;
  const neutralNet = hide || net === null || incomplete(totals.netStatus);

  const tile = tilePalette[theme.name];
  const chartColors = [theme.primary,theme.transfer,tile.goal,tile.warn,theme.expense,theme.income,theme.text,theme.muted];
  const chartSlices = slices.map((slice,index) => ({ value: slice.total,
    color: index === 7 ? theme.muted : chartColors[index] }));
  const percentages = wholePercentages(slices.map(slice => slice.total));
  const hasData = expense !== null && slices.length > 0;

  /**
   * أسهم التنقّل بين الشهور تتبع اتجاه القراءة:
   * عربي (rtl): السابق يميناً بسهم › والقادم يساراً بسهم ‹ — والعكس بالإنجليزية.
   */
  const prevArrow = isRTL ? 'chevron-right' : 'chevron-left';
  const nextArrow = isRTL ? 'chevron-left' : 'chevron-right';


  /**
   * 🔷 Phase 4B-7 — أزرار التنقّل بين الأشهر بالهوية الملكية: خلفية زمردية ناعمة
   * (`addSurface` بشفافية عبر السطح) وإطار ذهبي رقيق بدل بطاقة رمادية باهتة،
   * وهدف لمس 48dp. الشكل واحد للزرّين في اللغتين، والسهم داخل عزل اتجاهي كي
   * لا ينقلبه bidi.
   */
  const monthNavStyle = { ...jadeHeader, width: 36, height: 36, borderRadius: 12 };

  /** زر «الشهر السابق» (shiftMonth −1) */
  const prevMonthButton = (
    <Pressable
      onPress={() => setMonth(shiftMonth(month, -1))}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={t('reports.changeMonth')}
      style={monthNavStyle}
    >
      <AppIcon name={prevArrow} color={theme.text} size={22} />
    </Pressable>
  );

  /** زر «الشهر التالي» (shiftMonth +1) */
  const nextMonthButton = (
    <Pressable
      onPress={() => {
        const next = shiftMonth(month, 1);
        setMonth(next === currentMonth ? null : next);
      }}
      disabled={atCurrentMonth}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={t('reports.changeMonth')}
      accessibilityState={{ disabled: atCurrentMonth }}
      style={[monthNavStyle, { opacity: atCurrentMonth ? 0.35 : 1 }]}
    >
      <AppIcon name={nextArrow} color={theme.text} size={22} />
    </Pressable>
  );

  /**
   * 📄 v3.9.1: كشف الشهر يُفتح في **معاينة** أولاً، ولا تُفتح نافذة المشاركة
   * النظامية تلقائياً. حارس التصدير (إثبات الحضور عند إخفاء المبالغ) ينتقل إلى
   * لحظة «مشاركة» — فلا يُنتج ملف غير مشفّر بلا قرار صريح.
   */
  const [preview, setPreview] = useState<{
    html: string;
    title: string;
    fileName: string;
  } | null>(null);
  const [reportError, setReportError] = useState('');

  const exportMonthlyPdf = () => {
    setReportError('');
    void (async () => {
      try {
        const [profiles, activeId] = await Promise.all([listProfiles(), getActiveProfileId()]);
        const profileName = profiles.find((profile) => profile.id === activeId)?.name;
        const html = monthlyStatementHtml(db, month, { locale, profileName, reveal: true });
        setPreview({
          html,
          title: reportPreviewTitle('monthly', locale, monthLabel(month, locale)),
          fileName: `mahfazati-statement-${month}.pdf`,
        });
      } catch {
        setReportError(t('pdf.failed'));
      }
    })();
  };

  /** المشاركة بإرادة المستخدم: حارس التصدير ثم sharePdf (ينظّف المؤقت بنفسه) */
  const sharePreview = async (): Promise<boolean> => {
    if (!preview) return false;
    const allowed = await guardPlaintextExport({
      kind: 'pdf',
      hideAmounts: db.settings.hideAmounts === true,
      t,
      verify: () => requestExportProof('pdf'),
    });
    if (!allowed) return false;
    return sharePdf(preview.html, preview.fileName);
  };

  return (
    <ResponsiveNavigation>
      <View style={{ flex: 1 }}>
      <ScreenTransition style={{ flex: 1 }} variant="sharedAxisX" rtl={isRTL}>
      <Screen>
        <View
          style={{
            width: '100%',
            maxWidth: contentMaxWidth > 0 ? contentMaxWidth : undefined,
            alignSelf: 'center',
            gap: 14,
          }}
        >
        <View style={[rowStyle,{flexDirection:twoColumns?rowStyle.flexDirection:'column', gap:twoColumns?24:18}]}>
          <View style={{gap:18,width:twoColumns?384:undefined,flexShrink:1,minWidth:twoColumns?320:0}}>
        <Header title={t('reports.title')} right={
          <MotionPress onPress={exportMonthlyPdf} accessibilityRole="button" accessibilityLabel={t('pdf.monthly')}
          hitSlop={6} style={jadeHeader}>
            <AppIcon name="file-down" color={jadeSurfaces[theme.name].label} size={22} />
          </MotionPress>
        } />

        {/* «الشهر السابق» يميناً في العربية (أول ابن في صف rtl يظهر يميناً) وبالعكس بالإنجليزية */}
          <StaggerItem entryKey="reports:month" index={0}>
          <Card style={[rowStyle, { alignItems: 'center', gap: 12, padding: 14 }]}>
          {prevMonthButton}
          <View style={{ flex: 1, alignItems: 'center', gap: 1 }}>
            <Text style={{ color: theme.text, fontWeight: '800', fontSize: 15, textAlign: 'center', writingDirection: writingDir }}>
              {isolateBidi(monthLabel(month, locale))}
            </Text>
            <Text style={{ color: theme.muted, fontSize: 11, textAlign: 'center', writingDirection: writingDir }}>
              {t('reports.changeMonth')}
            </Text>
          </View>
          {nextMonthButton}
          </Card>
          </StaggerItem>

        {reportError ? (
          <Text style={{ color: theme.expense, fontSize: 12, textAlign: alignText, writingDirection: writingDir }}>
            {reportError}
          </Text>
        ) : null}

        <StaggerItem entryKey="reports:summary" index={1}>
        <RoyalPanel style={{ gap: 12, padding: 16 }}>
          <View style={[rowStyle, {gap:12}]}>
            {([income,expense] as const).map((value, index) => {
              const kind = index === 0 ? 'income' : 'expense';
              const usd = !hide && value !== null && hasUsdRate ? fromSypMinor(value, 'USD', db.settings) : null;
              return <React.Fragment key={kind}>
                {index===1 && <View style={{width:1,backgroundColor:theme.border}} />}
                <View style={{flex:1,minWidth:0,gap:3}}>
                <View style={[rowStyle, { alignItems: 'center', gap: 6 }]}>
                  <AppIcon name={index ? 'arrow-down-left' : 'arrow-up-right'} size={18}
                    color={index ? theme.expense : theme.income} />
                  <Text style={[textStyle,{color:theme.text,fontWeight:'600',fontSize:13,flexShrink:1}]}>
                    {t(index ? 'reports.expense':'reports.income')}
                  </Text>
                </View>
                   {hide ? <Text style={[textStyle, { color: theme.text, fontSize: 16 }]}>{HIDDEN_AMOUNT}</Text>
                     : value === null ? <Text style={[textStyle, { color: theme.muted }]}>{t('rates.totalUnavailable')}</Text>
                     : <>
                       <MoneyText amount={value} currency="SYP" fitNumber textStyle={{fontWeight:'600',fontSize:16}} />
                       {totals[`${kind}Status`] === 'partial' && (
                         <Text style={[textStyle, { color: theme.muted, fontSize: 12 }]}>{t('rates.partialTotal')}</Text>
                       )}
                       {usd !== null ? <MoneyText amount={usd} currency="USD" fitNumber
                         color={theme.muted} textStyle={{fontWeight:'600',fontSize:15}} />
                         : <Text style={[textStyle, { color: theme.muted }]}>{t('rates.totalUnavailable')}{' · USD'}</Text>}
                     </>}
                </View>
              </React.Fragment>;
            })}
          </View>
          <Divider />
            <View style={[rowStyle, { alignItems:'center', gap:10, padding:12, borderRadius:16, borderWidth:1,
              borderColor: neutralNet ? theme.border : net < 0 ? theme.expense : theme.income,
              backgroundColor: neutralNet ? theme.cardAlt : net < 0 ? theme.expenseSoft : theme.incomeSoft }]}>
            <Text style={[textStyle,{color:theme.text,fontSize:13}]}>{t('reports.net')}</Text>
             {hide || net === null ? (
               <Text style={[textStyle, { flex: 1, color: theme.muted, fontSize: 16 }]}>
                 {hide ? HIDDEN_AMOUNT : t('rates.totalUnavailable')}
               </Text>
             ) : <MoneyText amount={net} currency="SYP" fitNumber align="end" style={{flex:1}}
               sign={net>0} color={neutralNet ? theme.muted : net<0?theme.expense:theme.income} textStyle={{fontSize:16,fontWeight:'600'}} />}
          </View>
          {!hide && totals.netStatus === 'partial' && (
            <Text accessibilityLiveRegion="polite" style={[textStyle, { color: theme.muted, fontSize: 13 }]}>
              {t('rates.partialTotal')}
            </Text>
          )}
        </RoyalPanel>
        </StaggerItem>
        {!hide && hasData ? (
          <StaggerItem entryKey="reports:categories" index={2}>
          <Card style={{gap:10}}>
            <SectionTitle right={<Text style={{color:theme.primary,fontSize:13,fontVariant:['tabular-nums']}}>
              {percentages.reduce((sum, value) => sum + value, 0)}%
            </Text>}>{t('reports.byCategory')}</SectionTitle>
            {totals.expenseStatus === 'partial' && (
              <Text style={[textStyle, { color: theme.muted, fontSize: 12 }]}>{t('rates.partialTotal')}</Text>
            )}
            <View style={{alignItems:'center',justifyContent:'center',marginTop:6,marginBottom:16}}>
              <PieChart slices={chartSlices} hide={hide} size={202} thickness={25.25} />
              <View style={{position:'absolute',alignItems:'center',width:134,gap:4}}>
                <Text style={{color:theme.muted,fontSize:13,textAlign:'center'}}>{t('reports.expenseTotal')}</Text>
                <MoneyText amount={expense} currency="SYP" fitNumber align="center" style={{width:'100%'}}
                  textStyle={{fontWeight:'600',fontSize:15}} />
              </View>
            </View>
            {slices.map((slice,index)=>(
              <View key={slice.categoryId} style={[rowStyle,{minHeight:66,alignItems:'center',gap:10,
                borderTopColor:theme.border,borderTopWidth:index?1:0}]}>
                <View style={{width:10,height:10,borderRadius:5,backgroundColor:chartSlices[index].color}} />
                <Text style={[textStyle,{flex:1,fontSize:15,color:theme.text}]}>
                  {shownName(slice.categoryId,slice.name,locale)} · {isolateBidi(percentages[index]+'%')}
                </Text>
                <MoneyText amount={slice.total} currency="SYP" fitNumber align="end" style={{maxWidth:'52%'}}
                  textStyle={{fontWeight:'600',fontSize:15}} />
              </View>
            ))}
          </Card>
          </StaggerItem>
        ) : hide || expense === null ? null : (
          <Card><Empty emoji="chart-pie" art="reports" text={t('reports.noExpenses')} hint={t('reports.noExpensesHint')} /></Card>
        )}
          </View>
          <View style={{gap:18,flex:twoColumns?1:undefined,minWidth:twoColumns?400:0}}>
            <StaggerItem entryKey="reports:trend" index={3}>
            <Card style={{gap:14}}>
              <SectionTitle>{isolateBidi(t('reports.trend'))}</SectionTitle>
              <LineChart data={hide ? [] : monthlySeries(db, 6, now)} hide={hide} />
            </Card>
            </StaggerItem>
        <SectionTitle>{t('reports.ratesTitle')}</SectionTitle>
        <StaggerItem entryKey="reports:rates" index={4}>
        <Card style={{ gap: 10 }}>
          <View style={{ ...rowStyle, flexWrap: 'wrap', gap: 8 }}>
            {CURRENCY_ORDER.filter(code => code !== 'SYP').map((code) => (
              <Chip
                key={code}
                label={currencyLabel(code)}
                active={rateCurrency === code}
                onPress={() => setRateCurrency(code)}
              />
            ))}
          </View>
          <RateChart
            history={db.rateHistory}
            currency={rateCurrency}
            market={db.settings.preferredMarket}
            hide={hide}
          />
        </Card>
        </StaggerItem>
        <Text
          style={{
            color: theme.muted,
            fontSize: 12,
            textAlign: alignText,
            writingDirection: writingDir,
            paddingHorizontal: 4,
          }}
        >
          {t('reports.allSyp')}
        </Text>
        <SectionTitle
          right={<Text style={{ color: theme.muted, fontSize: 11, textAlign: alignText, writingDirection: writingDir }}>{t('reports.vsPrevious')}</Text>}
        >
          {t('reports.compareTitle')}
        </SectionTitle>
        <StaggerItem entryKey="reports:compare" index={5}>
        <Card style={{ gap: 11 }}>
          <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
            {t('reports.compareSub')}
          </Text>
          <View style={{ ...rowStyle, flexWrap: 'wrap', gap: 8 }}>
            {[
              {
                key: 'income',
                label: t('reports.incomeChange'),
                value: compare.incomeChangePct,
                unpriced: incomplete(totals.incomeStatus) || incomplete(compare.previous.incomeStatus),
                tone: theme.income,
              },
              {
                key: 'expense',
                label: t('reports.expenseChange'),
                value: compare.expenseChangePct,
                unpriced: incomplete(totals.expenseStatus) || incomplete(compare.previous.expenseStatus),
                tone: theme.expense,
              },
            ].map((row) => {
              const label = pctLabel(row.value);
              return (
                <View
                  key={row.key}
                  style={{
                    flexGrow: 1, flexBasis: 100,
                    gap: 3,
                    paddingVertical: 9,
                    paddingHorizontal: 10,
                    borderRadius: 14,
                    backgroundColor: theme.cardAlt,
                  }}
                >
                  <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: alignText, writingDirection: writingDir }}>
                    {row.label}
                  </Text>
                  <Text
                    style={{
                      color: !hide && label ? row.tone : theme.muted,
                      fontWeight: '900',
                      fontSize: 14,
                      textAlign: alignText,
                      writingDirection: writingDir,
                    }}
                  >
                    {label ?? (row.unpriced ? t('rates.totalUnavailable') : '—')}
                  </Text>
                </View>
              );
            })}
            <View
              style={{
                flexGrow: 1, flexBasis: 190, flexShrink: 1,
                gap: 3,
                paddingVertical: 9,
                paddingHorizontal: 10,
                borderRadius: 14,
                backgroundColor: theme.cardAlt,
              }}
            >
              <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: alignText, writingDirection: writingDir }}>
                {t('reports.netChange')}
              </Text>
              {hide || compare.netChangeMinor === null ? (
                <Text style={[textStyle, { color: theme.muted, fontSize: 13 }]}>
                  {hide ? HIDDEN_AMOUNT : incomplete(totals.netStatus) || incomplete(compare.previous.netStatus)
                    ? t('rates.totalUnavailable') : '—'}
                </Text>
              ) : <MoneyText
                amount={compare.netChangeMinor}
                currency="SYP"
                sign
                color={compare.netChangeMinor >= 0 ? theme.income : theme.expense}
                fitNumber
                textStyle={{ fontWeight: '900', fontSize: 13 }}
              />}
            </View>
          </View>

          {!hide && compare.categories.length > 0 ? (
            <>
              <Text style={{ color: theme.text, fontWeight: '800', fontSize: 12.5, textAlign: alignText, writingDirection: writingDir }}>
                {t('reports.categoryDeltas')}
              </Text>
              {compare.categories.slice(0, 6).map((row) => {
                const label = pctLabel(row.changePct);
                return (
                  <View
                    key={row.categoryId}
                    style={{ ...rowStyle, alignItems: 'center', gap: 8 }}
                  >
                    <AppIcon name={resolveAppIconName(row.emoji)} color={theme.primary} size={20} />
                    <Text
                      style={{ color: theme.text, fontSize: 12.5, flex: 1, textAlign: alignText, writingDirection: writingDir }}
                      numberOfLines={2}
                    >
                      {shownName(row.categoryId, row.name, locale)}
                    </Text>
                    <View style={{ maxWidth: '65%', gap: 2, alignItems: locale === 'ar' ? 'flex-start' : 'flex-end' }}>
                      <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
                        {row.currentMinor === null ? t('rates.totalUnavailable') : moneyText(row.currentMinor, 'SYP')}
                      </Text>
                      {row.currentMinor !== null && <Text
                        style={{
                          color: label == null || row.deltaMinor === null ? theme.muted : row.deltaMinor > 0 ? theme.expense : theme.income,
                          fontSize: 11,
                          fontWeight: '800',
                          minWidth: 46,
                          textAlign: alignText,
                          writingDirection: writingDir,
                        }}
                      >
                        {row.currentStatus === 'partial' ? t('rates.partialTotal')
                          : incomplete(row.previousStatus) ? t('rates.totalUnavailable')
                          : label ?? t('reports.newCategory')}
                      </Text>}
                    </View>
                  </View>
                );
              })}
            </>
          ) : null}
        </Card>
        </StaggerItem>
        {/* ===== مقارنة السنوات: آخر 10 سنوات مالية بعملة الأساس (الليرة) ===== */}
        <SectionTitle>{t('analytics.title')}</SectionTitle>
        <StaggerItem entryKey="reports:years" index={6}>
        <Card style={{ gap: 12 }}>
          <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
            {t('analytics.note')}
          </Text>

          {hide ? <Text style={{ color: theme.muted }}>{HIDDEN_AMOUNT}</Text> : yearRows.length === 0 ? (
            <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText, writingDirection: writingDir }}>
              {t('reports.noExpensesHint')}
            </Text>
          ) : (
            yearRows.map((row, index) => {
              const deltaLabel = pctLabel(row.deltaPct);
              const annualNet = comparableNet(row);
              const netTone = annualNet === null ? theme.muted : annualNet >= 0 ? theme.income : theme.expense;
              return (
                <View key={row.year} style={{ gap: 8 }}>
                  {index > 0 ? <Divider /> : null}

                  {/* عنوان السنة + عدد الحركات + تغيّر الصافي عن السنة السابقة */}
                  <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
                    <Text
                      style={{
                        color: theme.text,
                        fontWeight: '900',
                        fontSize: 13.5,
                        flex: 1,
                        textAlign: alignText,
                        writingDirection: writingDir,
                      }}
                    >
                      {t('analytics.year', { y: row.year })}
                    </Text>
                    <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: alignText, writingDirection: writingDir }}>
                      {t('accounts.txs', { n: row.txCount })}
                    </Text>
                    <Text
                      style={{
                        color: row.deltaPct == null ? theme.muted : row.deltaPct >= 0 ? theme.income : theme.expense,
                        fontSize: 11,
                        fontWeight: '800',
                        minWidth: 46,
                        textAlign: alignText,
                        writingDirection: writingDir,
                      }}
                    >
                      {deltaLabel == null ? '—' : `Δ ${deltaLabel}`}
                    </Text>
                  </View>

                  {/* دخل / مصروف / صافي السنة بالليرة — يحترم وضع إخفاء المبالغ */}
                  <View style={{ ...rowStyle, flexWrap: 'wrap', gap: 6 }}>
                    {[
                      { key: 'income', label: t('reports.income'), value: row.incomeSypMinor, status: row.incomeStatus, tone: theme.income },
                      { key: 'expense', label: t('reports.expense'), value: row.expenseSypMinor, status: row.expenseStatus, tone: theme.expense },
                      { key: 'net', label: t('reports.net'), value: row.netSypMinor, status: row.netStatus, tone: netTone },
                    ].map((cell) => (
                      <View
                        key={cell.key}
                        style={{
                          flexGrow: 1, flexBasis: 170, flexShrink: 1,
                          gap: 2,
                          paddingVertical: 7,
                          paddingHorizontal: 8,
                          borderRadius: 12,
                          backgroundColor: theme.cardAlt,
                        }}
                      >
                        <Text
                          style={{
                            color: theme.muted,
                            fontSize: 9.5,
                            textAlign: alignText,
                            writingDirection: writingDir,
                          }}
                        >
                          {cell.label}
                        </Text>
                        {/* 🔷 4B-7: كل مبالغ مقارنة السنوات عبر `MoneyText` */}
                        {cell.value !== null && <MoneyText
                          amount={cell.value}
                          currency="SYP"
                          color={cell.tone}
                          fitNumber
                          textStyle={{ fontSize: 11, fontWeight: '800' }}
                        />}
                        {(cell.value === null || cell.status === 'partial') && (
                          <Text style={[textStyle, { color: theme.muted, fontSize: 11 }]}>
                            {cell.value === null ? t('rates.totalUnavailable') : t('rates.partialTotal')}
                          </Text>
                        )}
                      </View>
                    ))}
                  </View>

                  {/* شريط النسبة من ui.tsx: يمتلئ من جهة اللغة (يمين بالعربية) */}
                  {annualNet !== null && <ProgressBar value={Math.abs(annualNet) / maxAbsNet} color={netTone} />}

                  {/* أعلى 3 تصنيفات في تلك السنة — المصروف حسب التصنيف بالليرة */}
                  {row.top.length > 0 ? (
                    <View style={{ gap: 4 }}>
                      {row.top.map((category) => (
                        <View
                          key={`${row.year}-${category.id}`}
                          style={{ ...rowStyle, alignItems: 'center', gap: 6 }}
                        >
                          <View
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: 999,
                              backgroundColor: category.color || theme.muted,
                            }}
                          />
                          <Text
                            style={{
                              color: theme.text,
                              fontSize: 11.5,
                              flex: 1,
                              textAlign: alignText,
                              writingDirection: writingDir,
                            }}
                            numberOfLines={1}
                          >
                            {shownName(category.id, category.name, locale)}
                          </Text>
                          <Text style={{ color: theme.muted, fontSize: 11, writingDirection: writingDir, textAlign: alignText }}>
                            {moneyText(category.totalSypMinor, 'SYP', { hidden: hide })}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
        </Card>
        </StaggerItem>
        {!hide && incomeSlices.length > 0 ? (
          <>
            <SectionTitle>{t('reports.incomeSources')}</SectionTitle>
            <StaggerItem entryKey="reports:incomeSources" index={7}>
            <Card style={{ gap: 8 }}>
              {totals.incomeStatus === 'partial' && (
                <Text style={[textStyle, { color: theme.muted, fontSize: 12 }]}>{t('rates.partialTotal')}</Text>
              )}
              {incomeSlices.map((slice) => (
                <View
                  key={slice.categoryId}
                  style={{ ...rowStyle, alignItems: 'center', gap: 8 }}
                >
                  <AppIcon name={resolveAppIconName(slice.emoji)} color={theme.primary} size={20} />
                  <Text
                    style={{ color: theme.text, fontSize: 13.5, flex: 1, textAlign: alignText, writingDirection: writingDir }}
                  >
                    {shownName(slice.categoryId, slice.name, locale)}
                  </Text>
                  <Text style={{ color: theme.income, fontSize: 13, fontWeight: '800', textAlign: alignText, writingDirection: writingDir }}>
                    {moneyText(slice.total, 'SYP', { hidden: hide })}
                  </Text>
                </View>
              ))}
            </Card>
            </StaggerItem>
          </>
        ) : null}
        <LocalInsightsCard db={db} spaceId={getProfileScope() ?? 'local'} hide={hide} />
          </View>
        </View>
        </View>
      </Screen>
      </ScreenTransition>
      <TabBar />
      {/*
        👁️ المعاينة قبل المشاركة: لا تُفتح نافذة المشاركة النظامية إلا من زر
        «مشاركة» داخل هذه النافذة — قرار المستخدم الصريح بعد رؤية التقرير.
      */}
      <ReportPreviewModal
        visible={preview !== null}
        title={preview?.title ?? ''}
        html={preview?.html ?? ''}
        onShare={sharePreview}
        onClose={() => setPreview(null)}
        hideAmounts={hide}
        summary={t('reports.allSyp')}
      />
      </View>
    </ResponsiveNavigation>
  );
}
