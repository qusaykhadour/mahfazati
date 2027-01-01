import { AppIcon } from './AppIcon';
import { HIDDEN_AMOUNT } from '../lib/privacy';
import React, { useId, useMemo, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { Text } from './AppText';
import { ChartReveal } from './ChartReveal';
import type { GestureResponderEvent, LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Polyline, Stop } from 'react-native-svg';
import { Chip, useAppLayout, useTheme } from './ui';
import { useI18n } from '../lib/i18n';
import { currencyShortOf } from '../lib/money';
import { RATE_WINDOWS, rateSeries, seriesChangePct } from '../lib/rate-history';
import type { RateSeriesPoint, RateWindow } from '../lib/rate-history';
import type { Currency, RateMarket, RatePoint } from '../lib/types';
import { chartSeriesStroke, getTypeScale } from '../theme/design-tokens';

/**
 * مقاسات الرسم: الارتفاع ثابت و`viewBox` موسّع، والعرض يُقاس من الحاوية
 * (`onLayout`) لأن 320dp ثابتة تترك فراغاً ميتاً على تابلت 800/1280dp.
 */
const DEFAULT_W = 320;
const MIN_W = 260;
const MAX_W = 1400;
const H = 150;
const PAD_X = 14;
const PAD_TOP = 16;
const PAD_BOTTOM = 18;
/** عرض بطاقة التلميح العائمة */
const CARD_W = 150;
/** نسب خطوط الشبكة الأفقية داخل مساحة الرسم */
const GRID = [0.25, 0.5, 0.75];

const WINDOW_KEY: Record<RateWindow, string> = {
  7: 'rateHistory.window7',
  30: 'rateHistory.window30',
};

interface GeoPoint {
  x: number;
  y: number;
  day: string;
  buy: number;
  sell: number;
}

interface Geo {
  points: GeoPoint[];
  line: string;
  area: string;
  minBuy: number;
  maxBuy: number;
}

/** يحوّل السلسلة إلى إحداثيات داخل صندوق الرسم — null إذا لا توجد نقاط */
function buildGeometry(series: RateSeriesPoint[], width: number): Geo | null {
  if (series.length === 0) return null;

  const buys = series.map((p) => p.buy);
  const rawMin = Math.min(...buys);
  const rawMax = Math.max(...buys);
  // سعر ثابت طول المدة: نوسّع المجال قليلاً حتى يجلس الخط في المنتصف بدل الانقسام على صفر
  const pad = rawMin === rawMax ? Math.max(1, Math.abs(rawMax) * 0.01) : 0;
  const lo = rawMin - pad;
  const hi = rawMax + pad;
  const span = hi - lo || 1;

  const innerW = width - PAD_X * 2;
  const innerH = H - PAD_TOP - PAD_BOTTOM;
  const stepX = series.length > 1 ? innerW / (series.length - 1) : 0;

  const points: GeoPoint[] = series.map((p, i) => ({
    x: series.length > 1 ? PAD_X + i * stepX : width / 2,
    y: PAD_TOP + (1 - (p.buy - lo) / span) * innerH,
    day: p.day,
    buy: p.buy,
    sell: p.sell,
  }));

  const line = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const baseY = H - PAD_BOTTOM;
  const first = points[0];
  const last = points[points.length - 1];
  const area =
    points.length > 1
      ? `M ${first.x.toFixed(1)} ${baseY.toFixed(1)} L ${points
          .map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
          .join(' L ')} L ${last.x.toFixed(1)} ${baseY.toFixed(1)} Z`
      : '';

  return { points, line, area, minBuy: rawMin, maxBuy: rawMax };
}

/** سعر الصرف رقم عادي (ليس مبلغاً بأصغر وحدة) — عشريتان على الأكثر */
function formatRate(value: number): string {
  return value.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

export interface RateChartProps {
  history: RatePoint[];
  currency: Currency;
  market: RateMarket;
  /** وضع "العين": لا تُطبع أي قيمة رقمية إطلاقاً */
  hide?: boolean;
}

/** رسم خطي تفاعلي لسعر عملة مقابل الليرة خلال آخر ٧ أو ٣٠ يوماً */
export function RateChart({ history, currency, market, hide }: RateChartProps) {
  const theme = useTheme();
  const [win, setWin] = useState<RateWindow>(30);
  if (hide) return <Text style={{ color: theme.muted, textAlign: 'center', padding: 24 }}>{HIDDEN_AMOUNT}</Text>;
  // Drop the selection and all plot data on hide, but remember the preferred window.
  return <VisibleRateChart key={`${currency}:${market}`} history={history} currency={currency}
    market={market} win={win} setWin={setWin} />;
}

function VisibleRateChart({ history, currency, market, win, setWin }: Omit<RateChartProps, 'hide'> & {
  win: RateWindow;
  setWin: (window: RateWindow) => void;
}) {
  const theme = useTheme();
  const { t } = useI18n();
  // عقد الاتجاه: لا اتجاه `rtl` على أي حاوية — الترتيب من `rowStyle` وحده،
  // والمحاذاة الفيزيائية هنا مشتقّة من اللغة صراحةً (`isRTL`) لا من الجذر.
  const { isRTL, rowStyle, textStyle } = useAppLayout();
  const { fontSize } = getTypeScale(useWindowDimensions().width).overline;
  const [picked, setPicked] = useState<number | null>(null);
  const [measured, setMeasured] = useState(0);
  // معرّف فريد للتدرّج: تكرار `id` ثابت في أكثر من رسم على الشاشة نفسها يجعل
  // المحرّك يستخدم أول تعريف فقط. `useId` يعطي معرّفاً لكل تركيب (بلا محارف ممنوعة).
  const fillId = `rate-fill-${useId().replace(/[^a-zA-Z0-9_-]/g, '') || 'x'}`;
  const W = Math.round(Math.min(MAX_W, Math.max(MIN_W, measured || DEFAULT_W)));

  const onLayout = (event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.width);
    if (next > 0 && Math.abs(next - measured) > 1) setMeasured(next);
  };

  const series = useMemo(
    () => rateSeries(history, currency, market, win),
    [history, currency, market, win]
  );
  const change = seriesChangePct(series);
  const geo = useMemo(() => buildGeometry(series, W), [series, W]);

  // الليرة بلا سعر صرف (١/١ دائماً) — الواجهة الأم تمنعها، ونعالجها هنا بهدوء
  if (currency === 'SYP' || !geo) {
    return (
      <View
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          paddingVertical: 24,
          paddingHorizontal: 16,
          gap: 7,
          backgroundColor: theme.cardAlt,
          borderColor: theme.border,
          borderWidth: 1,
          borderRadius: 14,
        }}
      >
        <AppIcon name="activity" color={theme.primary} size={20} />
        <Text style={[{ color: theme.muted, fontSize: 12.5, textAlign: 'center' }, textStyle]}>
          {t('rateHistory.empty')}
        </Text>
      </View>
    );
  }

  const lastIndex = geo.points.length - 1;
  const last = geo.points[lastIndex];
  const endpoint = <Circle cx={last.x} cy={last.y} r={4.5} fill={theme.primary} stroke={theme.cardAlt} strokeWidth={2} />;
  const activeIndex = picked !== null && picked >= 0 && picked <= lastIndex ? picked : null;
  const focus = activeIndex === null ? null : geo.points[activeIndex];
  const tooltipLeft = focus
    ? Math.max(4, Math.min(W - CARD_W - 4, focus.x - CARD_W / 2))
    : 0;

  // اختيار أقرب نقطة لإصبع المستخدم (لمس أو سحب)
  const pickNearest = (locationX: number) => {
    const count = geo.points.length;
    if (count <= 1) {
      setPicked(0);
      return;
    }
    const step = (W - PAD_X * 2) / (count - 1);
    const index = Math.round((locationX - PAD_X) / step);
    setPicked(Math.max(0, Math.min(count - 1, index)));
  };

  return (
    <View style={{ gap: 10 }}>
      {/* السعر الأحدث + شارة نسبة التغيّر */}
      <View style={[rowStyle, { alignItems: 'flex-start', gap: 10 }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[{ color: theme.muted, fontSize }, textStyle]}>
            {currencyShortOf(currency)}
          </Text>
          <Text
            style={[
              { color: theme.text, fontSize: 17, fontWeight: '900', fontVariant: ['tabular-nums'] },
              textStyle,
            ]}
            numberOfLines={1}
          >
            {formatRate(last.buy)}
          </Text>
        </View>
        <View style={{ alignItems: isRTL ? 'flex-end' : 'flex-start', gap: 3 }}>
          <Text style={[{ color: theme.muted, fontSize }, textStyle]}>
            {t('rateHistory.change')}
          </Text>
          {change === null ? (
            <Text style={[{ color: theme.muted, fontSize: 12, fontWeight: '800' }, textStyle]}>—</Text>
          ) : (
            <View
              style={{
                paddingHorizontal: 9,
                paddingVertical: 4,
                borderRadius: 999,
                backgroundColor: change >= 0 ? theme.incomeSoft : theme.expenseSoft,
              }}
            >
              <Text
                style={[
                  {
                    color: change >= 0 ? theme.income : theme.expense,
                    fontSize: 12,
                    fontWeight: '800',
                    fontVariant: ['tabular-nums'],
                  },
                  textStyle,
                  { writingDirection: 'ltr' },
                ]}
              >
                {`${change >= 0 ? '+' : ''}${change.toFixed(1)}%`}
              </Text>
            </View>
          )}
        </View>
      </View>

      {/* مبدّل النافذة الزمنية */}
      <View style={[rowStyle, { gap: 8 }]}>
        {RATE_WINDOWS.map((option) => (
          <Chip
            key={option}
            label={t(WINDOW_KEY[option])}
            active={option === win}
            onPress={() => {
              setWin(option);
              setPicked(null);
            }}
          />
        ))}
      </View>

      {/* صندوق الرسم */}
      <View
        onLayout={onLayout}
        style={{
          width: '100%',
          alignSelf: 'center',
          backgroundColor: theme.cardAlt,
          borderColor: theme.cardBorder ?? theme.border,
          borderWidth: 1,
          borderRadius: 14,
          overflow: 'hidden',
        }}
      >
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          <Defs>
            <LinearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={theme.primary} stopOpacity={0.3} />
              <Stop offset="1" stopColor={theme.primary} stopOpacity={0.02} />
            </LinearGradient>
          </Defs>

          {/* شبكة أفقية: لون الثيم `muted` بشفافية — لا خطوط بيضاء على خلفية بيضاء */}
          {GRID.map((ratio) => {
            const y = PAD_TOP + ratio * (H - PAD_TOP - PAD_BOTTOM);
            return (
              <Line
                key={ratio}
                x1={PAD_X}
                y1={y}
                x2={W - PAD_X}
                y2={y}
                stroke={theme.muted}
                strokeOpacity={0.32}
                strokeWidth={1}
              />
            );
          })}

          {geo.area ? (
            <ChartReveal key={`${win}:${geo.points.length}:${last.day}`} width={W} height={H}>
              <Path d={geo.area} fill={`url(#${fillId})`} />
              <Polyline points={geo.line} fill="none" stroke={theme.primary} {...chartSeriesStroke} />
              {endpoint}
            </ChartReveal>
          ) : endpoint}

          {/* Keep direct touch feedback outside the animated plot. */}
          {focus ? (
            <Line
              x1={focus.x}
              y1={PAD_TOP - 4}
              x2={focus.x}
              y2={H - PAD_BOTTOM}
              stroke={theme.border}
              strokeWidth={1}
              strokeDasharray="3 3"
            />
          ) : null}
          {focus && activeIndex !== lastIndex ? (
            <Circle cx={focus.x} cy={focus.y} r={4} fill={theme.primary} />
          ) : null}
        </Svg>

        {/* طبقة لمس شفافة فوق الرسم: تختار أقرب نقطة */}
        <View
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={(event: GestureResponderEvent) => pickNearest(event.nativeEvent.locationX)}
          onResponderMove={(event: GestureResponderEvent) => pickNearest(event.nativeEvent.locationX)}
        />

        {/* بطاقة التلميح العائمة — غير قابلة للمس حتى لا تحجب السحب */}
        {focus ? (
          <View
            style={{
              position: 'absolute',
              top: 6,
              left: tooltipLeft,
              width: CARD_W,
              pointerEvents: 'none',
              backgroundColor: theme.card,
              borderColor: theme.border,
              borderWidth: 1,
              borderRadius: 10,
              paddingVertical: 6,
              paddingHorizontal: 9,
              gap: 2,
            }}
          >
            <Text style={[{ color: theme.muted, fontSize, fontVariant: ['tabular-nums'] }, textStyle]}>
              {focus.day.slice(5)}
            </Text>
            <Text style={[{ color: theme.text, fontSize: 12, fontWeight: '800' }, textStyle]}>
              {t('settings.rates.buySell', {
                buy: formatRate(focus.buy),
                sell: formatRate(focus.sell),
              })}
            </Text>
          </View>
        ) : null}
      </View>

      {/* أعلى وأدنى سعر في النافذة — الصف يتبع لغة التطبيق */}
      <View style={[rowStyle, { gap: 8 }]}>
        <Text style={[{ flex: 1, color: theme.muted, fontSize }, textStyle]}>
          {`${t('rateHistory.high')} `}
          <Text style={{ color: theme.text, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
            {formatRate(geo.maxBuy)}
          </Text>
        </Text>
        <Text style={[{ flex: 1, color: theme.muted, fontSize }, textStyle]}>
          {`${t('rateHistory.low')} `}
          <Text style={{ color: theme.text, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
            {formatRate(geo.minBuy)}
          </Text>
        </Text>
      </View>
    </View>
  );
}
