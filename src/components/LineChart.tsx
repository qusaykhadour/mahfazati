import React, { useState } from 'react';
import { Text, View } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import Svg, { Line, Polyline } from 'react-native-svg';
import { useAppLayout, useTheme } from './ui';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import type { MonthPoint } from '../lib/selectors';

/**
 * رسم خطي خفيف (SVG) لدخل ومصروف آخر أشهر.
 *
 * قواعد الاتجاه هنا:
 *  - صف المفتاح (دخل/مصروف/الذروة) يتبع لغة التطبيق عبر `rowStyle` — رمز الدخل
 *    يميناً في العربية ويساراً في الإنجليزية.
 *  - **هندسة البيانات نفسها لا تُعكس**: النقاط تبقى زمنية من اليسار إلى اليمين حتى
 *    تبقى القراءة تصاعدية مع محور الشهور أسفلها. المحور يُثبَّت فيزيائياً
 *    (`direction: 'ltr'`) كي تبقى وسوم الشهور تحت نقاطها تماماً في الوضعين.
 *  - نصوص الوسوم تأخذ `writingDirection` من `textStyle` (اللغة) مع محاذاة مركزية
 *    لأنها وسم محور لا فقرة نص.
 *  - العرض يتكيّف مع الحاوية (`onLayout`) بدل ثبات 320dp: لا فراغ ميت على التابلت
 *    ولا انقطاع أفقي على الهاتف 360dp.
 */

const H = 120;
const PAD = 14;
const MIN_W = 260;
const MAX_W = 720;

function poly(points: [number, number][]): string {
  return points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
}

/** رسم خطي خفيف (SVG) لدخل ومصروف آخر أشهر */
export function LineChart({ data, hide }: { data: MonthPoint[]; hide: boolean }) {
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const { t } = useI18n();
  const [measured, setMeasured] = useState(0);

  const W = Math.round(Math.min(MAX_W, Math.max(MIN_W, measured || 320)));
  const max = Math.max(1, ...data.map((d) => Math.max(d.incomeMinor, d.expenseMinor)));
  const stepX = data.length > 1 ? (W - PAD * 2) / (data.length - 1) : 0;
  const toPoints = (pick: (d: MonthPoint) => number): [number, number][] =>
    data.map((d, i) => [PAD + i * stepX, H - PAD - (pick(d) / max) * (H - PAD * 2)] as [number, number]);

  const incomePts = toPoints((d) => d.incomeMinor);
  const expensePts = toPoints((d) => d.expenseMinor);

  const onLayout = (event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.width);
    if (next > 0 && Math.abs(next - measured) > 1) setMeasured(next);
  };

  return (
    <View style={{ gap: 4 }}>
      <View style={[rowStyle, { gap: 12, marginBottom: 6, alignItems: 'center' }]}>
        <Text style={[{ color: theme.income, fontSize: 11 }, textStyle]}>{t('chart.income')}</Text>
        <Text style={[{ color: theme.expense, fontSize: 11 }, textStyle]}>{t('chart.expense')}</Text>
        <Text
          style={[
            { color: theme.muted, fontSize: 11, flex: 1, fontVariant: ['tabular-nums'] },
            textStyle,
          ]}
          numberOfLines={1}
        >
          {hide ? '••••' : formatMoney(max, 'SYP')}
        </Text>
      </View>

      <View
        onLayout={onLayout}
        style={{
          backgroundColor: theme.cardAlt,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: theme.cardBorder ?? theme.border,
          overflow: 'hidden',
          paddingVertical: 6,
        }}
      >
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          {/* خطوط شبكة أفقية هادئة: مرجع بصري بلا ازدحام */}
          {[0.25, 0.5, 0.75].map((ratio) => (
            <Line
              key={ratio}
              x1={PAD}
              y1={PAD + ratio * (H - PAD * 2)}
              x2={W - PAD}
              y2={PAD + ratio * (H - PAD * 2)}
              stroke={theme.cardBorder ?? theme.border}
              strokeWidth={1}
            />
          ))}
          <Polyline points={poly(incomePts)} fill="none" stroke={theme.income} strokeWidth={2.5} />
          <Polyline
            points={poly(expensePts)}
            fill="none"
            stroke={theme.expense}
            strokeWidth={2.5}
            strokeDasharray="5 3"
          />
        </Svg>
      </View>

      {/* محور الشهور: ترتيب فيزيائي ثابت ليطابق نقاط الرسم، والنص يتبع لغة التطبيق */}
      <View
        style={{
          direction: 'ltr',
          flexDirection: 'row',
          justifyContent: 'space-between',
          paddingHorizontal: 6,
          marginTop: 4,
        }}
      >
        {data.map((d) => (
          <Text
            key={d.month}
            style={[textStyle, { color: theme.muted, fontSize: 9.5, textAlign: 'center' }]}
            numberOfLines={1}
          >
            {d.month.slice(5)}
          </Text>
        ))}
      </View>
    </View>
  );
}
