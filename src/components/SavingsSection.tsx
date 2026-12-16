import React, { useState } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import {
  Btn,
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
  useTheme,
} from './ui';
import {
  countLabel,
  currencySymbolOf,
  fromSypMinor,
  moneyText,
  parseAmount,
  percent,
  toSypMinor,
} from '../lib/money';
import { goalCompleted, goalRatio, moveGoalSaved, type GoalMove } from '../lib/savings-goals';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { getTypeScale, radius, spacing } from '../theme/design-tokens';
import type { Goal } from '../lib/types';

/**
 * 💰 قسم «المدخرات والأهداف» — مكوّن واحد يظهر في مكانين:
 *  ١) داخل شاشة «الحسابات» (`src/app/accounts.tsx`) — هذا هو المكان الرسمي في
 *     Phase 4A-2، لأن المدخرات جزء من الثروة لا شاشة مستقلة.
 *  ٢) داخل المسار الاحتياطي `/savings` (`src/app/savings.tsx`) — بقي عاملاً حتى
 *     لا ينكسر أي رابط/اختصار قديم.
 *
 * الهوية (Royal Ivory / Royal Emerald) مطابقة لبطاقة الرصيد:
 *  - الفاتح: تدرّج العاجي `lightColors.balanceGradient` + إطار ذهبي 1.5dp ونصوص
 *    `onBalance*` (النِسب المقاسة موثّقة في `design-tokens.ts`).
 *  - الداكن: تدرّج الزمردي `gradients.balance` + إطار ذهبي 1dp.
 *
 * الأخضر/الأحمر الدلاليان محصوران بإشارات الحركات: نسبة الهدف تُرسم بالزمردي/
 * الذهبي، لا بالأخضر الدلالي. زرّ إضافة الهدف واحد فقط (لا تكرار).
 */
