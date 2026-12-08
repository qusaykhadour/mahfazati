import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Image, Text, View } from 'react-native';
import { useDir } from './rtl';
import { useRouter } from 'expo-router';
import { BackBar, Btn, Card, Chip, Empty, Field, Screen, Segmented, useTheme } from './ui';
import { amountToInput, CURRENCIES, convertMinor, formatMoney, parseAmount } from '../lib/money';
import { newId, useStore } from '../lib/store';
import { loadReceiptDataUri, removeReceiptFile, saveReceipt } from '../lib/receipts';
import { singleTxHtml } from '../lib/export';
import { savePdfQuietly, sharePdf } from '../lib/share';
import { confirmPdfReveal } from '../lib/pdf-guard';
import { getActiveProfileId, listProfiles } from '../lib/profiles';
import { useI18n } from '../lib/i18n';
import type { ReceiptRef, Tx, TxKind } from '../lib/types';

export function TxForm({
  initial,
  defaultKind = 'expense',
  prefill,
}: {
  initial?: Tx;
  defaultKind?: TxKind;
  prefill?: Partial<Tx>;
}) {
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

  const [kind, setKind] = useState<TxKind>(initial?.kind ?? prefill?.kind ?? defaultKind);
  const [amount, setAmount] = useState(
    initial
      ? amountToInput(initial.amount, initial.currency)
      : prefill?.amount != null
        ? amountToInput(prefill.amount, prefill.currency ?? 'SYP')
        : ''
  );
  const [accountId, setAccountId] = useState(
    initial?.accountId ??
      (prefill?.currency
        ? activeAccounts.find((account) => account.currency === prefill.currency)?.id
        : undefined) ??
      activeAccounts[0]?.id ??
      ''
  );
  const [toAccountId, setToAccountId] = useState(initial?.toAccountId ?? '');
  const [toAmount, setToAmount] = useState(() => {
    if (initial?.toAmount == null) return '';
    const target = db.accounts.find((a) => a.id === initial.toAccountId);
    return amountToInput(initial.toAmount, target?.currency ?? initial.currency);
  });
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? prefill?.categoryId ?? '');
  const [note, setNote] = useState(initial?.note ?? prefill?.note ?? '');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  // إيصال مشفّر: uri صورة مختارة لم تُحفظ بعد، أو معاينة مفكوكة لحركة موجودة
  const [receiptUri, setReceiptUri] = useState<string | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [receiptMsg, setReceiptMsg] = useState('');
  const [receiptRemoved, setReceiptRemoved] = useState(false);
  const existingReceipt: ReceiptRef | undefined = initial?.receipt;

  // فك تشفير الإيصال المحفوظ للعرض — في الذاكرة فقط، ولا ملف صريح على القرص
  useEffect(() => {
    let alive = true;
    if (!existingReceipt) {
      setReceiptPreview(null);
      return () => {
        alive = false;
      };
    }
    loadReceiptDataUri(existingReceipt)
      .then((uri) => {
        if (alive) setReceiptPreview(uri);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [existingReceipt]);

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

  const attachReceipt = async () => {
    setReceiptMsg('');
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const picker = require('expo-image-picker') as typeof import('expo-image-picker');
      const permission = await picker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setReceiptMsg(t('receipt.denied'));
        return;
      }
      const picked = await picker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
      });
      const asset = picked.canceled ? undefined : picked.assets?.[0];
      if (!asset?.uri) return;
      setReceiptUri(asset.uri);
      setReceiptPreview(asset.uri);
      setReceiptRemoved(false);
    } catch {
      setReceiptMsg(t('receipt.failed'));
    }
  };

  const dropReceipt = async () => {
    setReceiptMsg('');
    if (existingReceipt) await removeReceiptFile(existingReceipt);
    setReceiptUri(null);
    setReceiptPreview(null);
    setReceiptRemoved(true);
    if (initial) updateTx(initial.id, { receipt: undefined });
  };

  const onSave = async () => {
    setError('');
    if (!account) {
      setError(t('tx.errNoAccount'));
      return;
    }
    if (amountMinor <= 0) {
      setError(t('tx.errAmount'));
      return;
    }

    // معرّف معروف مسبقاً حتى يُربط الإيصال المشفّر بالحركة قبل حفظها
    const txId = initial?.id ?? newId('tx');

    // الإيصال: يُضغط ويُشفَّر ويُكتب على القرص قبل حفظ الحركة — فشله يمنع الحفظ
    let receiptRef: ReceiptRef | undefined = receiptRemoved ? undefined : existingReceipt;
    if (receiptUri) {
      setReceiptBusy(true);
      const saved = await saveReceipt(txId, receiptUri);
      setReceiptBusy(false);
      if (!saved) {
        setError(t('receipt.tooLarge'));
        return;
      }
      receiptRef = saved;
    }

    const base = {
      kind,
      amount: amountMinor,
      currency,
      accountId: account.id,
      note: note.trim() || undefined,
      date: initial?.date ?? new Date().toISOString(),
      receipt: receiptRef,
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
      else addTx(payload, txId);
    } else {
      const payload = {
        ...base,
        toAccountId: undefined,
        toAmount: undefined,
        categoryId: activeCategoryId || undefined,
      };
      if (initial) updateTx(initial.id, payload);
      else addTx(payload, txId);
    }

    router.back();
  };

  /**
   * HTML سند الحركة المحفوظة — مصدر واحد لزرّي السند (حفظ صامت + مشاركة صريحة)
   * حتى لا يختلف ملفٌ عن آخر. يعيد null إن غابت الحركة (حُذفت من شاشة أخرى).
   */
  const receiptHtml = async (): Promise<string | null> => {
    const txId = initial?.id;
    if (!txId) return null;
    const [profiles, activeId] = await Promise.all([listProfiles(), getActiveProfileId()]);
    const profileName = profiles.find((profile) => profile.id === activeId)?.name;
    return singleTxHtml(db, txId, { locale, profileName, reveal: true });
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

        <View style={{ gap: 8 }}>
          <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: alignText }}>
            {t('receipt.title')}
          </Text>
          {receiptPreview ? (
            <Image
              source={{ uri: receiptPreview }}
              style={{
                width: '100%',
                height: 180,
                borderRadius: 14,
                backgroundColor: theme.cardAlt,
              }}
              resizeMode="cover"
            />
          ) : null}
          <View style={{ flexDirection: row, gap: 8 }}>
            <Btn
              small
              variant="soft"
              icon="📎"
              style={{ flex: 1 }}
              label={
                receiptBusy
                  ? t('receipt.loading')
                  : receiptPreview
                    ? t('receipt.replace')
                    : t('receipt.attach')
              }
              onPress={attachReceipt}
              disabled={receiptBusy}
            />
            {receiptPreview ? (
              <Btn
                small
                variant="danger"
                style={{ flex: 1 }}
                label={t('receipt.remove')}
                onPress={dropReceipt}
                disabled={receiptBusy}
              />
            ) : null}
          </View>
          <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: alignText, lineHeight: 16 }}>
            {receiptMsg || t('receipt.encryptedHint')}
          </Text>
        </View>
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
        <View style={{ gap: 8 }}>
          <Btn
            label={t('pdf.saveReceipt')}
            icon="🧾"
            onPress={() => {
              // حارس الخصوصية: لا نُخرج أرقاماً حقيقية في PDF بلا تأكيد صريح عند تفعيل الإخفاء
              confirmPdfReveal(db.settings.hideAmounts === true, t, () => {
                void (async () => {
                  const name = `Mahfazati-Receipt-${initial.date.slice(0, 10)}.pdf`;
                  try {
                    const html = await receiptHtml();
                    if (!html) {
                      Alert.alert(t('pdf.failed'));
                      return;
                    }
                    // حفظ صامت داخل مجلد «محفظتي» — بلا نافذة مشاركة، والمؤقت يُحذف داخلياً
                    const saved = await savePdfQuietly(html, name);
                    // تأكيد بنمط Toast: الرسالة تظهر بعد نجاح الكتابة الفعلية
                    Alert.alert(saved ? t('pdf.savedFolder', { name }) : t('pdf.failed'));
                  } catch {
                    Alert.alert(t('pdf.failed'));
                  }
                })();
              });
            }}
          />
          <Btn
            label={t('pdf.share')}
            icon="📤"
            variant="soft"
            onPress={() => {
              // نفس الحارس على المشاركة الصريحة: الشاشة قد ترسل الملف خارج الجهاز
              confirmPdfReveal(db.settings.hideAmounts === true, t, () => {
                void (async () => {
                  try {
                    const html = await receiptHtml();
                    if (!html) {
                      Alert.alert(t('pdf.failed'));
                      return;
                    }
                    await sharePdf(html, `mahfazati-receipt-${initial.date.slice(0, 10)}.pdf`);
                  } catch {
                    Alert.alert(t('pdf.failed'));
                  }
                })();
              });
            }}
          />
        </View>
      ) : null}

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
