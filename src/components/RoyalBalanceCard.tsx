/** Current-space balances. Conversion and aggregation stay in integer minor units. */
import React from 'react';
import { Platform, Pressable, useWindowDimensions, View } from 'react-native';
import { Text } from './AppText';
import { AppIcon } from './AppIcon';
import Svg, { Path } from 'react-native-svg';
import { KeyboardAwareModal } from './KeyboardAwareModal';
import { fetchRatesSafe } from '../lib/rates';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { MoneyText, useAppLayout, useTheme } from './ui';
import { accountBalance } from '../lib/selectors';
import { minorFactor, rateQuote } from '../lib/money';
import { countActiveAccounts } from '../lib/account-count';
import { isolateBidi } from '../lib/rtl';
import { breakpoints, inkHero, components, getTypeScale, touch } from '../theme/design-tokens';
import type { Currency, DB, Settings } from '../lib/types';

/* ==================== جمع BigInt للمال ==================== */

/** سقف الأعداد الآمنة — أي تجاوز يُشبَع بدل أن يُقرَّب بصمت */
const MAX_SAFE_MINOR = Number.MAX_SAFE_INTEGER;

/**
 * سعر الصرف بست خانات عشرية كعدد صحيح: 15000.25 → 15000250000n.
 * الغرض: تحويل الضرب والقسمة كلها إلى `BigInt` بلا أي فاصلة عائمة في السلسلة.
 */
const RATE_MICRO = 1_000_000n;

function bigFromMinor(value: number): bigint {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0n;
  return BigInt(Math.round(value));
}

/** BigInt → number مع تشبيع على النطاق الآمن (لا NaN ولا كسور) */
function bigToSafeNumber(value: bigint): number {
  if (value > BigInt(MAX_SAFE_MINOR)) return MAX_SAFE_MINOR;
  if (value < BigInt(-MAX_SAFE_MINOR)) return -MAX_SAFE_MINOR;
  return Number(value);
}

/** قسمة BigInt بتقريب نصف-بعيداً-عن-الصفر — سالب الأرصدة (سحب على المكشوف) يبقى سالباً */
function divRound(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) return 0n;
  const negative = numerator < 0n !== denominator < 0n;
  const absN = numerator < 0n ? -numerator : numerator;
  const absD = denominator < 0n ? -denominator : denominator;
  const quotient = (absN * 2n + absD) / (absD * 2n);
  return negative ? -quotient : quotient;
}

/** سعر سالب/صفر/غير منتهٍ = لا سعر (لا نخترع قيمة) */
function rateMicroOf(rate: number): bigint {
  if (!Number.isFinite(rate) || rate <= 0) return 0n;
  return BigInt(Math.round(rate * Number(RATE_MICRO)));
}

/**
 * مبلغ بأصغر وحدة بعملة ما → ليرة سورية (أصغر وحدة) بـBigInt.
 * يقابل `toSypMinor` في money.ts لكنه لا يمرّ بـNumber في الجمع.
 * `null` = العملة بلا سعر معروف (تُستبعد من الإجمالي ولا تُقدَّر بصفر كاذب).
 */
function sypFromBig(minor: bigint, code: Currency, settings: Settings): bigint | null {
  if (code === 'SYP') return minor;
  const micro = rateMicroOf(rateQuote(settings, code).buy);
  if (micro === 0n) return null;
  const factor = BigInt(minorFactor(code));
  return divRound(minor * micro, factor * RATE_MICRO);
}

/**
 * ليرة سورية (أصغر وحدة) → عملة أخرى بأصغر وحدتها، بتحويل واحد وتقريب واحد.
 * يقابل `fromSypMinor` مع نفس الحماية من الفاصلة العائمة.
 */
function fromSypBig(sypMinor: bigint, code: Currency, settings: Settings): bigint | null {
  if (code === 'SYP') return sypMinor;
  const micro = rateMicroOf(rateQuote(settings, code).buy);
  if (micro === 0n) return null;
  const factor = BigInt(minorFactor(code));
  return divRound(sypMinor * factor * RATE_MICRO, micro);
}

export interface WealthRow {
  code: Currency;
  /** رصيد كل حسابات هذه العملة بأصغر وحدتها (قد يكون سالباً) */
  nativeMinor: number;
  /** ما يعادله بالليرة — null إن كانت العملة بلا سعر */
  sypMinor: number | null;
  /** نسبة من الثروة 0..100 — null إن كانت بلا سعر */
  sharePct: number | null;
}

