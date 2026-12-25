// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Text } from './AppText';
import { Btn, Card, SectionTitle, useAppLayout, useTheme } from './ui';
import { useI18n } from '../lib/i18n';
import { useStore } from '../lib/store';
import { requestConfirm } from '../lib/confirm-queue';
import { isLiveLedgerSupported, type LedgerSource } from '../lib/ledger-source';
import {
  activateSqliteLedgerAfterVerification,
  getActiveLedgerSource,
  migrateActiveSpaceToSqliteLedger,
  rollbackSqliteLedgerToAsync,
} from '../lib/storage';

/**
 * v4.6.4 — بطاقة التحكّم في الدفتر الصفّي المحلي (SQLite Live Ledger) داخل الإعدادات.
 *
 * - تعرض المحرّك النشط للمساحة الحالية (`async` افتراضياً أو `sqlite` بعد ترحيل متحقَّق).
 * - التفعيل يمرّ بترحيل متحقَّق + مطابقة مالية كاملة قبل قلب العلم.
 * - الرجوع يحفظ/يدمج أحدث دفتر من SQLite إلى AsyncStorage بتحقق قراءة كامل
 *   **قبل** قلب العلم فلا يضيع أي سجل مالي كُتب بعد التفعيل.
 */
export function LiveLedgerCard(): React.JSX.Element {
  const theme = useTheme();
  const { textStyle } = useAppLayout();
  const { t } = useI18n();
  const { reloadActiveProfile } = useStore();
  const supported = isLiveLedgerSupported();
  const [source, setSource] = useState<LedgerSource>('async');
  const [loading, setLoading] = useState(supported);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [isError, setIsError] = useState(false);

  const refresh = useCallback(async () => {
    if (!supported) {
      setSource('async');
      setLoading(false);
      return;
    }
    try {
      setSource(await getActiveLedgerSource());
    } catch {
      setSource('async');
    } finally {
      setLoading(false);
    }
  }, [supported]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleActivate = useCallback(async () => {
    if (!supported || busy) return;
    const confirmed = await requestConfirm({
      title: t('ledger.activateConfirmTitle'),
      message: t('ledger.activateConfirmBody'),
      confirmLabel: t('ledger.activateBtn'),
      cancelLabel: t('common.cancel'),
    });
    if (!confirmed) return;
    setBusy(true);
    setStatusMsg('');
    setIsError(false);
    try {
      const migrated = await migrateActiveSpaceToSqliteLedger();
      if (!migrated.ok) {
        setIsError(true);
        setStatusMsg(t('ledger.migrateFailed'));
        return;
      }
      const activated = await activateSqliteLedgerAfterVerification();
      if (!activated.ok) {
        setIsError(true);
        setStatusMsg(t('ledger.activateFailed'));
        return;
      }
      await reloadActiveProfile();
      setSource('sqlite');
      setStatusMsg(t('ledger.activateSuccess'));
    } catch {
      setIsError(true);
      setStatusMsg(t('ledger.activateFailed'));
    } finally {
      setBusy(false);
    }
  }, [busy, reloadActiveProfile, supported, t]);

  const handleRollback = useCallback(async () => {
    if (!supported || busy) return;
    const confirmed = await requestConfirm({
      title: t('ledger.rollbackConfirmTitle'),
      message: t('ledger.rollbackConfirmBody'),
      confirmLabel: t('ledger.rollbackBtn'),
      cancelLabel: t('common.cancel'),
    });
    if (!confirmed) return;
    setBusy(true);
    setStatusMsg('');
    setIsError(false);
    try {
      const result = await rollbackSqliteLedgerToAsync();
      if (!result.ok) {
        setIsError(true);
        setStatusMsg(t('ledger.rollbackFailed'));
        return;
      }
      await reloadActiveProfile();
      setSource('async');
      setStatusMsg(t('ledger.rollbackSuccess'));
    } catch {
      setIsError(true);
      setStatusMsg(t('ledger.rollbackFailed'));
    } finally {
      setBusy(false);
    }
  }, [busy, reloadActiveProfile, supported, t]);

  return (
    <>
      <SectionTitle>{t('ledger.title')}</SectionTitle>
      <Card style={{ gap: 10 }}>
        <Text style={[textStyle, { color: theme.muted, fontSize: 11.5, lineHeight: 18 }]}>
          {t('ledger.note')}
        </Text>
        <Text
          accessibilityLiveRegion="polite"
          style={[textStyle, { color: theme.text, fontSize: 12.5, fontWeight: '700' }]}
        >
          {loading
            ? t('ledger.checking')
            : source === 'sqlite'
              ? t('ledger.modeSqlite')
              : t('ledger.modeAsync')}
        </Text>
        {!supported ? (
          <Text style={[textStyle, { color: theme.muted, fontSize: 11.5 }]}>
            {t('ledger.webUnsupported')}
          </Text>
        ) : busy ? (
          <View style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={theme.primary} />
          </View>
        ) : source === 'sqlite' ? (
          <Btn
            label={t('ledger.rollbackBtn')}
            icon="refresh"
            variant="soft"
            onPress={() => void handleRollback()}
          />
        ) : (
          <Btn
            label={t('ledger.activateBtn')}
            icon="layers"
            variant="soft"
            onPress={() => void handleActivate()}
          />
        )}
        {statusMsg ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[
              textStyle,
              {
                color: isError ? theme.expense : theme.income,
                fontSize: 11.5,
                fontWeight: '700',
              },
            ]}
          >
            {statusMsg}
          </Text>
        ) : null}
      </Card>
    </>
  );
}
