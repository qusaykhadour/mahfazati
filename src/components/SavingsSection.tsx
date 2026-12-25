import { KeyboardActions } from './KeyboardScrollView';
import { subscribeAppLocked } from '../lib/lock-signal';
import { KeyboardAwareModal } from './KeyboardAwareModal';
import { AppIcon } from './AppIcon';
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
  RoyalPanel,
  SectionTitle,
  useAppLayout,
  useRoyalInk,
} from './ui';
import {
  addMinor,
  currencySymbolOf,
  fromSypMinor,
  moneyText,
  parseAmount,
  percent,
  toSypMinor,
} from '../lib/money';
import { goalRatio, moveGoalSaved, type GoalMove } from '../lib/savings-goals';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { getTypeScale, tilePalette, spacing } from '../theme/design-tokens';
import type { Goal } from '../lib/types';

export function SavingsSection({ showAddButton = true }: { showAddButton?: boolean }) {
  const router = useRouter();
  const { textStyle, rowStyle } = useAppLayout();
  const { t } = useI18n();
  const addLabel = t('savings.add');
  const { db, theme, updateGoal } = useStore();
  const { width } = useWindowDimensions();
  const hide = db.settings.hideAmounts === true;
  const typeScale = getTypeScale(width);

  /** هوية البطاقة: عاجية في الفاتح وزمردية في الداكن — من `RoyalPanel` وحدها */
  const royalInk = useRoyalInk();
  const titleColor = royalInk.title;
  const figureColor = royalInk.figure;
  const secondaryColor = royalInk.secondary;
  const noteColor = royalInk.note;

  const totalSyp = db.goals.reduce((sum, goal) => addMinor(sum, toSypMinor(goal.saved, goal.currency, db.settings)), 0);
  const totalUsd = fromSypMinor(totalSyp, 'USD', db.settings);
  const targetSyp = db.goals.reduce((sum, goal) => addMinor(sum, toSypMinor(goal.target, goal.currency, db.settings)), 0);
  const targetUsd = fromSypMinor(targetSyp, 'USD', db.settings);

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
    const ratio = goalRatio(goal.saved, goal.target);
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
        <View style={[rowStyle,{alignItems:'center',justifyContent:'space-between',gap:10}]}>
          <MoneyText amount={goal.saved} currency={goal.currency} hidden={hide} fitNumber
            style={{flex:1}} textStyle={{fontWeight:'600', fontSize:16}} />
          {!hide && <Text style={{fontVariant:['tabular-nums'],color:theme.text,fontSize:15}}>{percent(goal.saved,goal.target)}%</Text>}
        </View>
        <ProgressBar value={ratio} color={tilePalette[theme.name].goal} />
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
          showAddButton && db.goals.length > 0 ? <AddButton label={addLabel} onPress={() => router.push('/goal-form')} /> : <CountText
            count={db.goals.length}
            unit={t('units.goal')}
            color={theme.muted}
            textStyle={{ fontSize: 12 }}
          />
        }
      >
        {t('savings.sectionTitle')}
      </SectionTitle>

      {/* 💠 السطح الملكي الموحّد (Phase 4A-4) — نفس بطاقة كل حساب وبطاقة الديون */}
      {/*
        🔷 Phase 4B-8 — ترتيب عمودي نظيف يمنع تراكب السطور.

        العطل الميداني: كان الرقم الكبير (`0 ل.س`) ونصّ «من هدف 0 ل.س + $ 0.00»
        يتراكبان عمودياً. السبب أن `lineHeight` الرقم الكبير يأتي من `typeScale`
        بينما سطر الهدف يأتي بعده بفاصل ٢dp فقط داخل حاوية `gap: 6`، فيتلاصق
        الصفّان بصرياً على الهاتف. الحلّ: صندوق عمودي صريح للرقمين (`gap: 2`)،
        ثم المسافة قبل سطر الهدف صريحة (`marginTop: 8`) مع `lineHeight: 18`،
        فتُرسم الكتلتان كصفّين منفصلين دائماً.
      */}
      {db.goals.length > 0 && <RoyalPanel style={{ gap: 8 }}>
        <Text style={[{ color: titleColor, fontSize: 12.5, fontWeight: '800' }, textStyle]}>
          {t('savings.total')}
        </Text>
        {/* كتلة الأرقام: الرصيد الكبير ثم مكافئة بالدولار، صفّان مصفوفان صراحةً */}
        <View style={{ gap: 2 }}>
          <MoneyText
            amount={totalSyp}
            currency="SYP"
            hidden={hide}
            color={figureColor}
            fitNumber
            textStyle={{
              fontSize: typeScale.balance.fontSize,
              // سطر أطول من الخط نفسه كي لا تقصّ الأرقامُ السطرَ الذي تحتها
              lineHeight: Math.round(typeScale.balance.fontSize * 1.22),
              fontWeight: '900',
            }}
          />
          <MoneyText
            amount={totalUsd}
            currency="USD"
            hidden={hide}
            color={secondaryColor}
            textStyle={{ fontSize: 15, lineHeight: 20, fontWeight: '700' }}
          />
        </View>
        {/*
          سطر «من هدف … + …»: التسمية والأرقام في كتل منفصلة داخل صفّ فيزيائي،
          فلا يقفز الرمز إلى طرف السطر ولا يلتصق بالرقم الكبير أعلاه.
        */}
        <View style={[rowStyle, { alignItems: 'baseline', gap: 5, marginTop: 6, flexWrap: 'wrap' }]}>
          <Text style={[{ color: noteColor, fontSize: 11.5, lineHeight: 18 }, textStyle]}>
            {t('savings.ofGoalsLead')}
          </Text>
          {/* المبلغان عبر `MoneyText`: رقمٌ في `<Text>` ورمزٌ في آخر — لا نصّ مختلط */}
          <MoneyText
            amount={targetSyp}
            currency="SYP"
            hidden={hide}
            color={noteColor}
            textStyle={{ fontSize: 11.5, fontWeight: '700' }}
          />
          <Text style={{ color: noteColor, fontSize: 11.5, lineHeight: 18 }}>+</Text>
          <MoneyText
            amount={targetUsd}
            currency="USD"
            hidden={hide}
            color={noteColor}
            textStyle={{ fontSize: 11.5, fontWeight: '700' }}
          />
        </View>
      </RoyalPanel>}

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