export interface WealthSummary {
  /** الإجمالي بالعملة الأساس (أصغر وحدة) — جمع BigInt ثم تحويل واحد */
  primaryMinor: number;
  /** ما يعادله بعملة العرض الثانية (الدولار عادة) */
  secondaryMinor: number;
  primaryCurrency: Currency;
  secondaryCurrency: Currency;
  /** العملات بلا سعر — مستبعدة من الإجمالي */
  unpriced: Currency[];
  /** شرائح العملات مرتّبة تنازلياً بقيمتها */
  rows: WealthRow[];
}

/**
 * ملخّص الثروة: جمع أرصدة الحسابات غير المؤرشفة لكل عملة (BigInt)، ثم تحويل كل
 * حزمة إلى الليرة بسعرها المجمّد، ثم جمع الإجمالي بـBigInt، وأخيراً تحويل واحد
 * للعملة الأساس وواحد لعملة العرض. لا جمع عائم في أي خطوة.
 */
export const balanceCodes: Currency[] = ['SYP','USD','TRY','EUR'];

export function balancePair(settings: Settings): [Currency, Currency] {
  const a = balanceCodes.find(c => c === (settings.balancePrimary ?? settings.baseCurrency)) ?? 'SYP';
  const b = balanceCodes.find(c => c === settings.balanceSecondary && c !== a);
  return [a, b ?? (a === 'USD' ? 'SYP' : 'USD')];
}

export function summarizeWealth(db: DB): WealthSummary {
  const settings = db.settings;
  const buckets = new Map<Currency, bigint>();

  for (const account of db.accounts) {
    if (account.archived) continue;
    const balance = accountBalance(db, account.id);
    buckets.set(account.currency, (buckets.get(account.currency) ?? 0n) + bigFromMinor(balance));
  }

  let totalSyp = 0n;
  const unpriced: Currency[] = [];
  const raw: Array<{ code: Currency; nativeMinor: bigint; syp: bigint | null }> = [];

  for (const [code, nativeMinor] of buckets) {
    const syp = sypFromBig(nativeMinor, code, settings);
    if (syp === null) unpriced.push(code);
    else totalSyp += syp;
    raw.push({ code, nativeMinor, syp });
  }

  const totalAbs = totalSyp < 0n ? -totalSyp : totalSyp;
  const rows: WealthRow[] = raw
    .map(({ code, nativeMinor, syp }) => {
      const pct =
        syp === null || totalAbs === 0n
          ? null
          : Math.round((Number(syp < 0n ? -syp : syp) * 100) / Number(totalAbs));
      return {
        code,
        nativeMinor: bigToSafeNumber(nativeMinor),
        sypMinor: syp === null ? null : bigToSafeNumber(syp),
        sharePct: pct,
      };
    })
    .sort((a, b) => {
      // الشرائح المسعّرة أولاً، وكلٌّ بقيمته المطلقة تنازلياً
      if (a.sypMinor === null && b.sypMinor === null) return 0;
      if (a.sypMinor === null) return 1;
      if (b.sypMinor === null) return -1;
      return Math.abs(b.sypMinor) - Math.abs(a.sypMinor);
    });

  const [base, secondary] = balancePair(settings);
  const primaryBig = fromSypBig(totalSyp, base, settings) ?? 0n;
  const secondaryBig = fromSypBig(totalSyp, secondary, settings);

  return {
    primaryMinor: bigToSafeNumber(primaryBig),
    secondaryMinor: secondaryBig === null ? 0 : bigToSafeNumber(secondaryBig),
    primaryCurrency: base,
    secondaryCurrency: secondary,
    unpriced,
    rows,
  };
}

