import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandLogo } from './BrandLogo';
import { useAppLayout, useTheme } from './ui';
import { useI18n, type Locale } from '../lib/i18n';
import { useStore } from '../lib/store';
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
 *  - `updateSettings({ hasChosenLanguage: true })` → يُحفظ مع بقية الإعدادات في
 *    المخزون المشفّر عبر `saveDB`، فلا تظهر النافذة مرة ثانية أبداً.
 */
export function LanguageFirstRunModal({ onDone }: { onDone: () => void }) {
  const theme = useTheme();
  const layout = useAppLayout();
  const { t, locale, setLocale } = useI18n();
  const { updateSettings } = useStore();
  // النافذة ملء الشاشة فوق كل شيء: نحترم النوتش وشريط النظام بأنفسنا
  const insets = useSafeAreaInsets();
  /** يمنع نقرتين متتاليتين على «متابعة» (حفظان متزامنان) */
  const [saving, setSaving] = useState(false);

  const choose = useCallback(
    (next: Locale) => {
      if (saving || next === locale) return;
      // تطبيق فوري: النافذة (وكل التطبيق تحتها) يتبع اللغة المختارة من هذه اللحظة
      setLocale(next);
    },
    [locale, saving, setLocale]
  );

  const confirm = useCallback(() => {
    if (saving) return;
    setSaving(true);
    // مثبّتة صراحةً حتى لو ضغط «متابعة» بلا تغيير (الافتراضي العربية)
    setLocale(locale);
    updateSettings({ hasChosenLanguage: true });
    onDone();
  }, [locale, onDone, saving, setLocale, updateSettings]);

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
        direction: layout.dir,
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
              { color: theme.text, fontSize: 24, fontWeight: '900', textAlign: 'center' },
            ]}
          >
            {t('firstRun.title')}
          </Text>
          <Text
            style={[
              layout.textStyle,
              { color: theme.muted, fontSize: 13, lineHeight: 21, textAlign: 'center' },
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
                accessibilityState={{ selected: active }}
                accessibilityLabel={label}
                style={{
                  minHeight: touch.large,
                  ...layout.rowStyle,
                  alignItems: 'center',
                  gap: spacing[3],
                  paddingVertical: spacing[3] + 2,
                  paddingHorizontal: spacing[4],
                  borderRadius: radius.card,
                  borderWidth: borderWidth.selected,
                  // ذهبي عند الاختيار، وإطار الحقل القياسي (واضح في الفاتح) بلا اختيار
                  borderColor: active ? theme.gold : theme.cardBorder ?? theme.border,
                  backgroundColor: active ? theme.goldSoft : theme.cardAlt,
                }}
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

          {/* زر المتابعة: primary/onPrimary مع حدّ ذهبي رفيع (لا زر بلا خلفية أو حدود) */}
          <Pressable
            onPress={confirm}
            disabled={saving}
            accessibilityRole="button"
            accessibilityLabel={t('firstRun.continue')}
            style={({ pressed }) => ({
              minHeight: touch.comfortable,
              ...layout.rowStyle,
              alignItems: 'center',
              justifyContent: 'center',
              gap: spacing[2],
              paddingHorizontal: spacing[4],
              borderRadius: radius.button,
              backgroundColor: theme.primary,
              borderWidth: borderWidth.selected,
              borderColor: theme.gold,
              opacity: saving ? 0.6 : pressed ? 0.85 : 1,
            })}
          >
            <Text
              style={[
                layout.textStyle,
                { color: theme.onPrimary, fontSize: 15.5, fontWeight: '900', textAlign: 'center' },
              ]}
            >
              {t('firstRun.continue')}
            </Text>
          </Pressable>

          <Text
            style={[
              layout.textStyle,
              { color: theme.muted, fontSize: 10.5, lineHeight: 17, textAlign: 'center' },
            ]}
          >
            {t('firstRun.changeLater')}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}
