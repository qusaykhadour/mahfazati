import React, { useCallback, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandLogo } from './BrandLogo';
import { useAppLayout, useTheme } from './ui';
import { useI18n, type Locale } from '../lib/i18n';
import { useStore } from '../lib/store';
import { adoptLanguagePrefs, persistLanguageChoice } from '../lib/language-prefs';
import { borderWidth, radius, spacing, touch } from '../theme/design-tokens';

/**
 * الخياران ثابتان خارج المكوّن: يحملان مفتاحَي الترجمة فقط، والنصوص تُقرأ من `t()`
 * داخل التصيير فتتبع اللغة الحالية لحظياً (ولا تُجمَّد في `useMemo`).
 */
const LANGUAGE_CHOICES = [
  { value: 'ar', nameKey: 'firstRun.arabicName', noteKey: 'firstRun.arabicNote' },
  { value: 'en', nameKey: 'firstRun.englishName', noteKey: 'firstRun.englishNote' },
] as const satisfies readonly { value: Locale; nameKey: string; noteKey: string }[];

/**
 * 🈯 نافذة اختيار اللغة عند **أول تشغيل** — تُعرض مرة واحدة فقط في عمر التثبيت.
 *
 * لماذا كاملة الشاشة لا `Modal` نظامية:
 *  - تعمل قبل أن يستقر أي تنقّل (`router.replace` مؤجَّل في `_layout.tsx` حتى الاختيار)،
 *    فالغطاء المطلق داخل شجرة الجذر يضمن ألا تومض الشاشة الرئيسية تحتها.
 *  - `zIndex/elevation` أعلى من شاشة البداية (100) وبوابة القفل (40/60/70)، وأدنى من
 *    ستارة الخصوصية (9000) التي تبقى آخر طبقة دائماً — لترتيب طبقات حتمي.
 *
 * الاتجاه يتبع **اللغة المختارة لحظياً** لا لغة الهاتف: قيم التخطيط تأتي من
 * `useAppLayout()` (المشتقّ من `useI18n().locale`)، و`setLocale` في `I18nProvider`
 * تُحدِّث الحالة فوراً. لذلك بمجرد نقر «English» تنقلب النافذة نفسها إلى LTR
 * **قبل** الضغط على «متابعة» — وهي المعاينة الحقيقية للاختيار.
 *
 * الحفظ مسؤولية هذه النافذة وحدها (لا منطق حفظ في `_layout`):
 *  - `setLocale(next)` → يكتب مفتاح اللغة في AsyncStorage (مسار `settings.tsx` نفسه).
 *  - حفظ العلم `hasChosenLanguage: true` عبر `updateSettings` → يُحفظ مع بقية
 *    الإعدادات في المخزون المشفّر عبر `saveDB`، فلا تظهر النافذة مرة ثانية أبداً.
 *
 * ⚠️ عقد v3.7.2 — لا إغلاق بلا حفظ:
 *  - ترتيب `confirm` إلزامي: `setLocale` (حالة الذاكرة فوراً) ← `await` للحفظ ← `onDone`.
 *  - عند فشل الحفظ: محاولة ثانية واحدة، وإن فشلت تُبقى النافذة ظاهرة برسالة خطأ
 *    من مفاتيح الترجمة الموجودة — ولا يُستدعى `onDone` إطلاقاً، فلا يُترك العلم
 *    `false` فتعود النافذة عند الانتقال إلى `onboarding` أو بعد إعادة فتح التطبيق.
 *  - `onDone` يُستدعى مرة واحدة فقط (`closedRef`)، والزر معطَّل أثناء الحفظ.
 *  - لا حالة ظهور محلية في هذه النافذة: ظهورها في `_layout.tsx` مربوط بعلم
 *    `hasChosenLanguage` وحده، فلا يمكن أن تختفي وحدها والعلم `false`.
 */
