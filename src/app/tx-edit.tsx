import React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { TxForm } from '../components/TxForm';
import { BackBar, Btn, Card, Empty, Screen } from '../components/ui';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';

export default function TxEditScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { db } = useStore();
  const { t } = useI18n();
  const router = useRouter();
  const selected = db.txs.find((item) => item.id === id);
  const tx = selected?.linkedTransferRole
    ? db.txs.find(row=>row.kind==='transfer' && row.id===selected.transferGroupId)
    : selected;

  if (!tx) {
    return (
      <Screen>
        <BackBar title={t('tx.editTitle')} onBack={() => router.back()} />
        <Card>
          <Empty emoji="search" text={t('tx.notFound')} hint={t('tx.notFoundHint')} />
        </Card>
        <Btn label={t('common.back')} variant="soft" onPress={() => router.back()} />
      </Screen>
    );
  }

  return <TxForm key={tx.id} initial={tx} sheet />;
}
