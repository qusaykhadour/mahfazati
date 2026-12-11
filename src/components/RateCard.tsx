import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { Btn, Card, Field, Segmented, useAppLayout, useTheme } from './ui';
import { isolateBidi } from '../lib/rtl';
import { CURRENCIES, CURRENCY_ORDER, formatMoney, parseAmount } from '../lib/money';
import {
  convertDirect,
  directRate,
  fetchRates,
  isStale,
  lastRateUpdate,
} from '../lib/rates';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { radius, touch } from '../theme/design-tokens';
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
 * نصوص احتياطية للمفاتيح الجديدة فقط. `t()` يعيد المفتاح نفسه عند غيابه، فنعرض
 * نصاً مفهوماً بدل مفتاح خام إن تأخّر إدخال المفاتيح إلى `ar.json`/`en.json`.
 */
const FALLBACK_TEXT: Record<string, { ar: string; en: string }> = {
  'home.rateCard.toggle': {
    ar: 'أسعار الصرف — {state}. اضغط للتوسيع أو الطي',
    en: 'Exchange rates — {state}. Tap to expand or collapse',
  },
  'rates.lastUpdate': { ar: 'آخر تحديث', en: 'Last update' },
  'rates.badge.fresh': { ar: 'حديث', en: 'Fresh' },
  'rates.badge.stale': { ar: 'قديم', en: 'Stale' },
};

function useFallbackLabel() {
  const { t, locale } = useI18n();
  return React.useCallback(
    (key: string, vars?: Record<string, string | number>): string => {
      const value = t(key);
      // المفتاح موجود في الكتالوغ؟ نستعمله (بعد استبدال المتغيّرات) — وإلا الاحتياطي
      const template = value !== key ? value : FALLBACK_TEXT[key]?.[locale === 'en' ? 'en' : 'ar'];
      if (!template) return key;
      if (!vars) return template;
      return template.replace(/\{(\w+)\}/g, (match, name: string) =>
        vars[name] !== undefined ? String(vars[name]) : match,
      );
    },
    [t, locale],
  );
}

/** وقت آخر تحديث بصيغة مقروءة وقصيرة (يوم/شهر ساعة:دقيقة بالتوقيت المحلي) */
function formatLastUpdate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * بطاقة أسعار الصرف — قابلة للطيّ، **مطويّة افتراضياً**.
 *
 * المبادئ:
 *  - الترويسة وحدها ظاهرة عند الطيّ: العنوان + شارة «حديث/قديم» (`isStale`) +
 *    وقت آخر تحديث (`lastRateUpdate`) + سهم يدور. الترويسة كلها زر واحد
 *    (`accessibilityRole="button"`، `accessibilityState={{ expanded }}`) وتسميتها
 *    تحمل حالة الشارة ولا تحمل أي مبلغ.
 *  - زر التحديث اليدوي 48dp يبقى ظاهراً دائماً خارج منطقة الطيّ كي لا يتضارب
 *    معها (إجراء مستقل عن فتح/إغلاق المحتوى).
 *  - المحتوى الكامل (سطر الأسعار + الحاسبة) يظهر عند التوسيع بنفس السلوك السابق:
 *    العملات المسعّرة فقط (`USD 15,000 · EUR 16,300`) بلا صفوف «غير متوفر»،
 *    حاسبة بتحويل مباشر وتقريب واحد (`convertDirect`)، احترام `hideAmounts`
 *    عند عرض النتيجة، وتحديث صامت مرة واحدة يومياً + تحديث يدوي.
 *  - الاختيار يُحفظ في `settings.rateCardCollapsed` (اختياري في `Settings`)؛ الغياب
 *    يعني «مطويّة»، فالمستخدم القديم يرى الوضع الافتراضي نفسه بلا ترحيل.
 *  - كل جزء رقمي/لاتيني معزول بـ`isolateBidi` (LRI/PDI) كي لا يعيد bidi ترتيبه.
 */
