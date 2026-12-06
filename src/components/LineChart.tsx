import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import { useTheme } from './ui';
import { useDir } from './rtl';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import type { MonthPoint } from '../lib/selectors';

function poly(points: [number, number][]): string {
  return points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
}

/** رسم خطي خفيف (SVG) لدخل ومصروف آخر أشهر */
export function LineChart({ data, hide }: { data: MonthPoint[]; hide: boolean }) {
  const theme = useTheme();
  const { row } = useDir();
  const { t } = useI18n();
  const W = 320;
  const H = 120;
  const PAD = 14;
  const max = Math.max(1, ...data.map((d) => Math.max(d.incomeMinor, d.expenseMinor)));
  const stepX = data.length > 1 ? (W - PAD * 2) / (data.length - 1) : 0;
  const toPoints = (pick: (d: MonthPoint) => number): [number, number][] =>
    data.map((d, i) => [PAD + i * stepX, H - PAD - (pick(d) / max) * (H - PAD * 2)] as [number, number]);

  const incomePts = toPoints((d) => d.incomeMinor);
  const expensePts = toPoints((d) => d.expenseMinor);

  return (
    <View>
      <View style={{ flexDirection: row, gap: 12, marginBottom: 6 }}>
        <Text style={{ color: theme.income, fontSize: 11 }}>{t('chart.income')}</Text>
        <Text style={{ color: theme.expense, fontSize: 11 }}>{t('chart.expense')}</Text>
        <Text style={{ color: theme.muted, fontSize: 11, flex: 1, textAlign: 'left' }}>
          {hide ? '••••' : formatMoney(max, 'SYP')}
        </Text>
      </View>
      <View style={{ backgroundColor: theme.cardAlt, borderRadius: 10, overflow: 'hidden', paddingVertical: 6 }}>
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          <Polyline points={poly(incomePts)} fill="none" stroke={theme.income} strokeWidth={2.5} />
          <Polyline points={poly(expensePts)} fill="none" stroke={theme.expense} strokeWidth={2.5} strokeDasharray="5 3" />
        </Svg>
      </View>
      <View style={{ flexDirection: row, justifyContent: 'space-between', marginTop: 4 }}>
        {data.map((d) => (
          <Text key={d.month} style={{ color: theme.muted, fontSize: 9.5 }}>
            {d.month.slice(5)}
          </Text>
        ))}
      </View>
    </View>
  );
}
