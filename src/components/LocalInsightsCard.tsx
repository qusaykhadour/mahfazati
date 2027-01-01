// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React, { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Text } from './AppText';
import { Btn, Card, SectionTitle, useAppLayout, useTheme } from './ui';
import { useI18n } from '../lib/i18n';
import { HIDDEN_AMOUNT } from '../lib/privacy';
import { minorAtRate, toSypMinor } from '../lib/money';
import type { DB } from '../lib/types';
import {
  buildInsights,
  computeInsights,
  MICRO_SCALE,
  type FinancialTx,
} from '../insights/engine/financialStatsEngine';
import { narrate } from '../insights/narrator/arabicInsightNarrator';
import { flags } from '../core/flags';
import type { Insight } from '../core/contracts';

function formatStamp(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** يحوّل حركات الدفتر إلى وحدات الليرة الأساسية الصغرى بسعر الحركة التاريخي وبلا float داخل المحرك */
export function buildFinancialTxsForInsights(db: DB): FinancialTx[] {
  const catNames = new Map(db.categories.map((c) => [c.id, c.name]));
  const out: FinancialTx[] = [];
  for (const tx of db.txs) {
    if (tx.kind !== 'income' && tx.kind !== 'expense') continue;
    if (!Number.isSafeInteger(tx.amount) || tx.amount <= 0) continue;
    const atMs = Date.parse(tx.date);
    if (!Number.isFinite(atMs)) continue;
    const sypMinor =
      tx.currency === 'SYP'
        ? tx.amount
        : tx.appliedRate
          ? minorAtRate(tx.amount, tx.currency, tx.appliedRate)
          : toSypMinor(tx.amount, tx.currency, db.settings);
    if (sypMinor === null || !Number.isSafeInteger(sypMinor) || sypMinor <= 0) continue;
    out.push({
      id: tx.id,
      kind: tx.kind,
      amountMinor: String(sypMinor),
      currency: 'SYP',
      rateScaled: String(MICRO_SCALE),
      atMs: Math.trunc(atMs),
      category: tx.categoryId ? (catNames.get(tx.categoryId) ?? tx.categoryId) : 'uncategorized',
      description: tx.note || undefined,
    });
  }
  return out;
}

export function buildBudgetLimitsForInsights(db: DB): Record<string, string> {
  const catNames = new Map(db.categories.map((c) => [c.id, c.name]));
  const out: Record<string, string> = {};
  for (const b of db.budgets) {
    if (!Number.isSafeInteger(b.capMinor) || b.capMinor <= 0) continue;
    const key = catNames.get(b.categoryId) ?? b.categoryId;
    out[key] = String(b.capMinor);
  }
  return out;
}

function localizedEnglishTitle(kind: Insight['kind']): string {
  switch (kind) {
    case 'savings':
      return 'Savings trend';
    case 'spending':
      return 'Spending pattern';
    case 'income':
      return 'Income change';
    case 'debt':
      return 'Recurring obligations';
    case 'fx':
      return 'Exchange rate note';
    case 'budget':
      return 'Budget progress';
    case 'pattern':
      return 'Recurring payment';
    default:
      return 'Local insight';
  }
}

function buildEnglishItems(
  raw: ReturnType<typeof computeInsights>
): Array<{ id: string; title: string; body: string; warning: boolean }> {
  const items: Array<{ id: string; title: string; body: string; warning: boolean }> = [];
  if (raw.cashflow.status === 'ok') {
    const latest = raw.cashflow.months[raw.cashflow.months.length - 1];
    if (latest) {
      const rate =
        latest.savingsRatePercent !== null ? `, savings rate ${latest.savingsRatePercent}%` : '';
      items.push({
        id: `en-cashflow-${latest.monthKey}`,
        title: `Cash flow — ${latest.monthKey}`,
        body: `Income ${latest.incomeMinor}, expense ${latest.expenseMinor}, net ${latest.netMinor}${rate}.`,
        warning: latest.netMinor.startsWith('-'),
      });
    }
  }
  if (raw.categories.status === 'ok' && raw.categories.changes.length > 0) {
    const top = raw.categories.changes[0];
    items.push({
      id: `en-cat-${top.category}`,
      title: 'Top category shift',
      body: `${top.category} changed by ${top.changeMinor} compared with the prior period.`,
      warning: false,
    });
  }
  if (raw.runway.status === 'ok') {
    const d = raw.runway.data;
    const runway = d.runwayDays !== null ? ` Estimated runway: ${d.runwayDays} days.` : '';
    items.push({
      id: `en-runway-${d.days}`,
      title: 'Daily burn & runway',
      body: `Average daily burn ${d.burnPerDayMinor} over ${d.days} days.${runway}`,
      warning: d.runwayDays !== null && d.runwayDays < 30,
    });
  }
  if (raw.recurring.status === 'ok') {
    for (const s of raw.recurring.series) {
      items.push({
        id: `en-rec-${s.key}`,
        title: 'Recurring payment',
        body: `${s.key} repeated ${s.occurrences} times (${s.amountMinor}, every ~${s.avgIntervalDays} days).`,
        warning: false,
      });
    }
  }
  if (raw.anomaly.status === 'ok') {
    for (const e of raw.anomaly.entries) {
      items.push({
        id: `en-anom-${e.txId}`,
        title: 'Unusual expense',
        body: `Expense of ${e.amountMinor} in ${e.category} exceeds the local statistical threshold.`,
        warning: true,
      });
    }
  }
  if (raw.budget.status === 'ok') {
    for (const p of raw.budget.progress) {
      items.push({
        id: `en-budget-${p.category}`,
        title: `Budget: ${p.category}`,
        body: `Used ${p.percentUsed}% of ${p.limitMinor} (${p.spentMinor} spent).`,
        warning: p.over,
      });
    }
  }
  return items.slice(0, 5);
}

export interface LocalInsightsCardProps {
  db: DB;
  spaceId: string;
  hide: boolean;
}

/**
 * v4.6.4 — بطاقة الرؤى والتحليلات المحلية داخل شاشة التقارير.
 *
 * - تعمل 100% محلياً دون شبكة عبر `computeInsights` + `buildInsights`.
 * - عند `hide === true` لا يُمرَّر أي رقم حقيقي أو نصّ تحليلي يحتوي مبالغ إلى شجرة
 *   العرض ولا إلى تسميات/تلميحات الوصول — يُعرض `•••••` حصراً قبل تركيب أي رقم.
 */
export function LocalInsightsCard({ db, spaceId, hide }: LocalInsightsCardProps): React.JSX.Element | null {
  const theme = useTheme();
  const { textStyle } = useAppLayout();
  const { t, locale } = useI18n();
  const [runStamp, setRunStamp] = useState<number>(() => Date.now());

  const analysis = useMemo(() => {
    if (!flags.insightsL1) return null;
    const transactions = buildFinancialTxsForInsights(db);
    const budgets = buildBudgetLimitsForInsights(db);
    const raw = computeInsights({
      spaceId,
      transactions,
      budgets,
      nowMs: runStamp,
    });
    const built = buildInsights(raw, runStamp);
    return { raw, built };
  }, [db, spaceId, runStamp]);

  const handleReanalyze = useCallback(() => {
    setRunStamp((prev) => Math.max(Date.now(), prev + 1));
  }, []);

  if (!flags.insightsL1 || !analysis) return null;

  const lastRunText = t('insights.card.lastRun', { date: formatStamp(runStamp) });
  const arItems = analysis.built.insights.slice(0, 5).map((item) => ({
    id: item.id,
    title: item.title,
    body: narrate(item),
    warning: item.severity === 'critical' || item.severity === 'warning',
  }));
  const enItems = buildEnglishItems(analysis.raw).map((item) => ({
    ...item,
    title: item.title || localizedEnglishTitle('spending'),
  }));
  const displayItems = locale === 'ar' ? arItems : enItems;

  return (
    <>
      <SectionTitle>{t('insights.card.title')}</SectionTitle>
      <Card style={{ gap: 10 }}>
        <Text style={[textStyle, { color: theme.primary, fontSize: 12, fontWeight: '700' }]}>
          {t('insights.card.localBadge')}
        </Text>
        <Text style={[textStyle, { color: theme.muted, fontSize: 11.5 }]}>
          {lastRunText}
        </Text>

        {hide ? (
          <View
            accessible
            accessibilityRole="text"
            accessibilityLabel={t('insights.card.hiddenLabel')}
            style={{
              padding: 12,
              borderRadius: 12,
              backgroundColor: theme.cardAlt,
              borderWidth: 1,
              borderColor: theme.border,
              gap: 4,
            }}
          >
            <Text style={[textStyle, { color: theme.muted, fontSize: 16, fontWeight: '700' }]}>
              {HIDDEN_AMOUNT}
            </Text>
            <Text style={[textStyle, { color: theme.muted, fontSize: 11.5 }]}>
              {t('insights.card.hiddenNote')}
            </Text>
          </View>
        ) : displayItems.length === 0 ? (
          <Text style={[textStyle, { color: theme.muted, fontSize: 12 }]}>
            {t('insights.card.empty')}
          </Text>
        ) : (
          <View style={{ gap: 8 }}>
            {displayItems.map((item) => {
              const tone = item.warning ? theme.expense : theme.income;
              return (
                <View
                  key={item.id}
                  style={{
                    padding: 12,
                    borderRadius: 12,
                    backgroundColor: theme.cardAlt,
                    borderWidth: 1,
                    borderColor: theme.border,
                    gap: 4,
                  }}
                >
                  <Text style={[textStyle, { color: tone, fontSize: 13, fontWeight: '700' }]}>
                    {item.title}
                  </Text>
                  <Text style={[textStyle, { color: theme.text, fontSize: 12, lineHeight: 18 }]}>
                    {item.body}
                  </Text>
                </View>
              );
            })}
          </View>
        )}

        {!hide && analysis.built.insufficient.length > 0 ? (
          <Text style={[textStyle, { color: theme.muted, fontSize: 11 }]}>
            {t('insights.card.insufficientNote')}
          </Text>
        ) : null}

        <Btn
          label={t('insights.card.reanalyze')}
          icon="refresh"
          variant="soft"
          onPress={handleReanalyze}
        />
      </Card>
    </>
  );
}