const waves = [
  "M-110 210 C 60 180,-35 30,245 -25",
  "M-104 210 C 66 175,-29 26,251 -29",
  "M-98 210 C 72 170,-23 22,257 -33",
  "M-92 210 C 78 165,-17 18,263 -37",
  "M-86 210 C 84 160,-11 14,269 -41",
  "M-80 210 C 90 155,-5 10,275 -45",
  "M-74 210 C 96 150,1 6,281 -49",
  "M-68 210 C 102 145,7 2,287 -53",
  "M-62 210 C 108 140,13 -2,293 -57",
  "M-56 210 C 114 135,19 -6,299 -61",
  "M-50 210 C 120 130,25 -10,305 -65",
  "M-44 210 C 126 125,31 -14,311 -69",
  "M-38 210 C 132 120,37 -18,317 -73",
  "M-32 210 C 138 115,43 -22,323 -77",
  "M-26 210 C 144 110,49 -26,329 -81",
  "M-20 210 C 150 105,55 -30,335 -85",
  "M-14 210 C 156 100,61 -34,341 -89",
  "M-8 210 C 162 95,67 -38,347 -93",
  "M-2 210 C 168 90,73 -42,353 -97",
  "M4 210 C 174 85,79 -46,359 -101",
  "M10 210 C 180 80,85 -50,365 -105",
  "M16 210 C 186 75,91 -54,371 -109"
];
const WaveLayer = React.memo(function WaveLayer() {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }}>
      {/* v4.1.0 — decorative waves: `accessible` must stay off the DOM <svg> on web (React DOM
          rejects a boolean for a non-boolean attribute), hidden natively and on web alike. */}
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 360 200"
        preserveAspectRatio="none"
        accessible={Platform.OS === 'web' ? undefined : false}
        aria-hidden
      >
        {waves.map(d => <Path key={d} d={d} stroke={inkHero.wave} strokeWidth={0.75} opacity={0.14} fill="none" />)}
      </Svg>
    </View>
  );
});

