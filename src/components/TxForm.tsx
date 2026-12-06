import React, { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useDir } from './rtl';
import { useRouter } from 'expo-router';
import { BackBar, Btn, Card, Chip, Empty, Field, Screen, Segmented, useTheme } from './ui';
import { amountToInput, CURRENCIES, convertMinor, formatMoney, parseAmount } from '../lib/money';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import type { Tx, TxKind } from '../lib/types';

export function TxForm({ initial, defaultKind = 'expense' }: { initial?: Tx; defaultKind?: TxKind }) {
  const { db, addTx, updateTx, removeTx } = useStore();
  const { t, categoryName, currencyLabel, locale } = useI18n();
  const theme = useTheme();
  const { align: alignText, row } = useDir();
  const router = useRouter();
  const activeAccounts = db.accounts.filter((item) => !item.archived);
  const KIND_OPTIONS: { value: TxKind; label: string; emoji: string }[] = [
    { value: 'expense', label: t('tx.kindExpense'), emoji: '➖' },
    { value: 'income', label: t('tx.kindIncome'), emoji: '➕' },
    { value: 'transfer', label: t('tx.kindTransfer'), emoji: '🔁' },
  ];

  const [kind, setKind] = useState<TxKind>(initial?.kind ?? defaultKind);
  const [amount, setAmount] = useState(initial ? amountToInput(initial.amount, initial.currency) : '');
  const [accountId, setAccountId] = useState(
    initial?.accountId ?? activeAccounts[0]?.id ?? ''
  );
  const [toAccountId, setToAccountId] = useState(initial?.toAccountId ?? '');
  const [toAmount, setToAmount] = useState(() => {
    if (initial?.toAmount == null) return '';
    const target = db.accounts.find((a) => a.id === initial.toAccountId);
    return amountToInput(initial.toAmount, target?.currency ?? initial.currency);
  });
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const account = db.accounts.find((a) => a.id === accountId);
  const currency = account?.currency ?? 'SYP';
  const targetAccount = db.accounts.find((a) => a.id === toAccountId);
  const targetCurrency = targetAccount?.currency ?? currency;

  const categoryKind = kind === 'income' ? 'income' : 'expense';
  const categories = db.categories.filter((c) => c.kind === categoryKind);
  const activeCategoryId = categories.some((c) => c.id === categoryId)
    ? categoryId
    : (categories[0]?.id ?? '');

  const amountMinor = parseAmount(amount, currency);

  const autoReceived = useMemo(() => {
    if (currency === targetCurrency) return amountMinor;
    return convertMinor(amountMinor, currency, targetCurrency, db.settings);
  }, [amountMinor, currency, targetCurrency, db.settings]);

  const receivedMinor = toAmount ? parseAmount(toAmount, targetCurrency) : autoReceived;

  const onSave = () => {
    setError('');
    if (!account) {
      setError(t('tx.errNoAccount'));
      return;
    }
    if (amountMinor <= 0) {
      setError(t('tx.errAmount'));
      return;
    }

    const base = {
      kind,
      amount: amountMinor,
      currency,
      accountId: account.id,
      note: note.trim() || undefined,
      date: initial?.date ?? new Date().toISOString(),
    };

    if (kind === 'transfer') {
      if (!targetAccount || targetAccount.id === account.id) {
        setError(t('tx.errSameAccount'));
        return;
      }
      if (receivedMinor <= 0) {
        setError(t('tx.errInvalidReceived'));
        return;
      }
      const payload = {
        ...base,
        toAccountId: targetAccount.id,
        toAmount: receivedMinor,
        categoryId: undefined,
      };
      if (initial) updateTx(initial.id, payload);
      else addTx(payload);
    } else {
      const payload = {
        ...base,
        toAccountId: undefined,
        toAmount: undefined,
        categoryId: activeCategoryId || undefined,
      };
      if (initial) updateTx(initial.id, payload);
      else addTx(payload);
    }

    router.back();
  };

  if (activeAccounts.length === 0) {
    return (
      <Screen>
        <BackBar title={t('tx.newTitle')} onBack={() => router.back()} />
        <Card>
          <Empty emoji="💳" text={t("tx.needAccountFirst")} hint={t("tx.needAccountHint")} />
        </Card>
        <Btn label={t("tx.addAccount")} onPress={() => router.replace('/account-form')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <BackBar title={initial ? t('tx.editTitle') : t('tx.newTitle')} onBack={() => router.back()} />

      <Segmented value={kind} onChange={setKind} options={KIND_OPTIONS} />

      <Card style={{ gap: 12 }}>
        <Field
          label={t('tx.amount', { sym: CURRENCIES[currency].symbol })}
          value={amount}
          onChangeText={setAmount}
          placeholder="0"
          keyboardType="decimal-pad"
          inputStyle={{ fontSize: 26, fontWeight: '800', paddingVertical: 14 }}
        />
        {amountMinor > 0 ? (
          <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText }}>
            {formatMoney(amountMinor, currency)}
          </Text>
        ) : null}

        <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: alignText }}>
          {kind === 'transfer' ? t('tx.fromAccount') : t('tx.account')}
        </Text>
        <View style={{ flexDirection: row, flexWrap: 'wrap', gap: 8 }}>
          {activeAccounts.map((item) => (
            <Chip
              key={item.id}
              label={`${item.name} · ${CURRENCIES[item.currency].symbol}`}
              active={item.id === accountId}
              onPress={() => setAccountId(item.id)}
            />
          ))}
        </View>

        {kind === 'transfer' ? (
          <>
            <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: alignText }}>{t('tx.toAccount')}</Text>
            <View style={{ flexDirection: row, flexWrap: 'wrap', gap: 8 }}>
              {activeAccounts
                .filter((item) => item.id !== accountId)
                .map((item) => (
                  <Chip
                    key={item.id}
                    label={`${item.name} · ${CURRENCIES[item.currency].symbol}`}
                    active={item.id === toAccountId}
                    onPress={() => {
                      setToAccountId(item.id);
                      setToAmount('');
                    }}
                  />
                ))}
            </View>

            <Field
              label={t('tx.receivedAmount', { sym: CURRENCIES[targetCurrency].symbol })}
              value={toAmount}
              onChangeText={setToAmount}
              placeholder={autoReceived > 0 ? amountToInput(autoReceived, targetCurrency) : '0'}
              keyboardType="decimal-pad"
            />
            <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
              {targetAccount
                ? t('tx.receivedNote', { amt: formatMoney(receivedMinor, targetCurrency) })
                : t('tx.chooseTarget')}
            </Text>
          </>
        ) : (
          <>
            <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: alignText }}>{t('tx.category')}</Text>
            <View style={{ flexDirection: row, flexWrap: 'wrap', gap: 8 }}>
              {categories.map((category) => (
                <Chip
                  key={category.id}
                  label={`${category.emoji} ${categoryName(category)}`}
                  active={category.id === activeCategoryId}
                  color={category.color}
                  onPress={() => setCategoryId(category.id)}
                />
              ))}
            </View>
          </>
        )}

        <Field label={t('tx.note')} value={note} onChangeText={setNote} placeholder={t('tx.notePh')} />
      </Card>

      {initial ? (
        <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
          {t('tx.dated', { date: new Date(initial.date).toLocaleDateString(locale) })}
        </Text>
      ) : null}

      {error ? (
        <Card style={{ backgroundColor: theme.expenseSoft, borderColor: theme.expense }}>
          <Text style={{ color: theme.expense, fontSize: 13, textAlign: alignText, fontWeight: '700' }}>
            {error}
          </Text>
        </Card>
      ) : null}

      <Btn label={initial ? t('tx.saveEdit') : t('tx.save')} onPress={onSave} />

      {initial ? (
        confirmDelete ? (
          <View style={{ flexDirection: row, gap: 8 }}>
            <Btn
              label={t("tx.confirmDelete")}
              variant="danger"
              style={{ flex: 1 }}
              onPress={() => {
                removeTx(initial.id);
                router.back();
              }}
            />
            <Btn label={t("tx.cancel")} variant="soft" style={{ flex: 1 }} onPress={() => setConfirmDelete(false)} />
          </View>
        ) : (
          <Btn label={t("tx.delete")} variant="ghost" onPress={() => setConfirmDelete(true)} />
        )
      ) : null}
    </Screen>
  );
}
