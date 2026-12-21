// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { Switch, View } from 'react-native';
import { useI18n } from '../lib/i18n';
import { useUpdates } from '../lib/update-state';
import { AppIcon } from './AppIcon';
import { Text } from './AppText';
import { JadeCard } from './JadeMotion';
import { Btn, SoftButton, useAppLayout, useTheme } from './ui';

export function UpdateControls() {
  const { t } = useI18n();
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const { phase, autoUpdateCheckEnabled, loaded, check, toggle, open, version } = useUpdates();
  const checking = phase === 'checking';
  const message = phase === 'idle' ? '' : t('update.' + phase);
  return <View style={{ gap: 10 }}>
    <View style={[rowStyle, { gap: 12, alignItems: 'center', minHeight: 48 }]}>
      <Text style={[textStyle, { color: theme.text, flex: 1, fontWeight: '600' }]}>{t('update.autoTitle')}</Text>
      <Switch accessibilityLabel={t('update.autoTitle')} disabled={!loaded}
        trackColor={{ true: theme.primary, false: theme.border }}
        value={autoUpdateCheckEnabled} onValueChange={toggle} />
    </View>
    <Text style={[textStyle, { color: theme.muted, fontSize: 13 }]}>{t('update.autoNote')}</Text>
    <SoftButton label={t('update.check')} icon="refresh-cw" disabled={!loaded || checking} onPress={check} />
    {message ? <Text accessibilityLiveRegion="polite" style={[textStyle, { color: theme.text }]}>{message}</Text> : null}
    {version && !checking ? <>
      <Text accessibilityLiveRegion="polite" style={[textStyle, { color: theme.text, fontWeight: '600' }]}>
        {t('update.available', { v: 'v' + version })}
      </Text>
      <Btn icon="external-link" label={t('update.download')} onPress={open} />
      <Text style={[textStyle, { color: theme.muted, fontSize: 13 }]}>{t('update.browser')}</Text>
    </> : null}
  </View>;
}

export function UpdateBanner() {
  const { t } = useI18n();
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const { version, visible, open, later, phase } = useUpdates();
  if (!visible || !version) return null;
  return <JadeCard mode={theme.name} style={{ gap: 10, padding: 14, elevation: 3, backgroundColor: theme.card }}>
    <View style={[rowStyle, { alignItems: 'center', gap: 10 }]}>
      <AppIcon name="refresh-cw" size={20} color={theme.primary} />
      <Text accessibilityLiveRegion="polite"
        style={[textStyle, { color: theme.text, fontSize: 16, fontWeight: '600', flex: 1 }]}>
        {t('update.available', { v: 'v' + version })}
      </Text>
    </View>
    <Text style={[textStyle, { color: theme.muted, fontSize: 13 }]}>
      {t(phase === 'openFailed' ? 'update.openFailed' : 'update.browser')}
    </Text>
    <View style={[rowStyle, { flexWrap: 'wrap', gap: 10 }]}>
      <SoftButton label={t('update.action')} small icon="external-link" style={{ flexGrow: 1 }} onPress={open} />
      <SoftButton label={t('update.later')} small style={{ flexGrow: 1 }} onPress={later} />
    </View>
  </JadeCard>;
}
