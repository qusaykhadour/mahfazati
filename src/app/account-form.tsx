import { ProtectedNotice } from '../components/ui';
import { hasAccountPayments } from '../lib/payment-integrity';
import { KeyboardActions } from '../components/KeyboardScrollView';
import { CurrencySheet } from '../components/ChoiceSheet';
import { MaskedEditAmount, useEditAmountReveal } from '../components/MaskedEditAmount';
import { HIDDEN_AMOUNT } from '../lib/privacy';
import React, { useState } from 'react';
import { View } from 'react-native';
import { Text } from '../components/AppText';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  BackBar,
  Btn,
  Card,
  Field,
  MoneyText,
  RoyalPanel,
  Screen,
  Segmented,
  useAppLayout,
  useRoyalInk,
  useTheme,
} from '../components/ui';
import { amountToInput, CURRENCIES, parseAmount } from '../lib/money';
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
  /** ألوان النص فوق السطح الملكي (مصدر واحد: `useRoyalInk`) */
  const ink = useRoyalInk();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = db.accounts.find((a) => a.id === id);
  const { locked, reveal } = useEditAmountReveal(!!existing && db.settings.hideAmounts === true, existing?.id);

  // الحساب الافتراضي غير المعدَّل يظهر بلغة الواجهة (الاسم المخزَّن يبقى كما هو)
  const [name, setName] = useState(
    existing ? shownName(existing.id, existing.name, locale) : ''
  );
  const [kind, setKind] = useState<AccountKind>(existing?.kind ?? 'cash');
  const [currency, setCurrency] = useState<Currency>(existing?.currency ?? 'SYP');
  const [openingDraft, setOpening] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const protectedAccount = existing && hasAccountPayments(db, existing.id);
  const usedByTxs = existing
    ? db.txs.some((tx) => tx.accountId === existing.id || tx.toAccountId === existing.id)
    : false;

  const save = () => {
    setError('');
    if (!name.trim()) {
      setError(t('accounts.form.errName'));
      return;
    }
    const openingMinor = existing && (locked || openingDraft === null)
      ? existing.opening : parseAmount(openingDraft ?? '', currency);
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
    <Screen form keyboardAvoiding>
      <BackBar title={existing ? t('accounts.form.editTitle') : t('accounts.form.newTitle')} onBack={() => router.back()} />

      <Card form style={{ gap: 12 }}>
        <Field label={t("accounts.form.name")} value={name} onChangeText={setName} placeholder={t("accounts.form.namePh")} />

        <Text style={{ color: theme.muted, fontSize: 12.5, ...textStyle }}>{t('accounts.form.kind')}</Text>
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: 'cash', label: t('accounts.kind.cash'), icon: 'banknote' },
            { value: 'bank', label: t('accounts.kind.bank'), icon: 'landmark' },
            { value: 'wallet', label: t('accounts.kind.wallet'), emoji: '📱' },
          ]}
        />

        {usedByTxs ? (
          <Text style={{ color: theme.muted, fontSize: 13, ...textStyle }}>
            {t('accounts.form.currencyLocked', { cur: currencyLabel(currency) })}
          </Text>
        ) : <CurrencySheet value={currency} onChange={setCurrency} />}

        {locked ? <>
          <MaskedEditAmount label={t('accounts.form.opening', { sym: CURRENCIES[currency].symbol })} />
          <Btn label={t('common.revealAmountForEdit')} variant="soft" onPress={reveal} />
        </> : (
          <Field
            label={t('accounts.form.opening', { sym: CURRENCIES[currency].symbol })}
            value={openingDraft ?? (existing ? amountToInput(existing.opening, existing.currency) : '')}
            onChangeText={setOpening}
            placeholder="0"
            keyboardType="decimal-pad"
          />
        )}
        <Text style={{ color: theme.muted, fontSize: 11.5, ...textStyle }}>
          {t('accounts.form.openingNote')}
        </Text>
      </Card>

      {existing ? (
        /*
         * 🔷 Phase 4B-5: بطاقة «الرصيد الحالي» بالهوية الملكية (`RoyalPanel`:
         * سطح عاجي في الفاتح/زمردي في الداكن + إطار ذهبي)، والرقم أولاً ثم رمز
         * العملة عبر `MoneyText` — «45 ل.س» لا «ل.س 45».
         */
        <RoyalPanel style={{ gap: 4 }}>
          <Text style={{ color: ink.note, fontSize: 12, ...textStyle }}>
            {t('accounts.form.current')}
          </Text>
          {db.settings.hideAmounts ? <Text style={[textStyle, { color: ink.figure, fontSize: 22 }]}>{HIDDEN_AMOUNT}</Text> : <MoneyText
            amount={accountBalance(db, existing.id)}
            currency={existing.currency}
            color={ink.figure}
            textStyle={{ fontSize: 22, fontWeight: '900' }}
          />}
        </RoyalPanel>
      ) : null}

      {error ? (
        <Card style={{ backgroundColor: theme.expenseSoft, borderColor: theme.expense }}>
          <Text style={{ color: theme.expense, fontSize: 13, ...textStyle, fontWeight: '700' }}>
            {error}
          </Text>
        </Card>
      ) : null}

      <KeyboardActions>
        <Btn label={existing ? t('debts.form.save') : t('accounts.form.add')} onPress={save} />
      </KeyboardActions>

      {existing ? (
        confirmDelete && !protectedAccount ? (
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
            {protectedAccount ? <ProtectedNotice label={t('accounts.paymentProtected')} /> : <Btn
              label={usedByTxs ? t('accounts.form.deleteWithTxs') : t('accounts.form.delete')}
              variant="ghost"
              onPress={() => setConfirmDelete(true)}
            />}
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
