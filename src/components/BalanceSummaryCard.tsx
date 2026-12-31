// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { Platform, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useI18n } from '../lib/i18n';
import { HIDDEN_AMOUNT } from '../lib/privacy';
import { isolateBidi } from '../lib/rtl';
import type { WealthSummary } from '../lib/selectors';
import type { Currency } from '../lib/types';
import { breakpoints, getTypeScale, inkHero, motion } from '../theme/design-tokens';
import { Text } from './AppText';
import { JadeCard } from './JadeMotion';
import { CountText, MoneyText, useAppLayout, useTheme } from './ui';

// Same curves as the home balance, batched into one path per card.
const waves = Array.from({ length: 22 }, (_, i) =>
  `M${-110 + 6 * i} 210 C ${60 + 6 * i} ${180 - 5 * i},${-35 + 6 * i} ${30 - 4 * i},${245 + 6 * i} ${-25 - 4 * i}`
).join(' ');

export const CardIdentityLines = React.memo(function CardIdentityLines({ surface }: {
  surface: 'ink' | 'light' | 'dark';
}) {
  const light = surface === 'light';
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }}>
      <Svg width="100%" height="100%" viewBox="0 0 360 200" preserveAspectRatio="none"
        accessible={Platform.OS === 'web' ? undefined : false} aria-hidden>
        <Path d={waves} fill="none" stroke={light ? inkHero.mark : inkHero.wave}
          strokeWidth={surface === 'ink' ? 0.75 : 1} opacity={light ? 0.48 : surface === 'ink' ? 0.14 : 0.11} />
      </Svg>
    </View>
  );
});

const badge = {
  alignItems: 'center', justifyContent: 'center', minHeight: 30, paddingHorizontal: 10,
  borderRadius: 999, borderWidth: 1, borderColor: `${motion.emeraldGlow}47`,
  backgroundColor: `${motion.emeraldGlow}1A`,
} as const;

type Totals = Pick<WealthSummary, 'primaryMinor' | 'primaryCurrency' | 'secondaryMinor' | 'secondaryCurrency'>;

/** Only the presentation is shared. Hidden cards receive no amounts or target footer. */
export function BalanceSummaryCard({ title, width, totals, count, unit, children }: React.PropsWithChildren<{
  title: string;
  width: number;
  totals: Totals | null;
  count?: number;
  unit: string;
}>) {
  const theme = useTheme();
  const { t } = useI18n();
  const { rowStyle, textStyle } = useAppLayout();
  const wide = width >= breakpoints.mediumMin;
  const { balance } = getTypeScale(width);
  const unavailable = (currency: Currency) => (
    <Text style={[textStyle, { color: inkHero.secondary }]}>
      {t('rates.totalUnavailable')}{' · '}{isolateBidi(currency)}
    </Text>
  );

  return (
    <JadeCard mode={theme.name} hero style={{
      overflow: 'hidden', backgroundColor: inkHero.surface, justifyContent: 'center', gap: 7,
      paddingHorizontal: wide ? 24 : 20, paddingTop: wide ? 20 : 13, paddingBottom: wide ? 12 : 8,
    }}>
      <CardIdentityLines surface="ink" />
      <View style={[rowStyle, { alignItems: 'center', justifyContent: 'space-between', gap: 8 }]}>
        <Text style={[textStyle, { color: inkHero.secondary, flex: 1, fontSize: 14, fontWeight: '500' }]}>
          {title}
        </Text>
        {totals && count !== undefined && (
          <View style={[rowStyle, badge]}>
            <CountText count={count} unit={unit} color={inkHero.secondary} textStyle={{ fontSize: 12, fontWeight: '600' }} />
          </View>
        )}
      </View>
      <View style={{ minHeight: wide ? 96 : 78, justifyContent: 'center' }}>
        {totals === null ? (
          <Text style={[textStyle, { ...balance, color: inkHero.ink, fontWeight: '600' }]}>{HIDDEN_AMOUNT}</Text>
        ) : <>
          {totals.primaryMinor === null ? unavailable(totals.primaryCurrency)
            : <MoneyText animate align="start" amount={totals.primaryMinor} currency={totals.primaryCurrency} fitNumber
              unitSize={18} color={inkHero.ink} style={{ width: '100%' }}
              textStyle={{ ...balance, fontWeight: '600' }} />}
          {totals.secondaryMinor === null ? unavailable(totals.secondaryCurrency)
            : <MoneyText align="start" prefix="≈ " amount={totals.secondaryMinor} currency={totals.secondaryCurrency} fitNumber
              color={inkHero.secondary} style={{ width: '100%' }}
              textStyle={{ fontSize: 15, lineHeight: 21, fontWeight: '500' }} />}
        </>}
      </View>
      {totals !== null && children}
    </JadeCard>
  );
}
