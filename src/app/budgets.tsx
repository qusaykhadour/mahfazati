import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useDir } from '../components/rtl';
import { useRouter } from 'expo-router';
import { Card, Header, SectionTitle, Btn, Field, Screen, useTheme } from '../components/ui';
import { TabBar } from '../components/TabBar';
import { ResponsiveNavigation } from '../components/ResponsiveNavigation';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { budgetRows, todayMonthKey, categoryById } from '../lib/selectors';
import { formatMoney, parseAmount } from '../lib/money';

export default function BudgetsScreen() {
  const { db, addBudget, removeBudget } = useStore();
  const { t } = useI18n();
  const theme = useTheme();
  const { align: alignText, row: dirRow } = useDir();
  const router = useRouter();
  const month = todayMonthKey();
  const rows = useMemo(() => budgetRows(db, month), [db]);
  const [pickCategoryId, setPickCategoryId] = useState('');
  const [cap, setCap] = useState('');
  const [error, setError] = useState('');

  const expenseCats = db.categories.filter((c) => c.kind === 'expense');
  const anyOver = rows.some((r) => r.level === 'over');
  const anyWarn = rows.some((r) => r.level === 'warn');

  const save = () => {
    setError('');
    if (!pickCategoryId) {
      setError(t('budgets.errCategory'));
      return;
    }
    const amount = parseAmount(cap, 'SYP');
    if (amount <= 0) {
      setError(t('budgets.errAmount'));
      return;
    }
    addBudget({ categoryId: pickCategoryId, capMinor: amount, month });
    setPickCategoryId('');
    setCap('');
  };

  return (
    <ResponsiveNavigation>
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <Screen>
        <Header title={t('budgets.title')} subtitle={t('budgets.subtitle', { month })} />

        {anyOver ? (
          <Card>
            <Text style={{ color: theme.expense, fontSize: 13, fontWeight: '800', textAlign: alignText }}>
              {t('budgets.overBanner')}
            </Text>
          </Card>
        ) : anyWarn ? (
          <Card>
            <Text style={{ color: theme.transfer, fontSize: 13, fontWeight: '800', textAlign: alignText }}>
              {t('budgets.warnBanner')}
            </Text>
          </Card>
        ) : null}

        <SectionTitle>{t('budgets.thisMonth')}</SectionTitle>
        {rows.length === 0 ? (
          <Card>
            <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: alignText }}>
              {t('budgets.empty')}
            </Text>
          </Card>
        ) : (
          rows.map(({ budget, spentMinor, ratio, level }) => {
            const cat = categoryById(db, budget.categoryId);
            const barColor = level === 'over' ? theme.expense : level === 'warn' ? theme.transfer : theme.income;
            const pct = Math.round(Math.min(ratio, 1) * 100);
            return (
              <Card key={budget.id}>
                <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}>
                  <Text style={{ fontSize: 18 }}>{cat?.emoji ?? '🏷️'}</Text>
                  <Text style={{ color: theme.text, fontWeight: '800', flex: 1, textAlign: alignText }}>
                    {cat?.name ?? budget.categoryId}
                  </Text>
                  <Pressable onPress={() => removeBudget(budget.id)} hitSlop={8}>
                    <Text style={{ color: theme.muted, fontSize: 16 }}>✕</Text>
                  </Pressable>
                </View>
                <Text style={{ color: theme.muted, fontSize: 12, marginTop: 4, textAlign: alignText }}>
                  {t('budgets.row', {
                    spent: formatMoney(spentMinor, 'SYP', { hidden: db.settings.hideAmounts === true }),
                    cap: formatMoney(budget.capMinor, 'SYP', { hidden: db.settings.hideAmounts === true }),
                    pct,
                  })}
                </Text>
                <View
                  style={{
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: theme.cardAlt,
                    marginTop: 8,
                    overflow: 'hidden',
                  }}
                >
                  <View
                    style={{
                      height: 6,
                      borderRadius: 3,
                      backgroundColor: barColor,
                      width: `${Math.max(2, pct)}%`,
                    }}
                  />
                </View>
              </Card>
            );
          })
        )}

        <SectionTitle>{t('budgets.addTitle')}</SectionTitle>
        <Card>
          <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 8, textAlign: alignText }}>
            {t('budgets.pickCategory')}
          </Text>
          <View style={{ flexDirection: dirRow, flexWrap: 'wrap', gap: 6 }}>
            {expenseCats.map((c) => {
              const active = pickCategoryId === c.id;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => setPickCategoryId(c.id)}
                  style={{
                    backgroundColor: active ? theme.primary : theme.cardAlt,
                    borderRadius: 14,
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderWidth: 1,
                    borderColor: active ? theme.primary : theme.border,
                  }}
                >
                  <Text style={{ color: active ? theme.onPrimary : theme.text, fontSize: 12.5 }}>
                    {c.emoji} {c.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Field
            label={t('budgets.capLabel')}
            value={cap}
            onChangeText={setCap}
            keyboardType="decimal-pad"
            placeholder="150000"
          />
          {error ? (
            <Text style={{ color: theme.expense, fontSize: 12.5, textAlign: alignText }}>
              {error}
            </Text>
          ) : null}
          <Btn label={t('budgets.save')} onPress={save} />
        </Card>
      </Screen>
      <TabBar />
      </View>
    </ResponsiveNavigation>
  );
}
