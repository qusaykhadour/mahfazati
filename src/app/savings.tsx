import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useDir } from '../components/rtl';
import { useRouter } from 'expo-router';
import { TabBar } from '../components/TabBar';
import {
  Btn,
  Card,
  Empty,
  Header,
  ProgressBar,
  Screen,
  SectionTitle,
  useTheme,
} from '../components/ui';
import { formatMoney, fromSypMinor, percent, toSypMinor } from '../lib/money';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';

export default function SavingsScreen() {
  const { align: alignText, row: dirRow } = useDir();
  const { t } = useI18n();
  const { db, theme } = useStore();
  const router = useRouter();
  const hide = db.settings.hideAmounts === true;

  const totalSyp = db.goals.reduce((s, g) => s + toSypMinor(g.saved, g.currency, db.settings), 0);
  const totalUsd = fromSypMinor(totalSyp, 'USD', db.settings);
  const targetSyp = db.goals.reduce((s, g) => s + toSypMinor(g.target, g.currency, db.settings), 0);
  const targetUsd = fromSypMinor(targetSyp, 'USD', db.settings);

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <Header
          title={t('savings.title')}
          subtitle={t('savings.subtitle')}
          right={
            <Pressable
              onPress={() => router.push('/goal-form')}
              style={{
                width: 38,
                height: 38,
                borderRadius: 999,
                backgroundColor: theme.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: theme.onPrimary, fontSize: 20, fontWeight: '800' }}>+</Text>
            </Pressable>
          }
        />

        <Card tone="primary" style={{ gap: 6 }}>
          <Text style={{ color: theme.onPrimary, opacity: 0.82, fontSize: 12.5, textAlign: alignText }}>
            {t('savings.total')}
          </Text>
          <Text style={{ color: theme.onPrimary, fontSize: 25, fontWeight: '900', textAlign: alignText }}>
            {formatMoney(totalSyp, 'SYP', { hidden: hide })}
          </Text>
          <Text style={{ color: theme.onPrimary, opacity: 0.9, fontSize: 15, fontWeight: '700', textAlign: alignText }}>
            {formatMoney(totalUsd, 'USD', { hidden: hide })}
          </Text>
          <Text style={{ color: theme.onPrimary, opacity: 0.72, fontSize: 11.5, textAlign: alignText, marginTop: 2 }}>
            {t('savings.ofGoals', {
              syp: formatMoney(targetSyp, 'SYP', { hidden: hide }),
              usd: formatMoney(targetUsd, 'USD', { hidden: hide }),
            })}
          </Text>
        </Card>

        <SectionTitle>{t('savings.count', { n: db.goals.length })}</SectionTitle>

        {db.goals.length === 0 ? (
          <Card>
            <Empty
              emoji="🎯"
              text={t('savings.empty')}
              hint={t('savings.emptyHint')}
            />
          </Card>
        ) : (
          db.goals.map((goal) => {
            const ratio = goal.target > 0 ? Math.min(1, goal.saved / goal.target) : 0;
            const done = goal.target > 0 && goal.saved >= goal.target;
            return (
              <Pressable
                key={goal.id}
                onPress={() => router.push({ pathname: '/goal-form', params: { id: goal.id } })}
              >
                <Card style={{ gap: 8 }}>
                  <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}>
                    <Text style={{ fontSize: 18 }}>{done ? '🏆' : '🎯'}</Text>
                    <Text
                      style={{ color: theme.text, fontWeight: '800', fontSize: 15.5, flex: 1, textAlign: alignText }}
                    >
                      {goal.name}
                    </Text>
                    <Text style={{ color: done ? theme.income : theme.primary, fontWeight: '800', fontSize: 14 }}>
                      {percent(goal.saved, goal.target)}%
                    </Text>                  </View>
                  <ProgressBar value={ratio} color={done ? theme.income : theme.primary} />
                  <View style={{ flexDirection: dirRow, justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <Text style={{ color: theme.text, fontSize: 12.5, fontWeight: '700' }} numberOfLines={1}>
                      {formatMoney(goal.saved, goal.currency, { hidden: hide })}
                    </Text>
                    <Text style={{ color: theme.muted, fontSize: 12 }} numberOfLines={1} ellipsizeMode="middle">
                      {t('savings.goalTarget', { target: formatMoney(goal.target, goal.currency, { hidden: hide }) })}
                    </Text>
                  </View>
                  {goal.note ? (
                    <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
                      {goal.note}
                    </Text>
                  ) : null}
                </Card>
              </Pressable>
            );
          })
        )}

        <Btn label={t('savings.add')} icon="＋" variant="soft" onPress={() => router.push('/goal-form')} />
      </Screen>
      <TabBar />
    </View>
  );
}
