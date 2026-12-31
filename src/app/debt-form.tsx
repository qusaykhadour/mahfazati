import { ProtectedNotice } from '../components/ui';
import { hasDebtPayments } from '../lib/payment-integrity';
import { KeyboardActions } from '../components/KeyboardScrollView';
import { CurrencySheet } from '../components/ChoiceSheet';
import { MaskedEditAmount } from '../components/MaskedEditAmount';
import React, { useState } from 'react';
import { View } from 'react-native';
import { Text } from '../components/AppText';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BackBar, Btn, Card, Field, ProgressBar, Screen, Segmented, useAppLayout, useTheme } from '../components/ui';
import { amountToInput, CURRENCIES, moneyText, parseAmount, percent } from '../lib/money';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { isValidDueDate } from '../lib/storage';
import { UnifiedDateTimePicker } from '../components/UnifiedDateTimePicker';
import type { Currency, DebtDirection } from '../lib/types';

export default function DebtFormScreen() {
  const { db, addDebt, updateDebt, removeDebt } = useStore();
  const { t } = useI18n();
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; direction?: string }>();
  const existing = db.debts.find((d) => d.id === params.id);
  const masked = !!existing && db.settings.hideAmounts === true;
  const protectedDebt = existing && hasDebtPayments(db, existing.id);

  const [direction, setDirection] = useState<DebtDirection>(
    existing?.direction ?? (params.direction === 'owing' ? 'owing' : 'owed')
  );
  const [person, setPerson] = useState(existing?.person ?? '');
  const [amount, setAmount] = useState(existing ? amountToInput(existing.amount, existing.currency) : '');
  const [paid, setPaid] = useState(existing ? amountToInput(existing.paid, existing.currency) : '');
  const [currency, setCurrency] = useState<Currency>(existing?.currency ?? 'SYP');
  const [note, setNote] = useState(existing?.note ?? '');
  const [dueDate, setDueDate] = useState(existing?.dueDate ?? '');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const totalMinor = masked ? existing.amount : parseAmount(amount, currency);
  const paidMinor = masked ? existing.paid : parseAmount(paid, currency);
  const savedDirection = masked ? existing.direction : direction;
  const savedCurrency = masked ? existing.currency : currency;

  const save = () => {
    setError('');
    if (!person.trim()) {
      setError(t('debts.form.errPerson'));
      return;
    }
    if (totalMinor <= 0) {
      setError(t('debts.form.errAmount'));
      return;
    }
    if (protectedDebt && (paidMinor !== existing.paid || savedDirection !== existing.direction || savedCurrency !== existing.currency)) {
      setError(t('debts.paymentProtected'));
      return;
    }
    if (paidMinor > totalMinor) {
      setError(t('debts.form.errOver'));
      return;
    }
    const dueDateValue = dueDate.trim();
    if (dueDateValue && !isValidDueDate(dueDateValue)) {
      setError(t('debts.form.errDueDate'));
      return;
    }
    const payload = {
      direction: savedDirection,
      person: person.trim(),
      amount: totalMinor,
      paid: paidMinor,
      currency: savedCurrency,
      note: note.trim() || undefined,
      dueDate: dueDateValue || undefined,
    };
    if (existing) updateDebt(existing.id, payload);
    else addDebt({ ...payload, date: new Date().toISOString() });
    router.back();
  };

  return (
    <Screen form>
      <BackBar title={existing ? t('debts.form.editTitle') : t('debts.form.newTitle')} onBack={() => router.back()} />

      <Card form style={{ gap: 12 }}>
        {protectedDebt || masked ? <Text style={[textStyle, { color: theme.text }]}>
          {t(savedDirection === 'owed' ? 'debts.kindOwed' : 'debts.kindOwing')} · {savedCurrency}
        </Text> : <Segmented
          value={direction}
          onChange={setDirection}
          options={[
            { value: 'owed', label: t('debts.kindOwed') },
            { value: 'owing', label: t('debts.kindOwing'), warm: true },
          ]}
        />}
        {!protectedDebt && <Field label={t("debts.form.person")} value={person} onChangeText={setPerson} placeholder={t("debts.form.personPh")} />}
        {!protectedDebt && !masked && <CurrencySheet value={currency} onChange={setCurrency} />}
        {masked ? <>
          <MaskedEditAmount label={t('debts.form.amount', { sym: CURRENCIES[savedCurrency].symbol })} />
          <MaskedEditAmount label={t('debts.form.paid', { sym: CURRENCIES[savedCurrency].symbol })} />
        </> : <>
        <Field
          label={t('debts.form.amount', { sym: CURRENCIES[currency].symbol })}
          value={amount}
          onChangeText={setAmount}
          placeholder="0"
          keyboardType="decimal-pad"
          inputStyle={{ fontSize: 20, fontWeight: '800' }}
        />
        <Field
          label={t('debts.form.paid', { sym: CURRENCIES[currency].symbol })}
          editable={!protectedDebt}
          value={paid}
          onChangeText={setPaid}
          placeholder="0"
          keyboardType="decimal-pad"
        />
        </>}
        {protectedDebt && <ProtectedNotice label={t('debts.paymentProtected')} />}
        {/*
          🗓️ v3.9.1: موعد الاستحقاق من تقويم تفاعلي (يوم/شهر/سنة + شرائح سنوات
          سريعة 2026/2027/2028) بدل كتابة نصية. اختياري، وله زر «مسح».
        */}
        <UnifiedDateTimePicker
          mode="date"
          value={dueDate || null}
          onChange={setDueDate}
          onClear={() => setDueDate('')}
          label={t('debts.form.dueDate')}
          hint={t('datePicker.dueHint')}
        />
        <Field label={t("debts.form.note")} value={note} onChangeText={setNote} placeholder={t("debts.form.notePh")} />
      </Card>

      {masked ? (
        <Card style={{ gap: 8 }}>
          <MaskedEditAmount label={t('debts.form.remaining')} />
          <MaskedEditAmount label={t('common.progressPercent')} />
        </Card>
      ) : totalMinor > 0 ? (
        <Card style={{ gap: 8 }}>
          <View style={{ ...rowStyle, alignItems: 'baseline', gap: 8 }}>
            <Text style={[{ color: theme.muted, fontSize: 12 }, textStyle]}>{t('debts.form.remaining')}</Text>
            {/* المبلغ في المساحة المتبقية: لا يخرج عن البطاقة على الهاتف ولا على التابلت */}
            <Text
              style={[{ flex: 1, color: theme.text, fontWeight: '800', fontSize: 15 }, textStyle]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {moneyText(Math.max(0, totalMinor - paidMinor), currency)}
            </Text>
          </View>
          <ProgressBar
            value={totalMinor > 0 ? Math.min(1, paidMinor / totalMinor) : 0}
            color={direction === 'owed' ? theme.income : theme.expense}
          />
          <Text style={{ color: theme.muted, fontSize: 11.5, ...textStyle }}>
            {t('debts.form.paidPct', { pct: percent(paidMinor, totalMinor) })}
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

      <KeyboardActions>
        <Btn variant={direction === 'owing' ? 'warm' : 'emerald'} label={existing ? t('debts.form.save') : t('debts.form.add')} onPress={save} />
      </KeyboardActions>

      {existing && !protectedDebt ? (
        confirmDelete ? (
          <View style={{ ...rowStyle, gap: 8 }}>
            <Btn
              label={t("accounts.form.confirmDelete")}
              variant="danger"
              style={{ flex: 1 }}
              onPress={() => {
                removeDebt(existing.id);
                router.back();
              }}
            />
            <Btn label={t("accounts.form.cancel")} variant="soft" style={{ flex: 1 }} onPress={() => setConfirmDelete(false)} />
          </View>
        ) : (
          <Btn label={t("debts.form.delete")} variant="ghost" onPress={() => setConfirmDelete(true)} />
        )
      ) : null}
    </Screen>
  );
}
