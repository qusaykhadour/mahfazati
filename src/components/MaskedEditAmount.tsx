// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { View } from 'react-native';
import { useCloseOnAppStateLoss } from '../lib/app-state-close';
import { HIDDEN_AMOUNT } from '../lib/privacy';
import { radius, spacing, touch } from '../theme/design-tokens';
import { Text } from './AppText';
import { useAppLayout, useTheme } from './ui';

/** A read-only replacement, not an input with a hidden value. */
export function MaskedEditAmount({ label }: { label: string }) {
  const theme = useTheme();
  const { textStyle } = useAppLayout();
  return (
    <View style={{ gap: spacing[1] }}>
      <Text style={[textStyle, { color: theme.muted }]}>{label}</Text>
      <View style={{ minHeight: touch.min, justifyContent: 'center', paddingHorizontal: spacing[3],
        backgroundColor: theme.cardAlt, borderColor: theme.border, borderWidth: 1, borderRadius: radius.card }}>
        <Text style={[textStyle, { color: theme.text }]}>{HIDDEN_AMOUNT}</Text>
      </View>
    </View>
  );
}

/** Permission is scoped to this mounted form and this record, never the global setting. */
export function useEditAmountReveal(privateMode: boolean, recordKey: string | undefined) {
  const session = React.useMemo(() => ({ privateMode, recordKey }), [privateMode, recordKey]);
  const [revealed, setRevealed] = React.useState<object | null>(null);
  const hasReveal = revealed === session;
  useCloseOnAppStateLoss(() => setRevealed(null), hasReveal);
  return { locked: privateMode && !hasReveal, reveal: () => setRevealed(session) };
}
