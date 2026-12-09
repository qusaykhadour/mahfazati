import React from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { TabBar } from '../components/TabBar';
import { ResponsiveNavigation } from '../components/ResponsiveNavigation';
import {
  Btn,
  Card,
  Empty,
  Header,
  ProgressBar,
  Screen,
  SectionTitle,
  cardShadow,
  useAppLayout,
  useTheme,
} from '../components/ui';
import { formatMoney, fromSypMinor, percent, toSypMinor } from '../lib/money';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import {
  colors,
  getContentMaxWidth,
  getTypeScale,
  palette,
  radius,
  spacing,
  touch,
} from '../theme/design-tokens';

/**
 * المدّخرات (الأهداف المالية).
 *
 * البطاقة العلوية صارت «زمردية ملكية» بتصميم موحّد مع `RoyalBalanceCard`:
 * خلفية `palette.emerald[900]` (#0B1914) في الوضعين + إطار ذهبي `palette.gold[500]`
 * (#D4AF37) بسماكة 1dp. نصوصها:
 *   - العناوين الصغيرة: `palette.gold[300]` (#F5D061) — تباين ≈ 11:1 على #0B1914 (AA/AAA).
 *   - الأرقام والعنوان الكبير: `colors.onHeader` (#F5F7F6) — تباين ≈ 16:1.
 * لا يُستخدم #D4AF37 كلون نص على الزمردي لأنه أضعف من الحدّ المريح للنص الصغير.
 *
 * زر الإضافة "+" صار بنفس الهوية (زمردي + إطار ذهبي + رمز ذهبي) وبمساحة لمس
 * `touch.min` = 48dp بدل 38dp السابق.
 */