export function RateCard() {
  const { db, updateSettings } = useStore();
  const { t } = useI18n();
  const label = useFallbackLabel();
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  // كل الاتجاه من useAppLayout (لغة التطبيق) — لا حرف ثابت هنا
  const alignText = textStyle.textAlign;
  const writingDirection = textStyle.writingDirection;
  const router = useRouter();
  const hide = db.settings.hideAmounts === true;

  /** الحالة محفوظة في الإعدادات — الغياب (undefined) يعني مطويّة */
  const collapsed = db.settings.rateCardCollapsed !== false;

  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [msg, setMsg] = useState('');
  /** الحاسبة مطويّة افتراضياً — تُفتح بنقرة واحدة بعد توسيع البطاقة */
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
  // نفس نافذة القِدَم (٢٤ ساعة) عبر `isStale` بدل مقارنة زمنية مكرّرة في الواجهة
  const stale = isStale(last ? { buy: 1, sell: 1, updatedAt: last } : undefined);
  const badge = stale ? label('rates.badge.stale') : label('rates.badge.fresh');
  const lastText = last
    ? `${label('rates.lastUpdate')} ${isolateBidi(formatLastUpdate(last))}`
    : t('settings.rates.notUpdated');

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
      {/* الترويسة: كلها زر طيّ واحد (العنوان + الشارة + آخر تحديث + السهم)،
          وزر التحديث اليدوي 48dp مستقل بجانبها كي لا يتضارب الإجراءان. */}
      <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
        <Pressable
          onPress={() => updateSettings({ rateCardCollapsed: !collapsed })}
          accessibilityRole="button"
          accessibilityState={{ expanded: !collapsed }}
          accessibilityLabel={label('home.rateCard.toggle', { state: badge })}
          style={({ pressed }) => ({
            flex: 1,
            justifyContent: 'center',
            gap: 4,
            minHeight: touch.min,
            // خلفية ناعمة + إطار: إجراء الطيّ يُقرأ كزر في الوضعين الفاتح والداكن
            paddingVertical: 7,
            paddingHorizontal: 10,
            borderRadius: radius.input,
            backgroundColor: theme.cardAlt,
            borderWidth: 1,
            borderColor: theme.cardBorder ?? theme.border,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <View style={[rowStyle, { alignItems: 'center', gap: 8 }]}>
            <Text
              style={{
                color: theme.text,
                fontWeight: '900',
                fontSize: 13.5,
                flex: 1,
                textAlign: alignText,
                writingDirection,
              }}
              numberOfLines={1}
            >
              💱 {t('rates.title')}
            </Text>
            {/* السهم يدور بزاوية بدل تبديل محرف — يبقى منطقيّاً في RTL وLTR */}
            <Text
              style={{
                color: theme.muted,
                fontSize: 12,
                fontWeight: '900',
                textAlign: 'center',
                writingDirection,
                transform: [{ rotate: collapsed ? '0deg' : '180deg' }],
              }}
            >
              ▾
            </Text>
          </View>

          <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
            <View
              style={{
                paddingHorizontal: 7,
                paddingVertical: 2,
                borderRadius: radius.pill,
                backgroundColor: stale ? theme.expenseSoft : theme.incomeSoft,
              }}
            >
              <Text
                style={{
                  color: stale ? theme.expense : theme.income,
                  fontSize: 9.5,
                  fontWeight: '900',
                  textAlign: alignText,
                  writingDirection,
                }}
              >
                {badge}
              </Text>
            </View>
            <Text
              style={[{ color: theme.muted, fontSize: 10.5, flexShrink: 1 }, textStyle]}
              numberOfLines={1}
            >
              {lastText}
            </Text>
          </View>
        </Pressable>

        <Pressable
          onPress={() => void refreshNow()}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={t('rates.refresh')}
          accessibilityState={{ disabled: busy }}
          style={{
            width: touch.min,
            height: touch.min,
            borderRadius: radius.pill,
            alignItems: 'center',
            justifyContent: 'center',
            // حد مرئي + خلفية: ممنوع زر شفاف بلا إطار في الوضع الفاتح
            backgroundColor: theme.cardAlt,
            borderWidth: 1,
            borderColor: theme.cardBorder ?? theme.border,
            opacity: busy ? 0.45 : 1,
          }}
        >
          <Text
            style={{
              color: theme.primary,
              fontSize: 15,
              fontWeight: '900',
              textAlign: 'center',
              writingDirection,
            }}
          >
            {busy ? '⏳' : '🔄'}
          </Text>
        </Pressable>
      </View>

      {/* المحتوى الكامل يظهر عند التوسيع فقط — نفس سلوك البطاقة السابق حرفياً */}
      {collapsed ? null : (
        <>
          {/* سطر العملات المسعّرة فقط — كل رمز معزول كي يبقى «USD 15,000» كتلة واحدة */}
          {priced.length > 0 ? (
            <Text
              style={{
                color: theme.text,
                fontSize: 13,
                fontWeight: '800',
                lineHeight: 21,
                textAlign: alignText,
                writingDirection,
              }}
            >
              {priced.map(({ code, quote }, index) => (
                <React.Fragment key={code}>
                  {index > 0 ? (
                    <Text style={{ color: theme.muted, fontWeight: '700', textAlign: 'center', writingDirection }}>
                      {'  ·  '}
                    </Text>
                  ) : null}
                  {isolateBidi(
                    `${code} ${quote.buy.toLocaleString('en-US', { maximumFractionDigits: 2 })}`,
                  )}
                  {quote.manual ? (
                    <Text
                      style={{
                        color: theme.gold,
                        fontSize: 9,
                        fontWeight: '800',
                        textAlign: alignText,
                        writingDirection,
                      }}
                    >
                      {`  ${t('rates.manual')}`}
                    </Text>
                  ) : null}
                </React.Fragment>
              ))}
            </Text>
          ) : (
            // لا عملة مسعّرة — سطر خفيف واحد بدل صفوف «غير متوفر»
            <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: alignText, writingDirection }}>
              {t('rates.unavailable')}
            </Text>
          )}

          {offline ? (
            <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: alignText, writingDirection }}>
              {t('rates.offline')}
            </Text>
          ) : null}
          {msg ? (
            <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: alignText, writingDirection }}>
              {msg}
            </Text>
          ) : null}

          {/* زر طيّ الحاسبة — مطويّة افتراضياً، وهدفه اللمسي 48dp (v3.8.1) */}
          <View style={{ ...rowStyle }}>
            <Pressable
              onPress={() => setCalcOpen((open) => !open)}
              accessibilityRole="button"
              accessibilityState={{ expanded: calcOpen }}
              style={({ pressed }) => ({
                ...rowStyle,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                // v3.8.1: كان 40dp — رُفع إلى 48dp لمعيار Google Play Accessibility
                minHeight: 48,
                paddingHorizontal: 12,
                paddingVertical: 9,
                borderRadius: radius.pill,
                backgroundColor: theme.cardAlt,
                borderWidth: 1,
                borderColor: theme.cardBorder ?? theme.border,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text
                style={{
                  color: theme.gold,
                  fontSize: 11.5,
                  fontWeight: '800',
                  textAlign: 'center',
                  writingDirection,
                }}
              >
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
              <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
                <Text
                  style={{
                    color: theme.muted,
                    fontSize: 11.5,
                    fontWeight: '800',
                    textAlign: alignText,
                    writingDirection,
                  }}
                >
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

              <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
                <Text
                  style={{
                    color: theme.muted,
                    fontSize: 11.5,
                    fontWeight: '800',
                    textAlign: alignText,
                    writingDirection,
                  }}
                >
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

              <View style={{ ...rowStyle, alignItems: 'center', gap: 8 }}>
                <Text
                  style={{
                    color: theme.muted,
                    fontSize: 11,
                    textAlign: alignText,
                    writingDirection,
                  }}
                >
                  {ratio > 0
                    ? isolateBidi(`${from} → ${to} × ${ratio.toFixed(4)}`)
                    : t('rates.unavailable')}
                </Text>
                <View style={{ flex: 1 }} />
                <Text
                  style={{
                    color: theme.gold,
                    fontSize: 14,
                    fontWeight: '900',
                    textAlign: alignText,
                    writingDirection,
                    fontVariant: ['tabular-nums'],
                  }}
                  numberOfLines={1}
                >
                  {hide ? '••••' : converted > 0 ? isolateBidi(formatMoney(converted, to)) : '—'}
                </Text>
              </View>
              {hide ? (
                <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: alignText, writingDirection }}>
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
        </>
      )}
    </Card>
  );
}
