import { KeyboardActions } from '../components/KeyboardScrollView';
import { KeyboardAwareModal } from '../components/KeyboardAwareModal';
import { requestConfirm } from '../lib/confirm-queue';
import { subscribeAppLocked } from '../lib/lock-signal';
import { AppIcon } from '../components/AppIcon';
import React, { useMemo, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { Text } from '../components/AppText';
import {
  AddButton,
  Chip,
  Btn,
  Card,
  Field,
  Header,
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
import { categoryById } from '../lib/selectors';
import { CURRENCIES, moneyText, parseAmount } from '../lib/money';
import { getContentMaxWidth, getLayoutClass } from '../theme/design-tokens';
import type { Currency } from '../lib/types';

/** اسم حساب/تصنيف معروض: يُترجم فقط إن كان افتراضياً ولم يعدّله المستخدم */
function shownName(id: string, storedName: string, locale: string): string {
  return isUntouchedDefault(id, storedName)
    ? localizeDefaultName(id, storedName, locale)
    : storedName;
}

/**
 * العمليات المتكرّرة (إيجار/اشتراك/راتب).
 *
 * كل صف وكل نص يأخذ اتجاهه من `useAppLayout()` (لغة التطبيق)، وكل زر مرئي له
 * خلفية أو إطار في الوضعين — لا زر شفاف بلا حدود في الفاتح.
 */
export default function RecurringScreen() {
  const { db, addRecurring, removeRecurring, runRecurring } = useStore();
  const { t, locale } = useI18n();
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const { width } = useWindowDimensions();
  const twoColumns = getLayoutClass(width) === 'expanded';
  const contentMaxWidth = getContentMaxWidth(width);

  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<Currency>('SYP');
  const [accountId, setAccountId] = useState(db.accounts.find((a) => !a.archived)?.id ?? '');
  const [categoryId, setCategoryId] = useState<string | undefined>(undefined);
  const [dayOfMonth, setDayOfMonth] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  React.useEffect(() => subscribeAppLocked(() => setEditorOpen(false)), []);

  const rules = db.recurring;
  const activeAccounts = db.accounts.filter((a) => !a.archived);

  /** اقتراح بضغطة واحدة من السجل: أعلى مصروف/دخل متكرر بالاسم المماثل خلال ٣ أشهر */
  const [cutoff] = useState(() => Date.now() - 90 * 24 * 60 * 60 * 1000);
  const suggestions = useMemo(() => {
    const stats = new Map<string, { kind: 'expense' | 'income'; amount: number; currency: Currency; accountId: string; categoryId?: string; note?: string; count: number; label: string }>();
    for (const tx of db.txs) {
      if (tx.kind === 'transfer' || new Date(tx.date).getTime() < cutoff) continue;
      const label = (tx.note ?? '').trim() || categoryById(db, tx.categoryId)?.name || '';
      if (!label) continue;
      if (!db.accounts.some((account) => account.id === tx.accountId && !account.archived)) continue;
      const k = `${tx.kind}|${label}|${tx.amount}|${tx.currency}`;
      const prev = stats.get(k);
      stats.set(k, { kind: tx.kind as 'expense' | 'income', amount: tx.amount, currency: tx.currency, accountId: tx.accountId, categoryId: tx.categoryId, note: tx.note, count: (prev?.count ?? 0) + 1, label });
    }
    return [...stats.values()].filter((s) => s.count >= 2).sort((a, b) => b.count - a.count).slice(0, 4);
  }, [db.accounts, db.categories, db.txs, cutoff]);

  const save = () => {
    setError('');
    if (!name.trim()) {
      setError(t('recurring.errName'));
      return;
    }
    const amountMinor = parseAmount(amount, currency);
    if (amountMinor <= 0) {
      setError(t('recurring.errAmount'));
      return;
    }
    if (!activeAccounts.some((account) => account.id === accountId)) {
      setError(t('recurring.errAccount'));
      return;
    }
    const day = dayOfMonth.trim() === '' ? null : Math.min(31, Math.max(1, parseInt(dayOfMonth, 10) || 0)) || null;
    addRecurring({
      kind,
      name: name.trim(),
      amount: amountMinor,
      currency,
      accountId,
      categoryId,
      dayOfMonth: day,
      note: note.trim() || undefined,
    });
    setEditorOpen(false); setCategoryId(undefined);
    setName(''); setAmount(''); setDayOfMonth(''); setNote('');
  };

  const pickAccount = (id: string) => setAccountId(id);

  /** زر أيقوني مرئي (خلفية + إطار) — بدل «✕» العاري السابق، وبهدف لمس 40dp */
  const iconButton = {
    width: 48, height: 48,
    borderRadius: 999,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: theme.cardAlt,
    borderWidth: 1,
    borderColor: theme.cardBorder ?? theme.border,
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
            <Header title={t('recurring.title')} right={<AddButton label={t('recurring.addTitle')} onPress={() => setEditorOpen(true)} />} />

            {!db.settings.hideAmounts && suggestions.length > 0 ? (
              <>
                <SectionTitle>{t('recurring.suggestions')}</SectionTitle>
                <View style={[rowStyle, { flexWrap: 'wrap', gap: 14 }]}>
                  {suggestions.map((s, i) => (
                    <Card
                      key={i}
                      style={{ flexGrow: 1, flexBasis: twoColumns ? '47%' : '100%', minWidth: 0 }}
                    >
                      <View style={[rowStyle, { alignItems: 'center', gap: 8 }]}>
                        <AppIcon name={s.kind === 'income' ? 'arrow-down-left' : 'arrow-up-right'} color={theme.primary} size={20} />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text
                            style={[{ color: theme.text, fontWeight: '700', fontSize: 13 }, textStyle]}
                            numberOfLines={2}
                          >
                            {shownName(s.categoryId ?? '', s.label, locale)}
                          </Text>
                          <Text style={[{ color: theme.muted, fontSize: 11.5 }, textStyle]}>
                            {t('recurring.suggestionMeta', {
                              n: s.count,
                              amt: moneyText(s.amount, s.currency, {
                                hidden: db.settings.hideAmounts === true,
                              }),
                            })}
                          </Text>
                        </View>
                        <Pressable
                          onPress={() =>
                            addRecurring({
                              kind: s.kind,
                              name: s.label,
                              amount: s.amount,
                              currency: s.currency,
                              accountId: s.accountId,
                              categoryId: s.categoryId,
                              dayOfMonth: null,
                              note: s.note,
                            })
                          }
                          accessibilityRole="button"
                          style={{
                            minHeight: 48,
                            justifyContent: 'center',
                            backgroundColor: theme.primary,
                            borderRadius: 12,
                            paddingHorizontal: 12,
                            paddingVertical: 6,
                            borderWidth: 1,
                            borderColor: theme.primary,
                          }}
                        >
                          <Text
                            style={[
                              { color: theme.onPrimary, fontWeight: '800', fontSize: 12 },
                              textStyle,
                            ]}
                          >
                            {t('recurring.oneTap')}
                          </Text>
                        </Pressable>
                      </View>
                    </Card>
                  ))}
                </View>
              </>
            ) : null}

            <SectionTitle>{t('recurring.list')}</SectionTitle>
            {rules.length === 0 ? (
              <Card>
                <Text style={[{ color: theme.muted, fontSize: 12.5 }, textStyle]}>
                  {t('recurring.empty')}
                </Text>
              </Card>
            ) : (
              <View style={[rowStyle, { flexWrap: 'wrap', gap: 14 }]}>
                {rules.map((r) => (
                  <Card
                    key={r.id}
                    style={{ flexGrow: 1, flexBasis: twoColumns ? '47%' : '100%', minWidth: 0 }}
                  >
                    <View style={[rowStyle, { alignItems: 'center', gap: 8 }]}>
                      <AppIcon name={r.kind === 'income' ? 'arrow-down-left' : 'arrow-up-right'} color={theme.primary} size={20} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text
                          style={[{ color: theme.text, fontWeight: '800', fontSize: 13.5 }, textStyle]}
                          numberOfLines={2}
                        >
                          {shownName(r.categoryId ?? '', r.name, locale)}
                        </Text>
                        <Text style={[{ color: theme.muted, fontSize: 11.5 }, textStyle]}>
                          {t('recurring.ruleMeta', {
                            amt: moneyText(r.amount, r.currency, {
                              hidden: db.settings.hideAmounts === true,
                            }),
                            day: r.dayOfMonth ? String(r.dayOfMonth) : t('recurring.noSchedule'),
                            last: r.lastRun ? r.lastRun.slice(0, 10) : t('recurring.never'),
                          })}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => runRecurring(r.id)}
                        accessibilityRole="button"
                        style={{
                          minHeight: 48,
                          justifyContent: 'center',
                          backgroundColor: theme.incomeSoft,
                          borderRadius: 12,
                          paddingHorizontal: 12,
                          paddingVertical: 6,
                          borderWidth: 1,
                          borderColor: theme.income,
                        }}
                      >
                        <Text
                          style={[
                            { color: theme.income, fontWeight: '800', fontSize: 12 },
                            textStyle,
                          ]}
                        >
                          {t('recurring.runNow')}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={async () => {
                          const accepted = await requestConfirm({title:t('common.delete'),danger:true,icon:'trash2',
                            message:t('recurring.deletePrompt',{name:r.name}),confirmLabel:t('common.delete'),cancelLabel:t('common.cancel')});
                          if (accepted) removeRecurring(r.id);
                        }}
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel={t('common.delete')}
                        style={iconButton}
                      >
                        <AppIcon name="close" color={theme.primary} size={20} />
                      </Pressable>
                    </View>
                  </Card>
                ))}
              </View>
            )}

            {editorOpen && <KeyboardAwareModal visible presentation="sheet"
              title={t('recurring.addTitle')} onClose={() => setEditorOpen(false)}>
              <View style={[rowStyle, { gap: 6, marginBottom: 10 }]}>
                {(['expense', 'income'] as const).map((k) => (
                  <Pressable
                    key={k}
                    onPress={() => { setKind(k); setCategoryId(undefined); }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: kind === k }}
                    style={{
                      flex: 1,
                      minHeight: 48,
                      justifyContent: 'center',
                      borderRadius: 14,
                      paddingVertical: 8,
                      alignItems: 'center',
                      backgroundColor: kind === k ? theme.primary : theme.cardAlt,
                      borderWidth: 1,
                      borderColor: kind === k ? theme.primary : theme.cardBorder ?? theme.border,
                    }}
                  >
                    <Text
                      style={[
                        {
                          color: kind === k ? theme.onPrimary : theme.text,
                          fontWeight: '800',
                          fontSize: 12.5,
                        },
                        textStyle,
                      ]}
                    >
                      {k === 'expense' ? t('tx.kindExpense') : t('tx.kindIncome')}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Field label={t('recurring.name')} value={name} onChangeText={setName} placeholder={t('recurring.namePh')} />
              <Field label={t('tx.amount', { sym: CURRENCIES[currency].symbol })} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="25000" />
              <Text style={[{ color: theme.muted, fontSize: 12, marginBottom: 6 }, textStyle]}>
                {t('accounts.form.currency')}
              </Text>
              <View style={[rowStyle, { flexWrap: 'wrap', gap: 6, marginBottom: 10 }]}>
                {(Object.keys(CURRENCIES) as Currency[]).map((c) => (
                  <Pressable
                    key={c}
                    onPress={() => setCurrency(c)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: currency === c }}
                    style={{
                      minHeight: 48,
                      justifyContent: 'center',
                      backgroundColor: currency === c ? theme.primary : theme.cardAlt,
                      borderRadius: 14,
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderWidth: 1,
                      borderColor: currency === c ? theme.primary : theme.cardBorder ?? theme.border,
                    }}
                  >
                    <Text style={[{ color: currency === c ? theme.onPrimary : theme.text, fontSize: 12.5 }, textStyle]}>
                      {c}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text style={[{ color: theme.muted, fontSize: 12, marginBottom: 6 }, textStyle]}>
                {t('tx.account')}
              </Text>
              <View style={[rowStyle, { flexWrap: 'wrap', gap: 6, marginBottom: 10 }]}>
                {activeAccounts.map((a) => (
                  <Pressable
                    key={a.id}
                    onPress={() => pickAccount(a.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: accountId === a.id }}
                    style={{
                      minHeight: 48,
                      justifyContent: 'center',
                      backgroundColor: accountId === a.id ? theme.primary : theme.cardAlt,
                      borderRadius: 14,
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderWidth: 1,
                      borderColor:
                        accountId === a.id ? theme.primary : theme.cardBorder ?? theme.border,
                    }}
                  >
                    <Text style={[{ color: accountId === a.id ? theme.onPrimary : theme.text, fontSize: 12.5 }, textStyle]}>
                      {shownName(a.id, a.name, locale)}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text style={[textStyle,{color:theme.muted,fontSize:13}]}>{t('tx.category')}</Text>
              <View style={[rowStyle,{flexWrap:'wrap',gap:6}]}>
                {db.categories.filter(c=>c.kind===kind).map(c=><Chip key={c.id}
                  label={shownName(c.id,c.name,locale)} active={categoryId===c.id}
                  onPress={()=>setCategoryId(categoryId===c.id?undefined:c.id)} />)}
              </View>
              <Field label={t('tx.note')} value={note} onChangeText={setNote} />
              <Field label={t('recurring.dayOptional')} value={dayOfMonth} onChangeText={setDayOfMonth} keyboardType="number-pad" placeholder="1-31" />
              <Text style={[{ color: theme.muted, fontSize: 11.5, marginBottom: 8 }, textStyle]}>
                {t('recurring.dayNote')}
              </Text>
              {error ? (
                <Text style={[{ color: theme.expense, fontSize: 12.5 }, textStyle]}>{error}</Text>
              ) : null}
              <KeyboardActions>
                <Btn label={t('recurring.save')} onPress={save} />
              </KeyboardActions>
            </KeyboardAwareModal>}
          </View>
        </Screen>
        <TabBar />
      </View>
    </ResponsiveNavigation>
  );
}
