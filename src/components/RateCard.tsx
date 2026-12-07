import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { Btn, Card, Field, Segmented, useTheme } from './ui';
import { useDir } from './rtl';
import { CURRENCIES, CURRENCY_ORDER, formatMoney, parseAmount } from '../lib/money';
import {
  RATE_STALE_MS,
  convertDirect,
  directRate,
  fetchRates,
  isStale,
  lastRateUpdate,
} from '../lib/rates';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import type { Currency } from '../lib/types';

/** مفتاح اليوم الأخير الذي نجح فيه التحديث الصامت (YYYY-MM-DD) */
const AUTOFETCH_KEY = 'mahfazati.rates.autofetch.v1';
/** لا نحدّث صامتاً إن كانت الأسعار أحدث من ١٢ ساعة */
const AUTO_FETCH_MIN_AGE_MS = 12 * 60 * 60 * 1000;

/**
 * بطاقة أسعار الصرف والحاسبة السريعة — تُعرض في أعلى الشاشة الرئيسية.
 *
 * المبادئ:
 *  - Offline-First: الأسعار تأتي من `db.settings.rates` المحفوظة أولاً؛ الشبكة محاولة
 *    إضافية تفشل بهدوء ولا تكسر الشاشة ولا تُفقد آخر سعر معروف.
 *  - تحديث صامت مرة واحدة يومياً فقط (مفتاح في AsyncStorage يحمل تاريخ اليوم)، وزر تحديث
 *    يدوي دائماً متاح.
 *  - حاسبة بتحويل مباشر وتقريب واحد (`convertDirect`) — لا تمرّ عبر الليرة مرتين.
 *  - تحترم `hideAmounts`: تُخفى نتيجة التحويل ويظهر تنبيه بدل الرقم.
 */
