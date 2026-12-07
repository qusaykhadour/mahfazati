import React, { useMemo, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useDir } from '../components/rtl';
import { TabBar } from '../components/TabBar';
import { PieChart } from '../components/PieChart';
import { Btn, Card, Chip, Empty, Header, Screen, SectionTitle, useTheme } from '../components/ui';
import { CURRENCIES, formatMoney, percent } from '../lib/money';
import { LineChart } from '../components/LineChart';
import { RateChart } from '../components/RateChart';
import { monthlyCompare } from '../lib/monthly-compare';
import { monthlyStatementHtml } from '../lib/export';
import { sharePdf } from '../lib/share';
import { confirmPdfReveal } from '../lib/pdf-guard';
import { getActiveProfileId, listProfiles } from '../lib/profiles';
import type { Currency } from '../lib/types';
import {
  categoryBreakdown,
  monthKey,
  monthLabel,
  monthTotals,
  shiftMonth,
  monthlySeries,
} from '../lib/selectors';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';

export default function ReportsScreen() {
  const { align: alignText, row: dirRow } = useDir();
  const { t, categoryName, currencyLabel, locale } = useI18n();
  const { db, theme } = useStore();
  const [month, setMonth] = useState(monthKey(new Date()));
  const [rateCurrency, setRateCurrency] = useState<Currency>('USD');
  const hide = db.settings.hideAmounts === true;

  const totals = monthTotals(db, month);
  const slices = useMemo(() => categoryBreakdown(db, 'expense', month), [db, month]);
  const incomeSlices = useMemo(() => categoryBreakdown(db, 'income', month), [db, month]);

  const compare = useMemo(() => monthlyCompare(db, month), [db, month]);
  const pctLabel = (value: number | null) =>
    value == null ? null : `${value > 0 ? '+' : ''}${value}%`;

  const income = totals.income;
  const expense = totals.expense;
  const net = income - expense;

  const chartSlices = slices.slice(0, 8).map((slice) => ({ value: slice.total, color: slice.color }));
  const hasData = slices.length > 0;

  /** كشف حساب الشهر الحالي PDF — عبر sharePdf (نسخة في مجلد محفظتي + تنظيف الكاش) */
  const exportMonthlyPdf = () => {
    confirmPdfReveal(db.settings.hideAmounts === true, t, () => {
      void (async () => {
        try {
          const [profiles, activeId] = await Promise.all([listProfiles(), getActiveProfileId()]);
          const profileName = profiles.find((profile) => profile.id === activeId)?.name;
          const html = monthlyStatementHtml(db, month, { locale, profileName, reveal: true });
          await sharePdf(html, `mahfazati-statement-${month}.pdf`);
        } catch {
          Alert.alert(t('pdf.failed'));
        }
      })();
    });
  };

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Header title={t('reports.title')} subtitle={monthLabel(month, locale)} />

        <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}>
          <Pressable
            onPress={() => setMonth(shiftMonth(month, 1))}
            style={{
              width: 38,
              height: 38,
              borderRadius: 999,
              backgroundColor: theme.card,
              borderWidth: 1,
              borderColor: theme.border,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: theme.text, fontSize: 18, fontWeight: '800' }}>›</Text>
          </Pressable>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ color: theme.text, fontWeight: '800', fontSize: 15 }}>{monthLabel(month, locale)}</Text>
            <Text style={{ color: theme.muted, fontSize: 11 }}>{t('reports.changeMonth')}</Text>
          </View>
          <Pressable
            onPress={() => setMonth(shiftMonth(month, -1))}
            style={{
              width: 38,
              height: 38,
              borderRadius: 999,
              backgroundColor: theme.card,
              borderWidth: 1,
              borderColor: theme.border,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: theme.text, fontSize: 18, fontWeight: '800' }}>‹</Text>
          </Pressable>
        </View>

        <Btn label={t('pdf.monthly')} icon="🧾" variant="soft" onPress={exportMonthlyPdf} />

        <Text
          style={{ color: theme.muted, fontSize: 12, textAlign: alignText, paddingHorizontal: 4 }}
        >
          {t('reports.allSyp')}
        </Text>

        <View style={{ flexDirection: dirRow, gap: 8 }}>
          <Card style={{ flex: 1, gap: 3 }}>
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>{t('reports.income')}</Text>
            <Text style={{ color: theme.income, fontWeight: '800', fontSize: 14, textAlign: alignText }}>
              {formatMoney(income, 'SYP', { hidden: hide })}
            </Text>
          </Card>
          <Card style={{ flex: 1, gap: 3 }}>
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>{t('reports.expense')}</Text>
            <Text style={{ color: theme.expense, fontWeight: '800', fontSize: 14, textAlign: alignText }}>
              {formatMoney(expense, 'SYP', { hidden: hide })}
            </Text>
          </Card>
          <Card style={{ flex: 1, gap: 3 }}>
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>{t('reports.net')}</Text>
            <Text
              style={{
                color: net >= 0 ? theme.income : theme.expense,
                fontWeight: '800',
                fontSize: 14,
                textAlign: alignText,
              }}
            >
              {formatMoney(net, 'SYP', { hidden: hide })}
            </Text>
          </Card>
        </View>

        <SectionTitle
          right={<Text style={{ color: theme.muted, fontSize: 11 }}>{t('reports.vsPrevious')}</Text>}
        >
          {t('reports.compareTitle')}
        </SectionTitle>
        <Card style={{ gap: 11 }}>
          <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
            {t('reports.compareSub')}
          </Text>
          <View style={{ flexDirection: dirRow, gap: 8 }}>
            {[
              {
                key: 'income',
                label: t('reports.incomeChange'),
                value: compare.incomeChangePct,
                tone: theme.income,
              },
              {
                key: 'expense',
                label: t('reports.expenseChange'),
                value: compare.expenseChangePct,
                tone: theme.expense,
              },
            ].map((row) => {
              const label = pctLabel(row.value);
              return (
                <View
                  key={row.key}
                  style={{
                    flex: 1,
                    gap: 3,
                    paddingVertical: 9,
                    paddingHorizontal: 10,
                    borderRadius: 14,
                    backgroundColor: theme.cardAlt,
                  }}
                >
                  <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: alignText }}>{row.label}</Text>
                  <Text
                    style={{ color: label ? row.tone : theme.muted, fontWeight: '900', fontSize: 14, textAlign: alignText }}
                  >
                    {label ?? '—'}
                  </Text>
                </View>
              );
            })}
            <View
              style={{
                flex: 1,
                gap: 3,
                paddingVertical: 9,
                paddingHorizontal: 10,
                borderRadius: 14,
                backgroundColor: theme.cardAlt,
              }}
            >
              <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: alignText }}>
                {t('reports.netChange')}
              </Text>
              <Text
                style={{
                  color: compare.netChangeMinor >= 0 ? theme.income : theme.expense,
                  fontWeight: '900',
                  fontSize: 13,
                  textAlign: alignText,
                }}
              >
                {formatMoney(compare.netChangeMinor, 'SYP', { sign: true, hidden: hide })}
              </Text>
            </View>
          </View>

          {compare.categories.length > 0 ? (
            <>
              <Text style={{ color: theme.text, fontWeight: '800', fontSize: 12.5, textAlign: alignText }}>
                {t('reports.categoryDeltas')}
              </Text>
              {compare.categories.slice(0, 6).map((row) => {
                const label = pctLabel(row.changePct);
                return (
                  <View
                    key={row.categoryId}
                    style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}
                  >
                    <Text style={{ fontSize: 14 }}>{row.emoji}</Text>
                    <Text
                      style={{ color: theme.text, fontSize: 12.5, flex: 1, textAlign: alignText }}
                      numberOfLines={1}
                    >
                      {categoryName({ id: row.categoryId, name: row.name })}
                    </Text>
                    <Text style={{ color: theme.muted, fontSize: 11.5 }}>
                      {formatMoney(row.currentMinor, 'SYP', { hidden: hide })}
                    </Text>
                    <Text
                      style={{
                        color: label == null ? theme.muted : row.deltaMinor > 0 ? theme.expense : theme.income,
                        fontSize: 11,
                        fontWeight: '800',
                        minWidth: 46,
                        textAlign: alignText,
                      }}
                    >
                      {label ?? t('reports.newCategory')}
                    </Text>
                  </View>
                );
              })}
            </>
          ) : null}
        </Card>

        <Card style={{ alignItems: 'center', gap: 10, paddingVertical: 18 }}>
          {hasData ? (
            <>
              <View style={{ alignItems: 'center', justifyContent: 'center' }}>
                <PieChart slices={chartSlices} />
                <View style={{ position: 'absolute', alignItems: 'center' }}>
                  <Text style={{ color: theme.muted, fontSize: 11 }}>{t('reports.expenseTotal')}</Text>
                  <Text style={{ color: theme.text, fontWeight: '900', fontSize: 15 }}>
                    {formatMoney(expense, 'SYP', { hidden: hide })}
                  </Text>
                </View>
              </View>
              <Text style={{ color: theme.muted, fontSize: 11.5 }}>
                {t('reports.byCategories', { n: slices.length })}
              </Text>
            </>
          ) : (
            <Empty emoji="📊" text={t('reports.noExpenses')} hint={t('reports.noExpensesHint')} />
          )}
        </Card>

        <SectionTitle>{t('reports.trend')}</SectionTitle>
        <Card>
          <LineChart data={monthlySeries(db, 6)} hide={db.settings.hideAmounts === true} />
        </Card>

        <SectionTitle>{t('reports.ratesTitle')}</SectionTitle>
        <Card style={{ gap: 10 }}>
          <View style={{ flexDirection: dirRow, flexWrap: 'wrap', gap: 8 }}>
            {(['USD', 'EUR', 'TRY', 'CNY'] as Currency[]).map((code) => (
              <Chip
                key={code}
                label={`${CURRENCIES[code].flag} ${currencyLabel(code)}`}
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

        {hasData ? (
          <>
            <SectionTitle>{t('reports.byCategory')}</SectionTitle>
            <Card style={{ gap: 10 }}>
              {slices.map((slice) => (
                <View key={slice.categoryId} style={{ gap: 5 }}>
                  <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}>
                    <Text style={{ fontSize: 15 }}>{slice.emoji}</Text>
                    <Text style={{ color: theme.text, fontSize: 13.5, fontWeight: '700', flex: 1, textAlign: alignText }}>
                      {categoryName({ id: slice.categoryId, name: slice.name })}
                    </Text>
                    <Text style={{ color: theme.muted, fontSize: 12 }}>
                      {Math.round(slice.share * 100)}%
                    </Text>
                    <Text style={{ color: theme.text, fontSize: 13, fontWeight: '800' }}>
                      {formatMoney(slice.total, 'SYP', { hidden: hide })}
                    </Text>
                  </View>
                  <View style={{ height: 6, borderRadius: 999, backgroundColor: theme.cardAlt, flexDirection: dirRow }}>
                    <View
                      style={{
                        width: `${Math.max(2, percent(slice.total, expense))}%`,
                        backgroundColor: slice.color,
                        borderRadius: 999,
                      }}
                    />
                  </View>
                </View>
              ))}
            </Card>
          </>
        ) : null}

        {incomeSlices.length > 0 ? (
          <>
            <SectionTitle>{t('reports.incomeSources')}</SectionTitle>
            <Card style={{ gap: 8 }}>
              {incomeSlices.map((slice) => (
                <View
                  key={slice.categoryId}
                  style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}
                >
                  <Text style={{ fontSize: 15 }}>{slice.emoji}</Text>
                  <Text style={{ color: theme.text, fontSize: 13.5, flex: 1, textAlign: alignText }}>
                    {categoryName({ id: slice.categoryId, name: slice.name })}
                  </Text>
                  <Text style={{ color: theme.income, fontSize: 13, fontWeight: '800' }}>
                    {formatMoney(slice.total, 'SYP', { hidden: hide })}
                  </Text>
                </View>
              ))}
            </Card>
          </>
        ) : null}
      </Screen>
      <TabBar />
    </View>
  );
}
