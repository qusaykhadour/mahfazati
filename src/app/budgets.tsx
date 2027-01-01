import { jadeHeader, roseAction } from '../theme/design-tokens';
import { HIDDEN_AMOUNT } from '../lib/privacy';
import { jadePill } from '../theme/design-tokens';
import { KeyboardActions } from '../components/KeyboardScrollView';
import { KeyboardAwareModal } from '../components/KeyboardAwareModal';
import { requestConfirm } from '../lib/confirm-queue';
import { subscribeAppLocked } from '../lib/lock-signal';
import { AppIcon, resolveAppIconName } from '../components/AppIcon';
import React, { useMemo, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { Text } from '../components/AppText';
import {
  AddButton,
  Btn,
  Card,
  Field,
  Header,
  MoneyText,
  ProgressBar,
  Screen,
  SectionTitle,
  useAppLayout,
  useTheme,
} from '../components/ui';
import { TabBar } from '../components/TabBar';
import { ResponsiveNavigation } from '../components/ResponsiveNavigation';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { isUntouchedDefault, localizeDefaultName } from '../lib/default-names';
import { budgetRows, todayMonthKey, categoryById } from '../lib/selectors';
import { parseAmount } from '../lib/money';
import { getContentMaxWidth, getLayoutClass } from '../theme/design-tokens';

/** اسم تصنيف معروض: يُترجم فقط إن كان افتراضياً ولم يعدّله المستخدم (المنطق في lib/default-names) */
function shownName(id: string, storedName: string, locale: string): string {
  return isUntouchedDefault(id, storedName)
    ? localizeDefaultName(id, storedName, locale)
    : storedName;
}

/**
 * مصاريف الشهر بحدود.
 *
 * تخطيط متجاوب: عمود واحد على الهاتف، وعمودان لبطاقات الميزانيات على التابلت
 * (Redmi Pad 2: 800dp عمودي / 1280dp أفقي) — والقائمة محصورة بـ`contentMaxWidth`
 * كي لا تتمدّد البطاقات على عرض الشاشة كاملاً.
 */
export default function BudgetsScreen() {
  const { db, addBudget, removeBudget } = useStore();
  const hide = db.settings.hideAmounts === true;
  const { t, locale } = useI18n();
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const { width } = useWindowDimensions();
  const layoutClass = getLayoutClass(width);
  const contentMaxWidth = getContentMaxWidth(width);
  const twoColumns = layoutClass === 'expanded';

  const month = todayMonthKey();
  const rows = useMemo(() => budgetRows(db, month), [db, month]);
  const [pickCategoryId, setPickCategoryId] = useState('');
  const [cap, setCap] = useState('');
  const [error, setError] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  React.useEffect(() => subscribeAppLocked(() => setEditorOpen(false)), []);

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
    setEditorOpen(false);
  };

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
            <Header title={t('budgets.title')} right={<AddButton label={t('budgets.addTitle')} onPress={() => setEditorOpen(true)} />} />

            {!hide && anyOver ? (
              <Card>
                <Text style={[{ color: theme.expense, fontSize: 13, fontWeight: '800' }, textStyle]}>
                  {t('budgets.overBanner')}
                </Text>
              </Card>
            ) : !hide && anyWarn ? (
              <Card>
                <Text style={[{ color: theme.transfer, fontSize: 13, fontWeight: '800' }, textStyle]}>
                  {t('budgets.warnBanner')}
                </Text>
              </Card>
            ) : null}

            <SectionTitle>{t('budgets.thisMonth')}</SectionTitle>
            {rows.length === 0 ? (
              <Card>
                <Text style={[{ color: theme.muted, fontSize: 12.5 }, textStyle]}>
                  {t('budgets.empty')}
                </Text>
              </Card>
            ) : (
              <View style={[rowStyle, { flexWrap: 'wrap', gap: 14 }]}>
                {rows.map(({ budget, spentMinor, remainingMinor, ratio, level }) => {
                  const cat = categoryById(db, budget.categoryId);
                  const barColor =
                    level === 'over' ? theme.expense : level === 'warn' ? theme.transfer : theme.income;
                  const over = spentMinor !== null && spentMinor > budget.capMinor;
                  return (
                    <Card
                      key={budget.id}
                      style={{ flexGrow: 1, flexBasis: twoColumns ? '47%' : '100%', minWidth: 0 }}
                    >
                      <View style={[rowStyle, { alignItems: 'center', gap: 8 }]}>
                        <AppIcon name={resolveAppIconName(cat?.emoji ?? '🏷️')} color={theme.primary} size={20} />
                        <Text
                          style={[
                            { color: theme.text, fontWeight: '800', flex: 1, minWidth: 0 },
                            textStyle,
                          ]}
                          numberOfLines={2}
                        >
                          {cat ? shownName(cat.id, cat.name, locale) : budget.categoryId}
                        </Text>
                        <Pressable
                          onPress={async () => {
                            const accepted = await requestConfirm({ title:t('common.delete'), danger:true, icon:'trash2',
                              message:t('budgets.deletePrompt',{name:cat ? shownName(cat.id,cat.name,locale) : t('tx.category')}),
                              confirmLabel:t('common.delete'),cancelLabel:t('common.cancel') });
                            if (accepted) removeBudget(budget.id);
                          }}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel={t('common.delete')}
                style={{ ...jadeHeader, ...roseAction }}
                        >
                <AppIcon name="trash2" color={theme.expense} size={20} />
                        </Pressable>
                      </View>
                      {/*
                        🔷 Phase 4B-8 — «0 ل.س من 150,000 ل.س (0%)» بمكوّنات منفصلة.

                        العطل الميداني: النصّ المدمج كان يُعرض مقلوباً
                        («ل.س 0 من ل.س 150,000 (%0)») لأن قالباً واحداً جمع ثلاثة
                        مبالغ ونسبة مئوية داخل فقرة RTL. الحلّ: كل مبلغ `MoneyText`
                        مستقل (رقمٌ ثم رمز)، ورمز النسبة `<Text>` مستقل، والترتيب من
                        `rowStyle` — فلا شيء يعيد ترتيب نفسه داخل الصفّ.
                      */}
                      {hide ? <Text style={[textStyle, { color: theme.muted }]}>{HIDDEN_AMOUNT}</Text> : (
                      <View style={[rowStyle, { alignItems: 'baseline', gap: 5, marginTop: 4, flexWrap: 'wrap' }]}>
                        {spentMinor === null ? (
                          <Text style={[textStyle, { color: theme.muted, fontSize: 12 }]}>{t('rates.totalUnavailable')}</Text>
                        ) : <MoneyText
                          amount={spentMinor}
                          currency="SYP"
                          color={theme.muted}
                          textStyle={{ fontSize: 12 }}
                        />}
                        <Text style={[{ color: theme.muted, fontSize: 12 }, textStyle]}>
                          {t('budgets.ofCap')}
                        </Text>
                        <MoneyText
                          amount={budget.capMinor}
                          currency="SYP"
                          color={theme.muted}
                          textStyle={{ fontSize: 12 }}
                        />
                        {level === 'partial' && (
                          <Text style={[textStyle, { color: theme.muted, fontSize: 12 }]}>{t('rates.partialTotal')}</Text>
                        )}
                        {ratio !== null && <Text
                          style={{
                            color: theme.muted,
                            fontSize: 12,
                            writingDirection: 'ltr',
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          {`(${Math.round(Math.min(ratio, 1) * 100)}%)`}
                        </Text>}
                      </View>)}
                      {/* المتبقي في الشهر — بلون المصروف عند تجاوز السقف */}
                      {!hide && remainingMinor !== null && <View style={[rowStyle, { alignItems: 'baseline', gap: 5, marginTop: 2 }]}>
                        <Text
                          style={[
                            { color: over ? theme.expense : theme.text, fontSize: 12, fontWeight: '800' },
                            textStyle,
                          ]}
                        >
                          {`${t('debts.form.remaining')}:`}
                        </Text>
                        <MoneyText
                          amount={remainingMinor}
                          currency="SYP"
                          color={over ? theme.expense : theme.text}
                          textStyle={{ fontSize: 12, fontWeight: '800' }}
                        />
                      </View>}
                      {/* الشريط من ui.tsx: يمتلئ من جهة اللغة (يمين بالعربية) */}
                      {!hide && ratio !== null && <View style={{ marginTop: 8 }}>
                        <ProgressBar value={Math.min(ratio, 1)} color={barColor} />
                      </View>}
                    </Card>
                  );
                })}
              </View>
            )}

            {editorOpen && <KeyboardAwareModal visible presentation="sheet"
              title={t('budgets.addTitle')} onClose={() => setEditorOpen(false)}>
              <Text style={[{ color: theme.muted, fontSize: 12, marginBottom: 8 }, textStyle]}>
                {t('budgets.pickCategory')}
              </Text>
              <View style={[rowStyle, { flexWrap: 'wrap', gap: 6 }]}>
                {expenseCats.map((c) => {
                  const active = pickCategoryId === c.id;
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => setPickCategoryId(c.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      style={{
                    ...jadePill(theme.name, active),
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        minHeight: 48,
                        justifyContent: 'center',
                      }}
                    >
                      <Text
                        style={[
                          { color: active ? theme.onAddSurface : theme.text, fontSize: 12.5 },
                          textStyle,
                        ]}
                      >
                        {shownName(c.id, c.name, locale)}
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
                <Text style={[{ color: theme.expense, fontSize: 12.5 }, textStyle]}>{error}</Text>
              ) : null}
              <KeyboardActions>
                <Btn label={t('budgets.save')} onPress={save} />
              </KeyboardActions>
            </KeyboardAwareModal>}
          </View>
        </Screen>
        <TabBar />
      </View>
    </ResponsiveNavigation>
  );
}
