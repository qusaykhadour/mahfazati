import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { Btn, Card, Field, Segmented, useTheme } from './ui';
import { useDir } from './rtl';
import { isolateBidi } from '../lib/rtl';
import { CURRENCIES, CURRENCY_ORDER, formatMoney, parseAmount } from '../lib/money';
import {
  RATE_STALE_MS,
  convertDirect,
  directRate,
  fetchRates,
  lastRateUpdate,
} from '../lib/rates';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import type { Currency, RateQuote } from '../lib/types';

/** مفتاح اليوم الأخير الذي نجح فيه التحديث الصامت (YYYY-MM-DD) */
const AUTOFETCH_KEY = 'mahfazati.rates.autofetch.v1';
/** لا نحدّث صامتاً إن كانت الأسعار أحدث من ١٢ ساعة */
const AUTO_FETCH_MIN_AGE_MS = 12 * 60 * 60 * 1000;

/** صف عملة لها سعر بيع وشراء صالحان — العملات بلا سعر تُخفى تماماً */
interface PricedRow {
  code: Currency;
  quote: RateQuote;
}

/**
 * بطاقة أسعار الصرف — نسخة مضغوطة تُعرض في أعلى الشاشة الرئيسية.
 *
 * المبادئ:
 *  - سطر واحد أنيق للعملات المسعّرة فقط (`USD 15,000 · EUR 16,300 · TRY 430`)؛
 *    العملات بلا سعر لا تُعرض إطلاقاً (لا صفوف «غير متوفر»).
 *  - الحاسبة مطويّة افتراضياً خلف زر `rates.compactCalc` / `rates.hideCalc` حتى تبقى
 *    بطاقة الثروة وإجراءاتها السريعة داخل أول شاشة على الهواتف الصغيرة.
 *  - Offline-First: الأسعار تأتي من `db.settings.rates` المحفوظة أولاً؛ الشبكة محاولة
 *    إضافية تفشل بهدوء ولا تكسر الشاشة ولا تُفقد آخر سعر معروف.
 *  - تحديث صامت مرة واحدة يومياً فقط (مفتاح في AsyncStorage يحمل تاريخ اليوم)، وأيقونة
 *    تحديث يدوي صغيرة دائماً متاحة.
 *  - حاسبة بتحويل مباشر وتقريب واحد (`convertDirect`) — لا تمرّ عبر الليرة مرتين.
 *  - تحترم `hideAmounts`: تُخفى نتيجة التحويل ويظهر تنبيه بدل الرقم.
 *  - كل جزء رقمي/لاتيني معزول بـ `isolateBidi` (LRI/PDI) كي لا يعيد bidi ترتيبه.
 */
