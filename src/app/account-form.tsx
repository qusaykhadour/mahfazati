import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  BackBar,
  Btn,
  Card,
  Field,
  Screen,
  Segmented,
  useAppLayout,
  useTheme,
} from '../components/ui';
import { amountToInput, CURRENCIES, CURRENCY_ORDER, formatMoney, parseAmount } from '../lib/money';
import { accountBalance } from '../lib/selectors';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { isUntouchedDefault, localizeDefaultName } from '../lib/default-names';
import type { AccountKind, Currency } from '../lib/types';

/**
 * اسم معروض لحساب افتراضي: يُترجم فقط إن لم يعدّله المستخدم.
 * المنطق كله في `src/lib/default-names.ts` — استدعاء بلا نسخ.
 */
function shownName(id: string, storedName: string, locale: string): string {
  return isUntouchedDefault(id, storedName)
    ? localizeDefaultName(id, storedName, locale)
    : storedName;
}

export default function AccountFormScreen() {
  const { db, addAccount, updateAccount, removeAccount, setAccountArchived } = useStore();
  const { t, currencyLabel, locale } = useI18n();
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = db.accounts.find((a) => a.id === id);

  // الحساب الافتراضي غير المعدَّل يظهر بلغة الواجهة (الاسم المخزَّن يبقى كما هو)
  const [name, setName] = useState(
    existing ? shownName(existing.id, existing.name, locale) : ''
  );
  const [kind, setKind] = useState<AccountKind>(existing?.kind ?? 'cash');
  const [currency, setCurrency] = useState<Currency>(existing?.currency ?? 'SYP');
  const [opening, setOpening] = useState(
    existing ? amountToInput(existing.opening, existing.currency) : ''
  );
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const usedByTxs = existing
    ? db.txs.some((tx) => tx.accountId === existing.id || tx.toAccountId === existing.id)
    : false;

  const save = () => {
    setError('');
    if (!name.trim()) {
      setError(t('accounts.form.errName'));
      return;
    }
    const openingMinor = parseAmount(opening, currency);
    if (existing) {
      updateAccount(existing.id, {
        name: name.trim(),
        kind,
        currency: usedByTxs ? existing.currency : currency,
        opening: openingMinor,
      });
    } else {
      addAccount({ name: name.trim(), kind, currency, opening: openingMinor });
    }
    router.back();
  };

  return (
    // v3.8.1: keyboardAvoiding — زر الحفظ يبقى مرئياً فوق الكيبورد/شريط الإيماءات
    <Screen keyboardAvoiding>
      <BackBar title={existing ? t('accounts.form.editTitle') : t('accounts.form.newTitle')} onBack={() => router.back()} />

      <Card style={{ gap: 12 }}>
        <Field label={t("accounts.form.name")} value={name} onChangeText={setName} placeholder={t("accounts.form.namePh")} />

        <Text style={{ color: theme.muted, fontSize: 12.5, ...textStyle }}>{t('accounts.form.kind')}</Text>
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: 'cash', label: t('accounts.kind.cash'), emoji: '💵' },
            { value: 'bank', label: t('accounts.kind.bank'), emoji: '🏦' },
            { value: 'wallet', label: t('accounts.kind.wallet'), emoji: '📱' },
          ]}
        />

        <Text style={{ color: theme.muted, fontSize: 12.5, ...textStyle }}>{t('accounts.form.currency')}</Text>
        {usedByTxs ? (
          <Text style={{ color: theme.muted, fontSize: 11.5, ...textStyle }}>
            {t('accounts.form.currencyLocked', { cur: currencyLabel(currency) })}
          </Text>
        ) : (
          <Segmented
            value={currency}
            onChange={setCurrency}
            options={CURRENCY_ORDER.map((code) => ({
              value: code,
              label: currencyLabel(code),
            }))}
          />
        )}

        <Field
          label={t('accounts.form.opening', { sym: CURRENCIES[currency].symbol })}
          value={opening}
          onChangeText={setOpening}
          placeholder="0"
          keyboardType="decimal-pad"
        />
        <Text style={{ color: theme.muted, fontSize: 11.5, ...textStyle }}>
          {t('accounts.form.openingNote')}
        </Text>
      </Card>

      {existing ? (
        <Card style={{ gap: 4 }}>
          <Text style={{ color: theme.muted, fontSize: 12, ...textStyle }}>{t('accounts.form.current')}</Text>
          <Text style={{ color: theme.text, fontSize: 20, fontWeight: '900', ...textStyle }}>
            {formatMoney(accountBalance(db, existing.id), existing.currency)}
          </Text>
        </Card>
      ) : null}

      {error ? (
        <Card style={{ backgroundColor: theme.expenseSoft, borderColor: theme.expense }}>
          <Text style={{ color: theme.expense, fontSize: 13, ...textStyle, fontWeight: '700' }}>
            {error}
          </Text>
        </Card>
      ) : null}

      <Btn label={existing ? t('debts.form.save') : t('accounts.form.add')} onPress={save} />

      {existing ? (
        confirmDelete ? (
          <View style={{ ...rowStyle, gap: 8 }}>
            <Btn
              label={t("accounts.form.confirmDelete")}
              variant="danger"
              style={{ flex: 1 }}
              onPress={() => {
                removeAccount(existing.id);
                router.back();
              }}
            />
            <Btn label={t("accounts.form.cancel")} variant="soft" style={{ flex: 1 }} onPress={() => setConfirmDelete(false)} />
          </View>
        ) : (
          <>
            <Btn
              label={usedByTxs ? t('accounts.form.deleteWithTxs') : t('accounts.form.delete')}
              variant="ghost"
              onPress={() => setConfirmDelete(true)}
            />
            {usedByTxs ? (
              <Btn
                label={existing.archived ? t('accounts.unarchive') : t('accounts.archive')}
                variant="ghost"
                onPress={() => {
                  setAccountArchived(existing.id, !existing.archived);
                  router.back();
                }}
              />
            ) : null}
          </>
        )
      ) : null}
    </Screen>
  );
}