export function RateCard() {
  const { db, updateSettings } = useStore();
  const { t, locale } = useI18n();
  const theme = useTheme();
  const { align: alignText, row: dirRow } = useDir();
  const router = useRouter();
  const hide = db.settings.hideAmounts === true;

  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [msg, setMsg] = useState('');
  const [from, setFrom] = useState<Currency>('USD');
  const [to, setTo] = useState<Currency>('SYP');
  const [amountInput, setAmountInput] = useState('');

  /** دمج الأسعار الجديدة كما تفعل شاشة الإعدادات: السوق الموازي يُستبدل، الرسمي يبقى */
  const applyFetchedRates = (quotes: Partial<Record<Currency, import('../lib/types').RateQuote>>, found: Currency[]) => {
    const nextRates = { ...db.settings.rates };
    for (const code of found) {
      const quote = quotes[code];
      if (!quote) continue;
      const previous = nextRates[code];
      nextRates[code] = {
        parallel: quote,
        official: previous?.official ?? { buy: 0, sell: 0, manual: true },
      };
    }
    updateSettings({ rates: nextRates });
  };

  const refreshNow = async () => {
    if (busy) return;
    setBusy(true);
    setMsg('');
    try {
      const result = await fetchRates();
      applyFetchedRates(result.quotes, result.found);
      setOffline(false);
      setMsg(t('rates.autoUpdated'));
    } catch {
      // فشل الشبكة لا يكسر الشاشة: نبقى على الأسعار المحفوظة
      setOffline(true);
      setMsg('');
    } finally {
      setBusy(false);
    }
  };

  // تحديث صامت مرة واحدة يومياً — fire-and-forget لا يحجب الإقلاع ولا يعرض أخطاء
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const last = lastRateUpdate(db.settings);
        const age = last ? Date.now() - Date.parse(last) : Number.POSITIVE_INFINITY;
        if (Number.isFinite(age) && age <= AUTO_FETCH_MIN_AGE_MS) return;
        const today = new Date().toISOString().slice(0, 10);
        const saved = await AsyncStorage.getItem(AUTOFETCH_KEY);
        if (saved === today) return;
        const result = await fetchRates();
        if (!alive) return;
        applyFetchedRates(result.quotes, result.found);
        await AsyncStorage.setItem(AUTOFETCH_KEY, today);
      } catch {
        if (alive) setOffline(true);
      }
    })();
    return () => {
      alive = false;
    };
    // مرة واحدة عند أول عرض الشاشة — عمداً بلا اعتماديات
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const amountMinor = parseAmount(amountInput, from);
  const converted = amountMinor > 0 ? convertDirect(amountMinor, from, to, db.settings) : 0;
  const ratio = directRate(from, to, db.settings);
  const rateRows = CURRENCY_ORDER.filter((code) => code !== 'SYP');
  const last = lastRateUpdate(db.settings);
  const stale = !last || Date.now() - Date.parse(last) > RATE_STALE_MS;
  const currencyOptions = CURRENCY_ORDER.map((code) => ({
    value: code,
    label: CURRENCIES[code].short,
  }));

  const record = () => {
    if (amountMinor <= 0) return;
    router.push({
      pathname: '/tx-new',
      params: {
        kind: 'expense',
        amount: amountInput.trim(),
        currency: from,
        note: t('rates.recordNote', {
          from: CURRENCIES[from].short,
          to: CURRENCIES[to].short,
        }),
      },
    });
  };

  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}>
        <Text style={{ color: theme.text, fontWeight: '900', fontSize: 14.5, flex: 1, textAlign: alignText }}>
          💱 {t('rates.title')}
        </Text>
        <View
          style={{
            paddingHorizontal: 8,
            paddingVertical: 3,
            borderRadius: 999,
            backgroundColor: stale ? theme.expenseSoft : theme.incomeSoft,
          }}
        >
          <Text
            style={{
              color: stale ? theme.expense : theme.income,
              fontSize: 9.5,
              fontWeight: '800',
            }}
          >
            {stale ? t('rates.stale') : t('rates.fresh')}
          </Text>
        </View>
      </View>

      <View style={{ gap: 6 }}>
        {rateRows.map((code) => {
          const entry = db.settings.rates[code];
          const quote = entry?.parallel;
          const official = entry?.official;
          const hasRate = !!quote && quote.buy > 0 && quote.sell > 0;
          return (
            <View key={code} style={{ flexDirection: dirRow, alignItems: 'center', gap: 6 }}>
              <Text style={{ color: theme.text, fontSize: 12.5, fontWeight: '800' }}>
                {CURRENCIES[code].flag} {CURRENCIES[code].short}
              </Text>
              <View style={{ flex: 1 }} />
              <Text style={{ color: hasRate ? theme.text : theme.muted, fontSize: 12 }}>
                {hasRate
                  ? t('rates.ratePer', {
                      from: CURRENCIES[code].short,
                      rate: quote!.buy.toLocaleString('en-US'),
                    })
                  : t('rates.unavailable')}
              </Text>
              {hasRate && quote?.manual ? (
                <Text style={{ color: theme.gold, fontSize: 9.5, fontWeight: '800' }}>
                  {t('rates.manual')}
                </Text>
              ) : null}
              {official && official.buy > 0 ? (
                <Text style={{ color: theme.muted, fontSize: 9.5 }}>
                  {t('settings.rates.official')} {official.buy.toLocaleString('en-US')}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>

      {isStale(rateRows.length ? db.settings.rates[rateRows[0]]?.parallel : null) && last ? (
        <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: alignText }}>
          {new Date(last).toLocaleString(locale)}
        </Text>
      ) : null}

      <Pressable onPress={() => void refreshNow()} disabled={busy} hitSlop={6}>
        <Text
          style={{
            color: busy ? theme.muted : theme.primary,
            fontSize: 12,
            fontWeight: '800',
            textAlign: alignText,
          }}
        >
          {busy ? `⏳ ${t('rates.refreshing')}` : `🔄 ${t('rates.refresh')}`}
        </Text>
      </Pressable>

      {offline ? (
        <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: alignText }}>
          {t('rates.offline')}
        </Text>
      ) : null}
      {msg ? (
        <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: alignText }}>{msg}</Text>
      ) : null}

      {/* الحاسبة السريعة */}
      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: theme.border,
          paddingTop: 10,
          gap: 8,
        }}
      >
        <Text style={{ color: theme.text, fontWeight: '800', fontSize: 12.5, textAlign: alignText }}>
          🧮 {t('rates.calc')}
        </Text>
        <Segmented value={from} onChange={(value) => setFrom(value as Currency)} options={currencyOptions} />
        <Segmented value={to} onChange={(value) => setTo(value as Currency)} options={currencyOptions} />
        <Field
          value={amountInput}
          onChangeText={setAmountInput}
          placeholder={`0.00 ${CURRENCIES[from].short}`}
          keyboardType="decimal-pad"
        />
        <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}>
          <Text style={{ color: theme.muted, fontSize: 11 }}>
            {ratio > 0
              ? `${CURRENCIES[from].short} → ${CURRENCIES[to].short} × ${ratio.toFixed(4)}`
              : t('rates.unavailable')}
          </Text>
          <View style={{ flex: 1 }} />
          <Text style={{ color: theme.gold, fontSize: 14, fontWeight: '900' }}>
            {hide ? '••••' : converted > 0 ? formatMoney(converted, to) : '—'}
          </Text>
        </View>
        {hide ? (
          <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: alignText }}>
            {t('rates.hideHint')}
          </Text>
        ) : null}
        <Btn
          label={t('rates.record')}
          variant="soft"
          disabled={amountMinor <= 0}
          onPress={record}
        />
      </View>
    </Card>
  );
}