export function RateCard() {
  const { db, updateSettings } = useStore();
  const { t } = useI18n();
  const theme = useTheme();
  const { align: alignText, row: dirRow } = useDir();
  const router = useRouter();
  const hide = db.settings.hideAmounts === true;

  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [msg, setMsg] = useState('');
  /** الحاسبة مطويّة افتراضياً — تُفتح بنقرة واحدة */
  const [calcOpen, setCalcOpen] = useState(false);
  const [from, setFrom] = useState<Currency>('USD');
  const [to, setTo] = useState<Currency>('SYP');
  const [amountInput, setAmountInput] = useState('');

  /** دمج الأسعار الجديدة كما تفعل شاشة الإعدادات: السوق الموازي يُستبدل، الرسمي يبقى */
  const applyFetchedRates = (quotes: Partial<Record<Currency, RateQuote>>, found: Currency[]) => {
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

  /** العملات المسعّرة فقط — الشرط: سعر بيع وشراء أكبر من صفر */
  const priced: PricedRow[] = CURRENCY_ORDER.filter((code) => code !== 'SYP').flatMap((code) => {
    const quote = db.settings.rates[code]?.parallel;
    return quote && quote.buy > 0 && quote.sell > 0 ? [{ code, quote }] : [];
  });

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
    <Card style={{ gap: 8 }}>
      {/* الترويسة: العنوان + شارة الحداثة + أيقونة تحديث صغيرة (بلا صفوف إضافية) */}
      <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}>
        <Text style={{ color: theme.text, fontWeight: '900', fontSize: 13.5, flex: 1, textAlign: alignText }}>
          💱 {t('rates.title')}
        </Text>
        <View
          style={{
            paddingHorizontal: 7,
            paddingVertical: 2,
            borderRadius: 999,
            backgroundColor: stale ? theme.expenseSoft : theme.incomeSoft,
          }}
        >
          <Text style={{ color: stale ? theme.expense : theme.income, fontSize: 9, fontWeight: '800' }}>
            {stale ? t('rates.stale') : t('rates.fresh')}
          </Text>
        </View>
        <Pressable
          onPress={() => void refreshNow()}
          disabled={busy}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t('rates.refresh')}
          style={{ opacity: busy ? 0.45 : 1 }}
        >
          <Text style={{ color: theme.primary, fontSize: 13, fontWeight: '900' }}>
            {busy ? '⏳' : '🔄'}
          </Text>
        </Pressable>
      </View>

      {/* سطر العملات المسعّرة فقط — كل رمز معزول كي يبقى «USD 15,000» كتلة واحدة */}
      {priced.length > 0 ? (
        <Text
          style={{
            color: theme.text,
            fontSize: 13,
            fontWeight: '800',
            lineHeight: 21,
            textAlign: alignText,
          }}
        >
          {priced.map(({ code, quote }, index) => (
            <React.Fragment key={code}>
              {index > 0 ? <Text style={{ color: theme.muted, fontWeight: '700' }}>{'  ·  '}</Text> : null}
              {isolateBidi(
                `${code} ${quote.buy.toLocaleString('en-US', { maximumFractionDigits: 2 })}`,
              )}
              {quote.manual ? (
                <Text style={{ color: theme.gold, fontSize: 9, fontWeight: '800' }}>
                  {`  ${t('rates.manual')}`}
                </Text>
              ) : null}
            </React.Fragment>
          ))}
        </Text>
      ) : (
        // لا عملة مسعّرة — سطر خفيف واحد بدل صفوف «غير متوفر»
        <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: alignText }}>
          {t('rates.unavailable')}
        </Text>
      )}

      {offline ? (
        <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: alignText }}>
          {t('rates.offline')}
        </Text>
      ) : null}
      {msg ? (
        <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: alignText }}>{msg}</Text>
      ) : null}

      {/* زر طيّ الحاسبة — مطويّة افتراضياً */}
      <View style={{ flexDirection: dirRow }}>
        <Pressable
          onPress={() => setCalcOpen((open) => !open)}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityState={{ expanded: calcOpen }}
          style={({ pressed }) => ({
            flexDirection: dirRow,
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: 999,
            backgroundColor: theme.cardAlt,
            borderWidth: 1,
            borderColor: theme.border,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Text style={{ color: theme.gold, fontSize: 11.5, fontWeight: '800' }}>
            {calcOpen ? t('rates.hideCalc') : t('rates.compactCalc')}
          </Text>
        </Pressable>
      </View>

      {/* الحاسبة السريعة — نفس سلوك التحويل والتسجيل، تظهر فقط عند الطيّ المفتوح */}
      {calcOpen ? (
        <View
          style={{
            borderTopWidth: 1,
            borderTopColor: theme.border,
            paddingTop: 10,
            gap: 8,
          }}
        >
          <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}>
            <Text style={{ color: theme.muted, fontSize: 11.5, fontWeight: '800' }}>
              {t('rates.from')}
            </Text>
            <View style={{ flex: 1 }}>
              <Segmented
                value={from}
                onChange={(value) => setFrom(value as Currency)}
                options={currencyOptions}
              />
            </View>
          </View>

          <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}>
            <Text style={{ color: theme.muted, fontSize: 11.5, fontWeight: '800' }}>
              {t('rates.to')}
            </Text>
            <View style={{ flex: 1 }}>
              <Segmented
                value={to}
                onChange={(value) => setTo(value as Currency)}
                options={currencyOptions}
              />
            </View>
          </View>

          <Field
            label={t('tx.amount', { sym: CURRENCIES[from].short })}
            value={amountInput}
            onChangeText={setAmountInput}
            placeholder={`0.00 ${CURRENCIES[from].short}`}
            keyboardType="decimal-pad"
          />

          <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 8 }}>
            <Text style={{ color: theme.muted, fontSize: 11 }}>
              {ratio > 0
                ? isolateBidi(`${from} → ${to} × ${ratio.toFixed(4)}`)
                : t('rates.unavailable')}
            </Text>
            <View style={{ flex: 1 }} />
            <Text style={{ color: theme.gold, fontSize: 14, fontWeight: '900' }}>
              {hide ? '••••' : converted > 0 ? isolateBidi(formatMoney(converted, to)) : '—'}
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
      ) : null}
    </Card>
  );
}
