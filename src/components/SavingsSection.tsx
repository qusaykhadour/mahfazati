import { KeyboardActions } from './KeyboardScrollView';
import { subscribeAppLocked } from '../lib/lock-signal';
import { KeyboardAwareModal } from './KeyboardAwareModal';
import { AppIcon } from './AppIcon';
import { BalanceSummaryCard } from './BalanceSummaryCard';
import React, { useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { Text } from './AppText';
import { useRouter } from 'expo-router';
import {
  Btn,
  AddButton,
  Card,
  CountText,
  Empty,
  Field,
  MoneyText,
  ProgressBar,
  SectionTitle,
  useAppLayout,
} from './ui';
import {
  addPricedMinor,
  currencySymbolOf,
  fromSypMinor,
  moneyText,
  parseAmount,
  percent,
  toSypMinor,
} from '../lib/money';
import { goalRatio, moveGoalSaved, type GoalMove } from '../lib/savings-goals';
import { HIDDEN_AMOUNT } from '../lib/privacy';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { inkHero, tilePalette, spacing } from '../theme/design-tokens';
import type { Goal } from '../lib/types';

export function SavingsSection({ showAddButton = true }: { showAddButton?: boolean }) {
  const router = useRouter();
  const { textStyle, rowStyle } = useAppLayout();
  const { t } = useI18n();
  const addLabel = t('savings.add');
  const { db, theme, updateGoal } = useStore();
  const { width } = useWindowDimensions();
  const hide = db.settings.hideAmounts === true;
  const { goals, settings } = db;
  const savings = React.useMemo(() => {
    if (hide || goals.length === 0) return null;
    const totalFor = (key: 'saved' | 'target') => goals.reduce<number | null>(
      (sum, goal) => addPricedMinor(sum, toSypMinor(goal[key], goal.currency, settings)), 0);
    const totalSyp = totalFor('saved');
    const targetSyp = totalFor('target');
    return {
      totals: {
        primaryMinor: totalSyp, primaryCurrency: 'SYP',
        secondaryMinor: totalSyp === null ? null : fromSypMinor(totalSyp, 'USD', settings), secondaryCurrency: 'USD',
      } as const,
      targetSyp, targetUsd: targetSyp === null ? null : fromSypMinor(targetSyp, 'USD', settings),
    };
  }, [goals, settings, hide]);

  /** الهدف المفتوح للحركة (إيداع/سحب) واتجاه الحركة والمبلغ المكتوب */
  const [openGoalId, setOpenGoalId] = useState<string | null>(null);
  const [move, setMove] = useState<GoalMove>('deposit');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');

  const openMove = (goal: Goal, next: GoalMove) => {
    setOpenGoalId(goal.id);
    setMove(next);
    setAmount('');
    setError('');
  };

  const closeMove = () => {
    setOpenGoalId(null);
    setAmount('');
    setError('');
  };

  React.useEffect(() => subscribeAppLocked(closeMove), []);

  const confirmMove = (goal: Goal) => {
    const amountMinor = parseAmount(amount, goal.currency);
    const result = moveGoalSaved(goal.saved, amountMinor, move);
    if (!result.changed) {
      setError(t('savings.errAmount'));
      return;
    }
    updateGoal(goal.id, { saved: result.saved });
    closeMove();
  };

  const goalCard = (goal: Goal) => {
    const open = openGoalId === goal.id;
    return (
      <Card key={goal.id} style={{ gap: 10, width: '100%', minWidth: 0 }}>
        <View style={[rowStyle, { alignItems: 'center', gap: 10 }]}>
          <Text style={[textStyle,{color:theme.text, fontSize:16, fontWeight:'600',flex:1}]}>{goal.name}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t('common.edit')}
            onPress={() => router.push({ pathname: '/goal-form', params: { id: goal.id } })}
            style={{width:48,height:48,alignItems:'center',justifyContent:'center'}}>
            <AppIcon name="pencil" size={22} color={theme.text} />
          </Pressable>
        </View>
        {hide ? (
          <Text style={[textStyle, { color: theme.muted, fontWeight: '600', fontSize: 16 }]}>{HIDDEN_AMOUNT}</Text>
        ) : <>
          <View style={[rowStyle,{alignItems:'center',justifyContent:'space-between',gap:10}]}>
            <MoneyText amount={goal.saved} currency={goal.currency} fitNumber
              style={{flex:1}} textStyle={{fontWeight:'600', fontSize:16}} />
            <Text style={{fontVariant:['tabular-nums'],color:theme.text,fontSize:15}}>{percent(goal.saved,goal.target)}%</Text>
          </View>
          <ProgressBar value={goalRatio(goal.saved, goal.target)} color={tilePalette[theme.name].goal} />
        </>}
        {!hide && <View style={[rowStyle,{gap:8,flexWrap:'wrap',alignItems:'center'}]}>
          <Text style={[textStyle,{color:theme.muted,fontSize:13}]}>{t('debts.form.remaining')}</Text>
          <MoneyText amount={Math.max(0,goal.target-goal.saved)} currency={goal.currency}
            color={theme.muted} textStyle={{fontSize:13,fontWeight:'600'}} />
          <Text style={[textStyle,{color:theme.muted,fontSize:13}]}>
            {t('savings.goalTarget', {target: moneyText(goal.target,goal.currency)})}
          </Text>
        </View>}
        {!hide && goal.note ? <Text style={[textStyle,{color:theme.muted,fontSize:13}]}>{goal.note}</Text> : null}
        <View style={[rowStyle,{gap:12,flexWrap:'wrap'}]}>
          {(['deposit','withdraw'] as const).map(action => (
            <Pressable key={action} accessibilityRole="button" onPress={() => openMove(goal,action)}
              style={[rowStyle,{gap:6,minHeight:48,minWidth:48,alignItems:'center'}]}>
              <AppIcon name={action === 'deposit' ? 'plus' : 'minus'} size={18} color={theme.primary} />
              <Text style={[textStyle,{color:theme.primary,fontSize:14,fontWeight:'600'}]}>
                {action === 'deposit' ? t('savings.deposit') : t('savings.withdraw')}
              </Text>
            </Pressable>
          ))}
        </View>
        {open ? (
          <KeyboardAwareModal visible presentation="sheet" onClose={closeMove}
            title={move === 'deposit' ? t('savings.depositTo', { name: goal.name }) : t('savings.withdrawFrom', { name: goal.name })}>
            <Field
              label={t('savings.amount', { sym: currencySymbolOf(goal.currency) })}
              value={amount}
              onChangeText={(text) => {
                setAmount(text);
                setError('');
              }}
              placeholder="0"
              keyboardType="decimal-pad"
              autoFocus
            />
            {error ? (
              <Text style={[{ color: theme.expense, fontSize: 12, fontWeight: '700' }, textStyle]}>
                {error}
              </Text>
            ) : null}
            <KeyboardActions>
              <View style={[rowStyle, { gap: 8 }]}>
                <Btn
                  label={t('common.confirm')}
                  variant="emerald"
                  style={{ flex: 1 }}
                  onPress={() => confirmMove(goal)}
                />
                <Btn label={t('common.cancel')} variant="soft" style={{ flex: 1 }} onPress={closeMove} />
              </View>
            </KeyboardActions>
          </KeyboardAwareModal>
        ) : null}
      </Card>
    );
  };

  return (
    <View style={{ gap: spacing[3], width: '100%' }}>
      <SectionTitle
        right={
          /* 🔷 4B-5: العدّاد رقمٌ وكلمةٌ في كتلتين — «0 هدف» صحيحة دائماً */
          showAddButton && db.goals.length > 0 ? <AddButton label={addLabel} onPress={() => router.push('/goal-form')} /> : !hide && <CountText
            count={db.goals.length}
            unit={t('units.goal')}
            color={theme.muted}
            textStyle={{ fontSize: 12 }}
          />
        }
      >
        {t('savings.sectionTitle')}
      </SectionTitle>

      {goals.length > 0 && (
        <BalanceSummaryCard title={t('savings.total')} width={width} totals={savings?.totals ?? null}
          count={showAddButton ? goals.length : undefined} unit={t('units.goal')}>
          {savings && (
            <View style={[rowStyle, { alignItems: 'center', gap: 6, flexWrap: 'wrap', minHeight: 48,
              borderTopWidth: 1, borderTopColor: inkHero.divider, paddingVertical: 8 }]}>
              <Text style={[textStyle, { color: inkHero.footer, fontSize: 13 }]}>{t('savings.ofGoalsLead')}</Text>
              {savings.targetSyp !== null && <MoneyText amount={savings.targetSyp} currency="SYP" fitNumber color={inkHero.footer}
                style={{ maxWidth: '100%' }} textStyle={{ fontSize: 13, fontWeight: '600' }} />}
              {savings.targetUsd === null
                ? <Text style={[textStyle, { color: inkHero.secondary }]}>{t('rates.totalUnavailable')}</Text>
                : <MoneyText amount={savings.targetUsd} currency="USD" prefix="≈ " fitNumber color={inkHero.secondary}
                  style={{ maxWidth: '100%' }} textStyle={{ fontSize: 13, fontWeight: '600' }} />}
            </View>
          )}
        </BalanceSummaryCard>
      )}

      {db.goals.length === 0 ? (
        <Card>
          <Empty emoji="target" art="savings" text={t('savings.empty')} hint={t('savings.emptyHint')} />
        </Card>
      ) : (
        <View style={{ gap: 14 }}>
          {db.goals.map((goal) => goalCard(goal))}
        </View>
      )}

      {showAddButton && db.goals.length === 0 ? (
        <Btn
          label={addLabel}
          icon="plus"
          variant="emerald"
          onPress={() => router.push('/goal-form')}
        />
      ) : null}
    </View>
  );
}