export function LanguageFirstRunModal({ onDone }: { onDone: () => void }) {
  const theme = useTheme();
  const layout = useAppLayout();
  const { t, locale, setLocale } = useI18n();
  const { updateSettingsNow } = useStore();
  // النافذة ملء الشاشة فوق كل شيء: نحترم النوتش وشريط النظام بأنفسنا
  const insets = useSafeAreaInsets();
  /** يمنع نقرتين متتاليتين على «متابعة» (حفظان متزامنان) ويُبقي الزر معطَّلاً */
  const [saving, setSaving] = useState(false);
  /** فشل الحفظ بعد المحاولة الثانية — النافذة تبقى ظاهرة ولا تُغلق */
  const [saveFailed, setSaveFailed] = useState(false);
  /** حارس إغلاق: `onDone` مرة واحدة فقط في عمر النافذة */
  const closedRef = useRef(false);
  /** حارس إعادة الدخول: يمنع حفظين متوازيين حتى قبل وصول حالة `saving` الجديدة */
  const busyRef = useRef(false);

  const choose = useCallback(
    (next: Locale) => {
      // أثناء الحفظ لا نغيّر الاختيار (وإلا حُفظت لغة وعُرضت أخرى)
      if (saving || next === locale) return;
      setSaveFailed(false);
      // تطبيق فوري: النافذة (وكل التطبيق تحتها) يتبع اللغة المختارة من هذه اللحظة
      setLocale(next);
      // v3.9.1: اللغة تُسجَّل في الذاكرة العالمية فوراً أيضاً، فيرثها أي مخزون مساحة
      // يُنشأ أو يُقرأ بعد هذا الاختيار (لا نافذة لغة عند «إضافة مساحة» إطلاقاً)
      adoptLanguagePrefs(next);
    },
    [locale, saving, setLocale]
  );

  /**
   * تثبيت الاختيار: حالة الذاكرة أولاً (`setLocale`) ← الحفظ الدائم مع `await`
   * ← `onDone` فقط بعد النجاح. لا يوجد أي مسار آخر يُغلق النافذة.
   * الحفظ يُعاد مرة واحدة عند الفشل العابر، ثم تُعرض رسالة من مفاتيح موجودة
   * ويبقى الزر صالحاً لإعادة المحاولة يدوياً — بلا إغلاق يترك العلم `false`.
   */
  const confirm = useCallback(async () => {
    if (busyRef.current || closedRef.current) return;
    busyRef.current = true;
    setSaving(true);
    setSaveFailed(false);

    // ١) تحديث الحالة الفورية في الذاكرة قبل أي انتظار (تثبيت صريح حتى لو
    //    ضغط «متابعة» بلا تغيير على الافتراضي العربي).
    setLocale(locale);
    adoptLanguagePrefs(locale);

    // ٢) الحفظ الدائم: `await` إلزامي — لا إغلاق قبل نجاحه.
    //    v3.9.1: الحفظ على **مستوى التطبيق أولاً** (علم عالمي + مفتاح اللغة)، ثم في
    //    مخزون المساحة الحالية. بهذا لا تعود النافذة عند إنشاء أول مستخدم ولا عند
    //    إضافة مساحة جديدة (مساحة بلا مخزون ترث العلم العالمي في `freshDB`).
    const persist = async (): Promise<boolean> => {
      try {
        await persistLanguageChoice(locale);
        await updateSettingsNow({ hasChosenLanguage: true });
        return true;
      } catch {
        // لا نرمي من معالج لمس: النافذة تعرض الخطأ وتحتفظ بالاختيار
        return false;
      }
    };

    // محاولة أولى ثم محاولة ثانية واحدة فقط عند الفشل
    if (!(await persist()) && !(await persist())) {
      setSaveFailed(true);
      // نفتح الباب لمحاولة يدوية ثالثة: النافذة تبقى ظاهرة والعلم لم يُحفظ
      busyRef.current = false;
      setSaving(false);
      return;
    }

    // ٣) الإغلاق بعد الحفظ فقط، ومرة واحدة
    if (closedRef.current) return;
    closedRef.current = true;
    onDone();
  }, [locale, onDone, setLocale, updateSettingsNow]);

  return (
    <View
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: theme.bg,
        // فوق شاشة البداية (100) وبوابة القفل (40/60/70)، وتحت ستارة الخصوصية (9000)
        zIndex: 900,
        elevation: 900,
        // لا `direction` هنا: الجذر في `_layout.tsx` يفرض LTR فيزيائياً،
        // وترتيب العربية يأتي من `layout.rowStyle` على الصفوف وحدها (بلا انعكاس مزدوج).
      }}
    >
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'center',
          // احترام النوتش وشريط النظام (النافذة ملء الشاشة فوق كل الطبقات)
          paddingTop: spacing[5] + insets.top,
          paddingBottom: spacing[5] + insets.bottom,
          paddingHorizontal: spacing[5],
          gap: spacing[3],
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* إطار ذهبي رقيق حول البطاقة — هوية Royal Emerald & Gold */}
        <View
          style={{
            backgroundColor: theme.card,
            borderWidth: borderWidth.default,
            borderColor: theme.gold,
            borderRadius: radius.modal,
            padding: spacing[5],
            gap: spacing[3],
          }}
        >
          <View
            style={[
              layout.rowStyle,
              { alignItems: 'center', justifyContent: 'center', paddingBottom: spacing[1] },
            ]}
          >
            <BrandLogo size={96} />
          </View>

          <Text
            style={[
              layout.textStyle,
              { color: theme.text, fontSize: 24, fontWeight: '900' },
            ]}
          >
            {t('firstRun.title')}
          </Text>
          <Text
            style={[
              layout.textStyle,
              { color: theme.muted, fontSize: 13, lineHeight: 21 },
            ]}
          >
            {t('firstRun.subtitle')}
          </Text>

          {/* خيارا اللغة: كل خيار هدف لمس ≥ 48dp، وإطار ذهبي عند الاختيار */}
          {LANGUAGE_CHOICES.map((choice) => {
            const active = locale === choice.value;
            const label = t(choice.nameKey);
            return (
              <Pressable
                key={choice.value}
                onPress={() => choose(choice.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active, disabled: saving }}
                accessibilityLabel={label}
                style={[
                  layout.rowStyle,
                  {
                    minHeight: touch.large,
                    alignItems: 'center',
                    gap: spacing[3],
                    paddingVertical: spacing[3] + 2,
                    paddingHorizontal: spacing[4],
                    borderRadius: radius.card,
                    borderWidth: borderWidth.selected,
                    // ذهبي عند الاختيار، وإطار الحقل القياسي (واضح في الفاتح) بلا اختيار
                    borderColor: active ? theme.gold : theme.cardBorder ?? theme.border,
                    backgroundColor: active ? theme.goldSoft : theme.cardAlt,
                    opacity: saving ? 0.7 : 1,
                  },
                ]}
              >
                {/* قرص الاختيار: نقطة ذهبية ممتلئة عند الاختيار */}
                <View
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: radius.pill,
                    borderWidth: 2,
                    borderColor: active ? theme.gold : theme.cardBorder ?? theme.border,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {active ? (
                    <View
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: radius.pill,
                        backgroundColor: theme.gold,
                      }}
                    />
                  ) : null}
                </View>

                <View style={{ flex: 1, gap: 3 }}>
                  <Text
                    style={[
                      layout.textStyle,
                      { color: theme.text, fontSize: 16, fontWeight: '900' },
                    ]}
                  >
                    {label}
                  </Text>
                  <Text
                    style={[
                      layout.textStyle,
                      { color: theme.muted, fontSize: 11.5, lineHeight: 18 },
                    ]}
                  >
                    {t(choice.noteKey)}
                  </Text>
                </View>
              </Pressable>
            );
          })}

          {/* سطران قصيران للثقة: يعمل بلا إنترنت + مشفّر بالكامل */}
          <View
            style={[
              layout.rowStyle,
              { alignItems: 'center', justifyContent: 'flex-start', gap: spacing[2] },
            ]}
          >
            <Text style={[layout.textStyle, { fontSize: 12.5 }]}>📴</Text>
            <Text
              style={[
                layout.textStyle,
                // flex: 1 حتى يلتفّ السطر الطويل داخل الصف بدل أن يفيض خارجه
                { color: theme.muted, fontSize: 11.5, lineHeight: 18, flex: 1 },
              ]}
            >
              {t('firstRun.offline')}
            </Text>
          </View>
          <View
            style={[
              layout.rowStyle,
              { alignItems: 'center', justifyContent: 'flex-start', gap: spacing[2] },
            ]}
          >
            <Text style={[layout.textStyle, { fontSize: 12.5 }]}>🔒</Text>
            <Text
              style={[
                layout.textStyle,
                { color: theme.muted, fontSize: 11.5, lineHeight: 18, flex: 1 },
              ]}
            >
              {t('firstRun.encrypted')}
            </Text>
          </View>

          {/* فشل الحفظ: تبقى النافذة ظاهرة والاختيار محفوظاً في الذاكرة،
              والزر يتحول إلى «إعادة المحاولة» — لا إغلاق يترك العلم false */}
          {saveFailed ? (
            <Text
              style={[
                layout.textStyle,
                { color: theme.expense, fontSize: 12, lineHeight: 19 },
              ]}
            >
              {t('errors.boundaryBody')}
            </Text>
          ) : null}

          {/* زر المتابعة: primary/onPrimary مع حدّ ذهبي رفيع (لا زر بلا خلفية أو حدود) */}
          <Pressable
            onPress={() => void confirm()}
            disabled={saving}
            accessibilityRole="button"
            accessibilityState={{ disabled: saving, busy: saving }}
            accessibilityLabel={saveFailed ? t('errors.retry') : t('firstRun.continue')}
            style={({ pressed }) => [
              layout.rowStyle,
              {
                minHeight: touch.comfortable,
                alignItems: 'center',
                justifyContent: 'center',
                gap: spacing[2],
                paddingHorizontal: spacing[4],
                borderRadius: radius.button,
                backgroundColor: theme.primary,
                borderWidth: borderWidth.selected,
                borderColor: theme.gold,
                opacity: saving ? 0.6 : pressed ? 0.85 : 1,
              },
            ]}
          >
            <Text
              style={[
                layout.textStyle,
                {
                  color: theme.onPrimary,
                  fontSize: 15.5,
                  fontWeight: '900',
                  // زر CTA: نصّه في وسط الزر في اللغتين — لا محاذاة جانب محذوف
                  textAlign: 'center',
                },
              ]}
            >
              {saveFailed ? t('errors.retry') : t('firstRun.continue')}
            </Text>
          </Pressable>

          <Text
            style={[
              layout.textStyle,
              { color: theme.muted, fontSize: 10.5, lineHeight: 17 },
            ]}
          >
            {t('firstRun.changeLater')}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}