export function RoyalBalanceCard({ compact = false }: { compact?: boolean }) {
  const { db, updateSettings } = useStore();
  const { t } = useI18n();
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const { width } = useWindowDimensions();
  const tablet = width >= breakpoints.mediumMin && !compact;
  const scale = getTypeScale(width);
  const hidden = db.settings.hideAmounts === true;
  const wealth = React.useMemo(() => summarizeWealth(db), [db]);
  const activeAccounts = countActiveAccounts(db);
  const [detail, setDetail] = React.useState(false);
  const [picker, setPicker] = React.useState<'primary' | 'secondary' | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);
  const [notice, setNotice] = React.useState('');
  function choose(code: Currency) {
    const [a,b] = balancePair(db.settings);
    const primary = picker === 'primary' ? code : code === a ? b : a;
    const secondary = picker === 'secondary' ? code : code === b ? a : b;
    updateSettings({ balancePrimary: primary, balanceSecondary: secondary });
    setPicker(null);
  }
  async function refresh() {
    if (refreshing) return;
    setRefreshing(true);
    setNotice('');
    try {
      const rates = { ...db.settings.rates };
      const previous = Object.fromEntries(Object.entries(rates).map(([k,v])=>[k,v?.parallel]));
      const result = await fetchRatesSafe(previous);
      if (!result.found.length) { setNotice(t('rates.sourceUnavailable')); return; }
      for (const code of result.found) {
        const parallel = result.quotes[code];
        if (parallel) rates[code] = {parallel, official: rates[code]?.official ?? { buy:0, sell:0, manual:true }};
      }
      updateSettings({rates});
      setNotice(t('wallet.refreshed'));
    } catch { setNotice(t('rates.sourceUnavailable')); }
    finally { setRefreshing(false); }
  }
  const market = rateQuote(db.settings, 'USD');
  const official = rateQuote(db.settings, 'USD', 'official');
  const quote = (n: number) => n ? isolateBidi(String(n)) : '—';
  const base = compact ? scale.h2 : scale.balance;
  return (
    <View style={{
      overflow: 'hidden', backgroundColor: inkHero.surface,
      borderRadius: components.balanceCard.radius, justifyContent: 'center',
      minHeight: tablet ? components.balanceCard.minimumHeightTablet : components.balanceCard.minimumHeightPhone,
      paddingHorizontal: tablet ? 24 : 20, paddingTop: tablet ? 20 : 13, paddingBottom: tablet ? 12 : 8,
    }}>
      <WaveLayer />
      <View style={[rowStyle, { alignItems: 'center', justifyContent: 'space-between' }]}>
        <Text style={[textStyle, { color: inkHero.secondary, flex: 1, fontSize: 14, fontWeight: '500' }]}>
          {t('home.wealth.currentSpace')}
        </Text>
        <Pressable onPress={() => updateSettings({ hideAmounts: !hidden })}
          accessibilityRole="button" accessibilityState={{ selected: hidden }}
          accessibilityLabel={hidden ? t('home.amounts.show') : t('home.amounts.hide')}
          style={{ width: touch.min, height: touch.min, marginHorizontal: -9, marginVertical: -6,
            alignItems: 'center', justifyContent: 'center' }}>
          <AppIcon name={hidden ? 'eye-off' : 'eye'} color={inkHero.ink} size={20} />
        </Pressable>
      </View>
      <View style={{ minHeight: 96, justifyContent: 'center' }}>
        <View accessibilityElementsHidden={hidden}
            importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}>
          {hidden ? <Text style={[textStyle, { ...base, color: inkHero.ink }]}>••••</Text> : (
          <>
            {(['primary', 'secondary'] as const).map(slot => {
              const first = slot === 'primary';
              const currency = first ? wealth.primaryCurrency : wealth.secondaryCurrency;
              const amount = first ? wealth.primaryMinor : wealth.secondaryMinor;
              return <Pressable key={slot} accessibilityRole="button"
                accessibilityHint={t('wallet.currency')} onPress={() => setPicker(slot)}
                style={{minHeight:48,justifyContent:'center',marginLeft:first?0:52}}>
                {rateQuote(db.settings,currency).buy > 0 ?
                  <MoneyText amount={amount} currency={currency} prefix={first ? '' : '≈ '}
                    fitNumber unitSize={first ? 18 : 12} color={first ? inkHero.ink : inkHero.secondary}
                    textStyle={first ? { ...base, fontWeight:'600' } : {fontSize:15,lineHeight:21,fontWeight:'500'}} />
                  : <Text style={[textStyle,{color:inkHero.secondary}]}>{'— '+currency}</Text>}
              </Pressable>;
            })}
          </>
        )}
        </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t('wallet.refresh')}
          accessibilityState={{busy:refreshing}} disabled={refreshing} onPress={refresh}
          style={{position:'absolute',bottom:0,left:0,width:48,height:48,alignItems:'center',justifyContent:'center'}}>
          <AppIcon name={refreshing?'clock':'refresh-cw'} color={inkHero.link} size={19}/>
        </Pressable>
      </View>
      {notice ? <Text accessibilityLiveRegion="polite" style={[textStyle,{color:inkHero.secondary,fontSize:13}]}>{notice}</Text> : null}
      <KeyboardAwareModal title={t('wallet.currency')} presentation="sheet" visible={picker !== null} onClose={() => setPicker(null)}>
        {balanceCodes.map(code => <Pressable key={code} accessibilityRole="button" onPress={()=>choose(code)}
          style={[rowStyle,{alignItems:'center',minHeight:52,justifyContent:'space-between'}]}>
          <Text style={{color:theme.text,fontWeight:'600'}}>{code}</Text>
          {code === (picker==='primary'?wealth.primaryCurrency:wealth.secondaryCurrency) ?
            <AppIcon name="check" color={theme.primary} size={20}/> : null}
        </Pressable>)}
      </KeyboardAwareModal>
      <View style={[rowStyle, { minHeight: 48, borderTopWidth: 1, borderTopColor: inkHero.divider,
        marginTop: 13, alignItems: 'center', justifyContent: 'space-between', gap: 6 }]}>
        <Text style={[textStyle, { color: inkHero.footer, fontSize: 13, flexShrink: 1 }]}>
          {hidden ? '••••' : t('home.accountsCount', { n: isolateBidi(String(activeAccounts)) })}
        </Text>
        <Pressable accessibilityRole="button" onPress={() => setDetail(true)}
          style={[rowStyle, { alignItems: 'center', minHeight: 48, gap: 7 }]}>
          <AppIcon name="chart-pie" color={inkHero.link} size={18} />
          <Text style={{ color: inkHero.link, fontSize: 13, fontWeight: '600' }}>{t('home.currencyDetails')}</Text>
        </Pressable>
      </View>
      <KeyboardAwareModal title={t('home.currencyDetails')} presentation="sheet" visible={detail} onClose={() => setDetail(false)}>
        {hidden ? <Text style={[textStyle, { color: theme.text }]}>••••</Text> : (
          <>
            {wealth.rows.map(row => (
              <View key={row.code} style={[rowStyle, { justifyContent: 'space-between', minHeight: 52,
                alignItems: 'center', gap: 8, borderBottomWidth: 1, borderBottomColor: theme.border }]}>
                <MoneyText amount={row.nativeMinor} currency={row.code} fitNumber style={{ flex: 1 }} />
                <Text style={{ color: theme.muted, fontVariant: ['tabular-nums'] }}>
                  {row.sharePct === null ? '—' : isolateBidi(row.sharePct.toFixed(1) + '%')}
                </Text>
              </View>
            ))}
            <Text style={[textStyle, { color: theme.muted }]}>{t('home.marketBuy', { buy: quote(market.buy), sell: quote(market.sell) })}</Text>
            <Text style={[textStyle, { color: theme.muted }]}>{t('home.official', { buy: quote(official.buy) })}</Text>
          </>
        )}
      </KeyboardAwareModal>
    </View>
  );
}

export default RoyalBalanceCard;
