import React, { useState } from 'react';
import { HIDDEN_AMOUNT } from '../lib/privacy';
import { useWindowDimensions, View } from 'react-native';
import { Text } from './AppText';
import { ChartReveal } from './ChartReveal';
import type { LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';
import { useAppLayout, useTheme } from './ui';
import { useI18n } from '../lib/i18n';
import { moneyText } from '../lib/money';
import type { MonthPoint } from '../lib/selectors';
import { chartSeriesStroke, getTypeScale, typography } from '../theme/design-tokens';

/**
 * رسم خطي خفيف (SVG) لدخل ومصروف آخر أشهر.
 *
 * قواعد الاتجاه هنا (عقد v3.7.2):
 *  - صف المفتاح (دخل/مصروف/الذروة) يتبع لغة التطبيق عبر `rowStyle` — رمز الدخل
 *    يميناً في العربية ويساراً في الإنجليزية.
 *  - **هندسة البيانات نفسها لا تُعكس**: النقاط تبقى زمنية من اليسار إلى اليمين حتى
 *    تبقى القراءة تصاعدية مع محور الشهور أسفله. لذلك لا تُمرَّر `row-reverse` هنا،
 *    ولا يُمرَّر الاتجاه `rtl` على أي حاوية: الصف الفيزيائي يبقى LTR في كل اللغات.
 *  - وسوم الشهور تُرسم داخل نفس `Svg` (`textAnchor="middle"`) بدل صفّ `View` منفصل:
 *    هكذا تجلس كل تسمية تحت نقطتها بالمليمتر بلا `flexDirection` ولا انعكاس،
 *    ونصّ الوسم يتبع `theme.muted` فيبقى مرئياً في الوضعين.
 *  - العرض يتكيّف مع الحاوية (`onLayout`) بدل ثبات 320dp: لا فراغ ميت على التابلت
 *    ولا انقطاع أفقي على الهاتف 360dp.
 */

const H = 120;
const PAD = 14;
const MIN_W = 260;
const MAX_W = 720;

type Point = [number, number];

function poly(points: Point[]): string {
  return points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
}

/** رسم خطي خفيف (SVG) لدخل ومصروف آخر أشهر */
export function LineChart({ data, hide }: { data: MonthPoint[]; hide: boolean }) {
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const { t } = useI18n();
  const [measured, setMeasured] = useState(0);
  const { fontSize } = getTypeScale(useWindowDimensions().width).overline;

  if (hide) return <Text style={{ color: theme.muted, textAlign: 'center', padding: 24 }}>{HIDDEN_AMOUNT}</Text>;

  const W = Math.round(Math.min(MAX_W, Math.max(MIN_W, measured || 320)));
  const amounts = data.flatMap(d => [d.incomeMinor, d.expenseMinor]).filter(value => value !== null);
  const max = Math.max(1, ...amounts);
  const stepX = data.length > 1 ? (W - PAD * 2) / (data.length - 1) : 0;
  const series = (['income', 'expense'] as const).map(kind => {
    const segments: Point[][] = [];
    const partial: Point[] = [];
    const missingMonths: string[] = [];
    const partialMonths: string[] = [];
    let segment: Point[] | undefined;
    data.forEach((d, i) => {
      const value = d[`${kind}Minor`];
      const status = d[`${kind}Status`];
      if (value === null || status === 'unavailable') {
        missingMonths.push(d.month.slice(5));
        segment = undefined;
        return;
      }
      const point: Point = [PAD + i * stepX, H - PAD - (value / max) * (H - PAD * 2)];
      // Subtotals are isolated markers, never endpoints of a trend.
      if (status === 'partial') {
        partialMonths.push(d.month.slice(5));
        partial.push(point);
        segment = undefined;
        return;
      }
      if (!segment) {
        segment = [];
        segments.push(segment);
      }
      segment.push(point);
    });
    return { kind, color: theme[kind], segments, partial, missingMonths, partialMonths };
  });
  const incomplete = series.some(s => s.missingMonths.length || s.partialMonths.length);

  const onLayout = (event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.width);
    if (next > 0 && Math.abs(next - measured) > 1) setMeasured(next);
  };

  return (
    <View style={{ gap: 4 }}>
      <View style={[rowStyle, { gap: 12, marginBottom: 6, alignItems: 'center' }]}>
        <Text style={[{ color: theme.income, fontSize }, textStyle]}>{t('chart.income')}</Text>
        <Text style={[{ color: theme.expense, fontSize }, textStyle]}>{t('chart.expense')}</Text>
        <Text
          style={[
            { color: theme.muted, fontSize, flex: 1, fontVariant: ['tabular-nums'] },
            textStyle,
          ]}
          numberOfLines={1}
        >
          {incomplete || !amounts.length ? '—' : moneyText(Math.max(...amounts), 'SYP')}
        </Text>
      </View>

      <View
        onLayout={onLayout}
        style={{
          // الفاتح: cardAlt (#E6EEEA) + إطار cardBorder — لا أبيض على أبيض
          backgroundColor: theme.cardAlt,
          borderRadius: 14,
          borderWidth: 1,
          borderColor: theme.name === 'dark' ? theme.muted : theme.border,
          overflow: 'hidden',
          paddingVertical: 6,
        }}
      >
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          {/* خطوط شبكة أفقية: `theme.muted` بشفافية بدل لون صلب —
              مرئية على العاجي والزمردي معاً، وليست خطوطاً بيضاء على أبيض */}
          {[0.25, 0.5, 0.75].map((ratio) => (
            <Line
              key={ratio}
              x1={PAD}
              y1={PAD + ratio * (H - PAD * 2)}
              x2={W - PAD}
              y2={PAD + ratio * (H - PAD * 2)}
              stroke={theme.muted}
              strokeOpacity={theme.name === 'dark' ? 0.55 : 0.32}
              strokeWidth={1}
            />
          ))}
          {amounts.length > 0 && (
            <ChartReveal key={data.map(d => d.month).join(':')} width={W} height={H}>
              {series.map(({ kind, color, segments, partial }) => (
                <React.Fragment key={kind}>
                  {segments.map(points => points.length === 1
                    ? <Circle key={points[0][0]} cx={points[0][0]} cy={points[0][1]} r={3} fill={color} />
                    : <Polyline key={points[0][0]} points={poly(points)} fill="none" stroke={color}
                        {...chartSeriesStroke} strokeDasharray={kind === 'expense' ? '5 3' : undefined} />)}
                  {partial.map(([x, y]) => <Circle key={x} cx={x} cy={y} r={3} fill={theme.cardAlt} stroke={color} strokeWidth={2} />)}
                </React.Fragment>
              ))}
            </ChartReveal>
          )}
          {/* محور الشهور داخل الرسم: تسمية مركزية تحت كل نقطة تماماً.
              إحداثيات SVG فيزيائية، فلا مجال لانعكاس مزدوج هنا إطلاقاً. */}
          {data.map((d, i) => (
            <SvgText
              key={d.month}
              x={PAD + i * stepX}
              y={H - 3}
              fontFamily={typography.fontFamily.latin}
              fontWeight={typography.weight.regular}
              fontSize={fontSize}
              fill={theme.text}
              textAnchor="middle"
            >
              {d.month.slice(5)}
            </SvgText>
          ))}
        </Svg>
      </View>
      {series.map(({ kind, missingMonths, partialMonths }) => (
        <React.Fragment key={kind}>
          {([['rates.totalUnavailable', missingMonths], ['rates.partialTotal', partialMonths]] as const).map(([key, months]) =>
            months.length > 0 && <Text key={key} style={[textStyle, { color: theme.muted, fontSize }]}>
              {t(kind === 'income' ? 'chart.income' : 'chart.expense')} ({months.join(', ')}): <Text>{t(key)}</Text>
            </Text>)}
        </React.Fragment>
      ))}
    </View>
  );
}