function GoalPill({
  label,
  onPress,
  tone = 'soft',
}: {
  label: string;
  onPress: () => void;
  tone?: 'soft' | 'accent';
}) {
  const theme = useTheme();
  const { textStyle } = useAppLayout();
  const accent = tone === 'accent';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        minHeight: 48,
        minWidth: 48,
        justifyContent: 'center',
        paddingVertical: 9,
        paddingHorizontal: 12,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: accent ? (theme.addBorder ?? theme.border) : theme.cardBorder ?? theme.border,
        backgroundColor: accent ? (theme.addSurface ?? theme.primary) : theme.cardAlt,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text
        style={[
          textStyle,
          {
            color: accent ? (theme.onAddSurface ?? theme.onPrimary) : theme.primary,
            fontSize: 12,
            fontWeight: '800',
            textAlign: 'center',
          },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function SavingsSection({ showAddButton = true }: { showAddButton?: boolean }) {
  const router = useRouter();
  const { textStyle, rowStyle } = useAppLayout();
  const { t, locale } = useI18n();
  const { db, theme, updateGoal } = useStore();
  const { width } = useWindowDimensions();
  const hide = db.settings.hideAmounts === true;
  const twoColumns = width >= 768;
  const typeScale = getTypeScale(width);

  /** هوية البطاقة: عاجية في الفاتح وزمردية في الداكن — من `RoyalPanel` وحدها */
  const royalInk = useRoyalInk();
  const titleColor = royalInk.title;
  const figureColor = royalInk.figure;
  const secondaryColor = royalInk.secondary;
  const noteColor = royalInk.note;

  const totalSyp = db.goals.reduce((sum, goal) => sum + toSypMinor(goal.saved, goal.currency, db.settings), 0);
  const totalUsd = fromSypMinor(totalSyp, 'USD', db.settings);
  const targetSyp = db.goals.reduce((sum, goal) => sum + toSypMinor(goal.target, goal.currency, db.settings), 0);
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
    const done = goalCompleted(goal.saved, goal.target);
    const open = openGoalId === goal.id;
    return (
      <Card form key={goal.id} style={{ gap: 10, flexGrow: 1, flexBasis: twoColumns ? '47%' : '100%', minWidth: 0 }}>
        <View style={[rowStyle, { alignItems: 'center', gap: 8 }]}>
          <Text style={{ fontSize: 18 }}>{done ? '🏆' : '🎯'}</Text>
          <Text
            style={[{ color: theme.text, fontWeight: '800', fontSize: 15.5, flex: 1, minWidth: 0 }, textStyle]}
            numberOfLines={2}
          >
            {goal.name}
          </Text>
          <Text
            style={[
              {
                // 🔷 v4.0.0: الزمردي/الذهبي بدل الأخضر الدلالي — الأخضر للحركات فقط
                color: done ? theme.primary : theme.transfer,
                fontWeight: '800',
                fontSize: 14,
                fontVariant: ['tabular-nums'],
              },
              textStyle,
              { writingDirection: 'ltr' },
            ]}
            numberOfLines={1}
          >
            {percent(goal.saved, goal.target)}%
          </Text>
        </View>

        <ProgressBar value={ratio} color={done ? theme.primary : theme.transfer} />

        <View style={[rowStyle, { justifyContent: 'space-between', alignItems: 'baseline' }]}>
          <MoneyText
            amount={goal.saved}
            currency={goal.currency}
            hidden={hide}
            color={theme.text}
            textStyle={{ fontSize: 12.5, fontWeight: '700' }}
          />
          <Text
            style={[{ color: theme.muted, fontSize: 12 }, textStyle]}
            numberOfLines={1}
            ellipsizeMode="middle"
          >
            {t('savings.goalTarget', {
              target: moneyText(goal.target, goal.currency, { hidden: hide }),
            })}
          </Text>
        </View>

        {goal.note ? (
          <Text style={[{ color: theme.muted, fontSize: 11.5 }, textStyle]}>{goal.note}</Text>
        ) : null}

        <View style={[rowStyle, { gap: 8, flexWrap: 'wrap' }]}>
          <GoalPill label={`＋ ${t('savings.deposit')}`} tone="accent" onPress={() => openMove(goal, 'deposit')} />
          <GoalPill label={`− ${t('savings.withdraw')}`} onPress={() => openMove(goal, 'withdraw')} />
          <GoalPill
            label={`✏️ ${t('common.edit')}`}
            onPress={() => router.push({ pathname: '/goal-form', params: { id: goal.id } })}
          />
        </View>

        {open ? (
          <View style={{ gap: 8 }}>
            <Text style={[{ color: theme.muted, fontSize: 12 }, textStyle]}>
              {move === 'deposit' ? t('savings.depositTo', { name: goal.name }) : t('savings.withdrawFrom', { name: goal.name })}
            </Text>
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
            <View style={[rowStyle, { gap: 8 }]}>
              <Btn
                label={t('common.confirm')}
                variant="emerald"
                style={{ flex: 1 }}
                onPress={() => confirmMove(goal)}
              />
              <Btn label={t('common.cancel')} variant="soft" style={{ flex: 1 }} onPress={closeMove} />
            </View>
          </View>
        ) : null}
      </Card>
    );
  };

  return (
    <View style={{ gap: spacing[3], width: '100%' }}>
      <SectionTitle
        right={
          /* 🔷 4B-5: العدّاد رقمٌ وكلمةٌ في كتلتين — «0 هدف» صحيحة دائماً */
          <CountText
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
      <RoyalPanel style={{ gap: 8 }}>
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
      </RoyalPanel>

      {db.goals.length === 0 ? (
        <Card>
          <Empty emoji="🎯" text={t('savings.empty')} hint={t('savings.emptyHint')} />
        </Card>
      ) : (
        <View style={[rowStyle, { flexWrap: 'wrap', gap: spacing[3] }]}>
          {db.goals.map((goal) => goalCard(goal))}
        </View>
      )}

      {showAddButton ? (
        <Btn
          label={t('savings.add')}
          icon="＋"
          variant="emerald"
          onPress={() => router.push('/goal-form')}
        />
      ) : null}
    </View>
  );
}
