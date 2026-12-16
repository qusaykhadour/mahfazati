import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BackBar, Btn, Card, Field, ProgressBar, Screen, Segmented, useAppLayout, useTheme } from '../components/ui';
import { amountToInput, CURRENCIES, CURRENCY_ORDER, moneyText, percent, parseAmount } from '../lib/money';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import type { Currency } from '../lib/types';

export default function GoalFormScreen() {
  const { db, addGoal, updateGoal, removeGoal } = useStore();
  const { t } = useI18n();
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = db.goals.find((g) => g.id === id);

  const [name, setName] = useState(existing?.name ?? '');
  const [target, setTarget] = useState(existing ? amountToInput(existing.target, existing.currency) : '');
  const [saved, setSaved] = useState(existing ? amountToInput(existing.saved, existing.currency) : '');
  const [currency, setCurrency] = useState<Currency>(existing?.currency ?? 'SYP');
  const [note, setNote] = useState(existing?.note ?? '');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const targetMinor = parseAmount(target, currency);
  const savedMinor = parseAmount(saved, currency);

  const save = () => {
    setError('');
    if (!name.trim()) {
      setError(t('goals.form.errName'));
      return;
    }
    if (targetMinor <= 0) {
      setError(t('goals.form.errAmount'));
      return;
    }
    const payload = {
      name: name.trim(),
      target: targetMinor,
      saved: savedMinor,
      currency,
      note: note.trim() || undefined,
    };
    if (existing) updateGoal(existing.id, payload);
    else addGoal(payload);
    router.back();
  };

  return (
    <Screen form>
      <BackBar title={existing ? t('goals.form.editTitle') : t('goals.form.newTitle')} onBack={() => router.back()} />

      <Card form style={{ gap: 12 }}>
        <Field label={t('goals.form.name')} value={name} onChangeText={setName} placeholder={t('goals.form.namePh')} />
        <Text style={{ color: theme.muted, fontSize: 12.5, ...textStyle }}>{t('accounts.form.currency')}</Text>
        <Segmented
          value={currency}
          onChange={setCurrency}
          options={CURRENCY_ORDER.map((code) => ({
            value: code,
            label: CURRENCIES[code].short,
          }))}
        />
        <Field
          label={t('goals.form.target', { sym: CURRENCIES[currency].symbol })}
          value={target}
          onChangeText={setTarget}
          placeholder="0"
          keyboardType="decimal-pad"
          inputStyle={{ fontSize: 20, fontWeight: '800' }}
        />
        <Field
          label={t('goals.form.saved', { sym: CURRENCIES[currency].symbol })}
          value={saved}
          onChangeText={setSaved}
          placeholder="0"
          keyboardType="decimal-pad"
        />
        <Field label={t('goals.form.note')} value={note} onChangeText={setNote} placeholder={t('goals.form.notePh')} />
      </Card>

      {targetMinor > 0 ? (
        <Card style={{ gap: 8 }}>
          <View style={{ ...rowStyle, alignItems: 'baseline', gap: 8 }}>
            <Text style={[{ color: theme.muted, fontSize: 12 }, textStyle]}>{t('goals.form.progress')}</Text>
            {/* «المدخر / الهدف» في المساحة المتبقية: لا يخرج عن البطاقة */}
            <Text
              style={[{ flex: 1, color: theme.text, fontWeight: '800', fontSize: 15 }, textStyle]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {moneyText(savedMinor, currency)} / {moneyText(targetMinor, currency)}
            </Text>
          </View>
          <ProgressBar value={targetMinor > 0 ? Math.min(1, savedMinor / targetMinor) : 0} />
          <Text style={{ color: theme.muted, fontSize: 11.5, ...textStyle }}>
            {t('goals.form.remainingPct', {
              pct: percent(savedMinor, targetMinor),
              rem: moneyText(Math.max(0, targetMinor - savedMinor), currency),
            })}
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

      <Btn label={existing ? t('goals.form.save') : t('goals.form.add')} onPress={save} />

      {existing ? (
        confirmDelete ? (
          <View style={{ ...rowStyle, gap: 8 }}>
            <Btn
              label={t('goals.form.confirmDelete')}
              variant="danger"
              style={{ flex: 1 }}
              onPress={() => {
                removeGoal(existing.id);
                router.back();
              }}
            />
            <Btn label={t('goals.form.cancel')} variant="soft" style={{ flex: 1 }} onPress={() => setConfirmDelete(false)} />
          </View>
        ) : (
          <Btn label={t('goals.form.delete')} variant="ghost" onPress={() => setConfirmDelete(true)} />
        )
      ) : null}
    </Screen>
  );
}
