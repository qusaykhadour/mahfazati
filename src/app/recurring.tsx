import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useDir } from '../components/rtl';
import { useRouter } from 'expo-router';
import { Card, Header, SectionTitle, Btn, Field, Screen, useTheme } from '../components/ui';
import { TabBar } from '../components/TabBar';
import { ResponsiveNavigation } from '../components/ResponsiveNavigation';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { categoryById } from '../lib/selectors';
import { CURRENCIES, formatMoney, parseAmount } from '../lib/money';
import type { Currency, RecurringRule } from '../lib/types';

export default function RecurringScreen() {
  const { db, addRecurring, removeRecurring, runRecurring } = useStore();
  const { t } = useI18n();
  const theme = useTheme();
  const { align: alignText, row: dirRow } = useDir();
  const router = useRouter();

  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<Currency>('SYP');
  const [accountId, setAccountId] = useState(db.accounts.find((a) => !a.archived)?.id ?? '');
  const [categoryId, setCategoryId] = useState<string | undefined>(undefined);
  const [dayOfMonth, setDayOfMonth] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const rules = db.recurring;
  const activeAccounts = db.accounts.filter((a) => !a.archived);

  /** اقتراح بضغطة واحدة من السجل: أعلى مصروف/دخل متكرر بالاسم المماثل خلال ٣ أشهر */
  const suggestions = useMemo(() => {
    const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
    const stats = new Map<string, { kind: 'expense' | 'income'; amount: number; currency: Currency; accountId: string; categoryId?: string; note?: string; count: number; label: string }>();
    for (const tx of db.txs) {
      if (new Date(tx.date).getTime() < cutoff) continue;
      const label = (tx.note ?? '').trim() || categoryById(db, tx.categoryId)?.name || '';
      if (!label) continue;
      if (!db.accounts.some((account) => account.id === tx.accountId && !account.archived)) continue;
      const k = `${tx.kind}|${label}|${tx.amount}|${tx.currency}`;
      const prev = stats.get(k);
      stats.set(k, { kind: tx.kind as 'expense' | 'income', amount: tx.amount, currency: tx.currency, accountId: tx.accountId, categoryId: tx.categoryId, note: tx.note, count: (prev?.count ?? 0) + 1, label });
    }
    return [...stats.values()].filter((s) => s.count >= 2).sort((a, b) => b.count - a.count).slice(0, 4);
  }, [db.accounts, db.categories, db.txs]);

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
    setName(''); setAmount(''); setDayOfMonth(''); setNote('');
  };

  const pickAccount = (id: string) => setAccountId(id);
  const acc = db.accounts.find((a) => a.id === accountId);

  return (
    <ResponsiveNavigation>
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <Screen>
        <Header title={t('recurring.title')} subtitle={t('recurring.subtitle')} />

        {suggestions.length > 0 ? (
          <>
            <SectionTitle>{t('recurring.suggestions')}</SectionTitle>
            {suggestions.map((s, i) => (
              <Card key={i}>
                <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}>
                  <Text style={{ fontSize: 15 }}>{s.kind === 'income' ? '➕' : '➖'}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13, textAlign: alignText }}>{s.label}</Text>
                    <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
                      {t('recurring.suggestionMeta', { n: s.count, amt: formatMoney(s.amount, s.currency, { hidden: db.settings.hideAmounts === true }) })}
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
                    style={{
                      backgroundColor: theme.primary,
                      borderRadius: 12,
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderWidth: 1,
                      borderColor: theme.primary,
                    }}
                  >
                    <Text style={{ color: theme.onPrimary, fontWeight: '800', fontSize: 12 }}>{t('recurring.oneTap')}</Text>
                  </Pressable>
                </View>
              </Card>
            ))}
          </>
        ) : null}

        <SectionTitle>{t('recurring.list')}</SectionTitle>
        {rules.length === 0 ? (
          <Card>
            <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: alignText }}>{t('recurring.empty')}</Text>
          </Card>
        ) : (
          rules.map((r) => (
            <Card key={r.id}>
              <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}>
                <Text style={{ fontSize: 15 }}>{r.kind === 'income' ? '➕' : '➖'}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13.5, textAlign: alignText }}>{r.name}</Text>
                  <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
                    {t('recurring.ruleMeta', {
                      amt: formatMoney(r.amount, r.currency, { hidden: db.settings.hideAmounts === true }),
                      day: r.dayOfMonth ? String(r.dayOfMonth) : t('recurring.noSchedule'),
                      last: r.lastRun ? r.lastRun.slice(0, 10) : t('recurring.never'),
                    })}
                  </Text>
                </View>
                <Pressable onPress={() => runRecurring(r.id)} style={{ backgroundColor: theme.incomeSoft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: theme.income }}>
                  <Text style={{ color: theme.income, fontWeight: '800', fontSize: 12 }}>{t('recurring.runNow')}</Text>
                </Pressable>
                <Pressable onPress={() => removeRecurring(r.id)} hitSlop={8}>
                  <Text style={{ color: theme.muted, fontSize: 16 }}>✕</Text>
                </Pressable>
              </View>
            </Card>
          ))
        )}

        <SectionTitle>{t('recurring.addTitle')}</SectionTitle>
        <Card>
          <View style={{ flexDirection: dirRow, gap: 6, marginBottom: 10 }}>
            {(['expense', 'income'] as const).map((k) => (
              <Pressable
                key={k}
                onPress={() => setKind(k)}
                style={{
                  flex: 1, borderRadius: 14, paddingVertical: 8, alignItems: 'center',
                  backgroundColor: kind === k ? theme.primary : theme.cardAlt,
                  borderWidth: 1, borderColor: kind === k ? theme.primary : theme.border,
                }}
              >
                <Text style={{ color: kind === k ? theme.onPrimary : theme.text, fontWeight: '800', fontSize: 12.5 }}>
                  {k === 'expense' ? t('tx.kindExpense') : t('tx.kindIncome')}
                </Text>
              </Pressable>
            ))}
          </View>
          <Field label={t('recurring.name')} value={name} onChangeText={setName} placeholder={t('recurring.namePh')} />
          <Field label={t('tx.amount', { sym: CURRENCIES[currency].symbol })} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="25000" />
          <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 6, textAlign: alignText }}>{t('accounts.form.currency')}</Text>
          <View style={{ flexDirection: dirRow, flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
            {(Object.keys(CURRENCIES) as Currency[]).map((c) => (
              <Pressable key={c} onPress={() => setCurrency(c)} style={{ backgroundColor: currency === c ? theme.primary : theme.cardAlt, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: currency === c ? theme.primary : theme.border }}>
                <Text style={{ color: currency === c ? theme.onPrimary : theme.text, fontSize: 12.5 }}>{c}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 6, textAlign: alignText }}>{t('tx.account')}</Text>
          <View style={{ flexDirection: dirRow, flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
            {activeAccounts.map((a) => (
              <Pressable key={a.id} onPress={() => pickAccount(a.id)} style={{ backgroundColor: accountId === a.id ? theme.primary : theme.cardAlt, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: accountId === a.id ? theme.primary : theme.border }}>
                <Text style={{ color: accountId === a.id ? theme.onPrimary : theme.text, fontSize: 12.5 }}>{a.name}</Text>
              </Pressable>
            ))}
          </View>
          <Field label={t('recurring.dayOptional')} value={dayOfMonth} onChangeText={setDayOfMonth} keyboardType="number-pad" placeholder="1-31" />
          <Text style={{ color: theme.muted, fontSize: 11.5, marginBottom: 8, textAlign: alignText }}>{t('recurring.dayNote')}</Text>
          {error ? (
            <Text style={{ color: theme.expense, fontSize: 12.5, textAlign: alignText }}>
              {error}
            </Text>
          ) : null}
          <Btn label={t('recurring.save')} onPress={save} />
        </Card>
      </Screen>
      <TabBar />
      </View>
    </ResponsiveNavigation>
  );
}