export default function SavingsScreen() {
  const { textStyle, rowStyle } = useAppLayout();
  const { t } = useI18n();
  const { db, theme } = useStore();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const hide = db.settings.hideAmounts === true;
  const twoColumns = width >= 768;
  const contentMaxWidth = getContentMaxWidth(width);
  const typeScale = getTypeScale(width);

  const totalSyp = db.goals.reduce((s, g) => s + toSypMinor(g.saved, g.currency, db.settings), 0);
  const totalUsd = fromSypMinor(totalSyp, 'USD', db.settings);
  const targetSyp = db.goals.reduce((s, g) => s + toSypMinor(g.target, g.currency, db.settings), 0);
  const targetUsd = fromSypMinor(targetSyp, 'USD', db.settings);

  return (
    <ResponsiveNavigation>
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <Screen>
          <View
            style={{
              width: '100%',
              maxWidth: contentMaxWidth > 0 ? contentMaxWidth : undefined,
              alignSelf: 'center',
              gap: 14,
            }}
          >
            <Header
              title={t('savings.title')}
              subtitle={t('savings.subtitle')}
              right={
                <Pressable
                  onPress={() => router.push('/goal-form')}
                  accessibilityRole="button"
                  accessibilityLabel={t('savings.add')}
                  style={{
                    width: touch.min,
                    height: touch.min,
                    borderRadius: radius.pill,
                    backgroundColor: palette.emerald[900],
                    borderWidth: 1,
                    borderColor: palette.gold[500],
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={[{ color: palette.gold[300], fontSize: 22, fontWeight: '800' }, textStyle, { textAlign: 'center' }]}>+</Text>
                </Pressable>
              }
            />

            {/* البطاقة الملكية: زمردي #0B1914 + إطار ذهبي 1dp في الوضعين */}
            <View
              style={[
                {
                  backgroundColor: palette.emerald[900],
                  borderColor: palette.gold[500],
                  borderWidth: 1,
                  borderRadius: radius.card,
                  padding: width >= 600 ? spacing[5] : spacing[4],
                  gap: 6,
                },
                cardShadow(theme),
              ]}
            >
              <Text
                style={[
                  { color: palette.gold[300], fontSize: 12.5, fontWeight: '800' },
                  textStyle,
                ]}
              >
                {t('savings.total')}
              </Text>
              <Text
                style={[
                  {
                    color: colors.onHeader,
                    fontSize: typeScale.balance.fontSize,
                    lineHeight: typeScale.balance.lineHeight,
                    fontWeight: '900',
                    fontVariant: ['tabular-nums'],
                  },
                  textStyle,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {formatMoney(totalSyp, 'SYP', { hidden: hide })}
              </Text>
              <Text
                style={[
                  { color: palette.gold[300], fontSize: 15, fontWeight: '700' },
                  textStyle,
                ]}
                numberOfLines={1}
              >
                {formatMoney(totalUsd, 'USD', { hidden: hide })}
              </Text>
              <Text
                style={[
                  { color: colors.onHeaderMuted, fontSize: 11.5, marginTop: 2 },
                  textStyle,
                ]}
              >
                {t('savings.ofGoals', {
                  syp: formatMoney(targetSyp, 'SYP', { hidden: hide }),
                  usd: formatMoney(targetUsd, 'USD', { hidden: hide }),
                })}
              </Text>
            </View>

            <SectionTitle>{t('savings.count', { n: db.goals.length })}</SectionTitle>

            {db.goals.length === 0 ? (
              <Card>
                <Empty emoji="🎯" text={t('savings.empty')} hint={t('savings.emptyHint')} />
              </Card>
            ) : (
              <View style={[rowStyle, { flexWrap: 'wrap', gap: 14 }]}>
                {db.goals.map((goal) => {
                  const ratio = goal.target > 0 ? Math.min(1, goal.saved / goal.target) : 0;
                  const done = goal.target > 0 && goal.saved >= goal.target;
                  return (
                    <Pressable
                      key={goal.id}
                      onPress={() => router.push({ pathname: '/goal-form', params: { id: goal.id } })}
                      accessibilityRole="button"
                      style={{ flexGrow: 1, flexBasis: twoColumns ? '47%' : '100%', minWidth: 0 }}
                    >
                      <Card style={{ gap: 8 }}>
                        <View style={[rowStyle, { alignItems: 'center', gap: 8 }]}>
                          <Text style={{ fontSize: 18 }}>{done ? '🏆' : '🎯'}</Text>
                          <Text
                            style={[
                              { color: theme.text, fontWeight: '800', fontSize: 15.5, flex: 1, minWidth: 0 },
                              textStyle,
                            ]}
                            numberOfLines={2}
                          >
                            {goal.name}
                          </Text>
                          {/* النسبة رقم لاتيني: اتجاه الكتابة يمنع انقلاب علامة % حوله */}
                          <Text
                            style={[
                              {
                                color: done ? theme.income : theme.primary,
                                fontWeight: '800',
                                fontSize: 14,
                                fontVariant: ['tabular-nums'],
                              },
                              textStyle,
                            ]}
                            numberOfLines={1}
                          >
                            {percent(goal.saved, goal.target)}%
                          </Text>
                        </View>
                        <ProgressBar value={ratio} color={done ? theme.income : theme.primary} />
                        {/* المدفوع أولاً ثم الهدف: ترتيب منطقي واحد، والانعكاس البصري من rowStyle */}
                        <View style={[rowStyle, { justifyContent: 'space-between', alignItems: 'baseline' }]}>
                          <Text
                            style={[
                              { color: theme.text, fontSize: 12.5, fontWeight: '700' },
                              textStyle,
                            ]}
                            numberOfLines={1}
                          >
                            {formatMoney(goal.saved, goal.currency, { hidden: hide })}
                          </Text>
                          <Text
                            style={[{ color: theme.muted, fontSize: 12 }, textStyle]}
                            numberOfLines={1}
                            ellipsizeMode="middle"
                          >
                            {t('savings.goalTarget', {
                              target: formatMoney(goal.target, goal.currency, { hidden: hide }),
                            })}
                          </Text>
                        </View>
                        {goal.note ? (
                          <Text style={[{ color: theme.muted, fontSize: 11.5 }, textStyle]}>
                            {goal.note}
                          </Text>
                        ) : null}
                      </Card>
                    </Pressable>
                  );
                })}
              </View>
            )}

            <Btn label={t('savings.add')} icon="＋" variant="soft" onPress={() => router.push('/goal-form')} />
          </View>
        </Screen>
        <TabBar />
      </View>
    </ResponsiveNavigation>
  );
}
