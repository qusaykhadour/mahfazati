import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useDir } from '../components/rtl';
import { useRouter } from 'expo-router';
import { Btn, Card, Chip, Field, Screen, useTheme } from '../components/ui';
import { Logo } from '../components/Logo';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { renameProfile, getActiveProfileId } from '../lib/profiles';

/** اقتراحات سريعة لاسم المساحة الأولى — تُملأ بالضغط على الشريحة */
const QUICK_NAMES = ['onboarding.quickPersonal', 'onboarding.quickHome', 'onboarding.quickWork'] as const;

/** شاشة الترحيب الأولى — تظهر مرة واحدة فقط (٣ خطوات سريعة) */
export default function OnboardingScreen() {
  const { db, updateSettings } = useStore();
  const { t, isRTL } = useI18n();
  const theme = useTheme();
  const { align: alignText, row: dirRow } = useDir();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(db.settings.userName ?? '');

  /**
   * إنهاء الترحيب: الاسم هنا صار اسم «المساحة» الأولى، فيُكتب على الشخصية
   * النشِطة إن وُجدت (أفضل جهد — لا نُعلّق المستخدم إن فشل التسمية).
   */
  const finish = async () => {
    const spaceName = name.trim();
    updateSettings({ welcomed: true, userName: spaceName || undefined });
    if (spaceName) {
      try {
        const activeId = await getActiveProfileId();
        if (activeId) await renameProfile(activeId, spaceName);
      } catch {
        // تجاهل بهدوء: التسمية تُعاد من شاشة المساحات لاحقاً
      }
    }
    router.replace('/');
  };

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 10, paddingVertical: 22 }}>
        <Logo size={74} />
        <Text style={{ color: theme.text, fontSize: 26, fontWeight: '900', textAlign: 'center' }}>
          {step === 0 ? t('onboarding.welcome') : step === 1 ? t('onboarding.askName') : t('onboarding.ready')}
        </Text>
      </View>

      {step === 0 ? (
        <Card style={{ gap: 10 }}>
          <Text style={{ color: theme.text, fontSize: 14.5, textAlign: alignText, lineHeight: 24 }}>
            {t('onboarding.intro')}
          </Text>
          <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: alignText, lineHeight: 22 }}>
            {t('onboarding.features')}
          </Text>
          <Btn label={t('onboarding.next')} onPress={() => setStep(1)} />
        </Card>
      ) : null}

      {step === 1 ? (
        <Card style={{ gap: 10 }}>
          <Field
            label={t('onboarding.nameLabel')}
            value={name}
            onChangeText={setName}
            placeholder={t('onboarding.namePlaceholder')}
          />
          <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
            {t('onboarding.nameNote')}
          </Text>
          {/* اقتراحات جاهزة تملأ الحقل بنقرة — أسرع من الكتابة على الهاتف */}
          <View style={{ flexDirection: dirRow, flexWrap: 'wrap', gap: 8 }}>
            {QUICK_NAMES.map((key) => {
              const hint = t(key);
              return (
                <Chip
                  key={key}
                  label={hint}
                  active={name.trim() === hint}
                  onPress={() => setName(hint)}
                />
              );
            })}
          </View>
          <View style={{ flexDirection: dirRow, gap: 8 }}>
            <Btn label={t('common.back')} variant="soft" style={{ flex: 1 }} onPress={() => setStep(0)} />
            <Btn label={t('onboarding.next')} style={{ flex: 1 }} onPress={() => setStep(2)} />
          </View>
        </Card>
      ) : null}

      {step === 2 ? (
        <Card style={{ gap: 10 }}>
          <Text style={{ color: theme.text, fontSize: 14.5, textAlign: alignText, lineHeight: 24 }}>
            {t('onboarding.firstStep')}
          </Text>
          <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: alignText }}>
            {t('onboarding.firstTx')}
          </Text>
          <Btn label={t('onboarding.start')} onPress={() => void finish()} />
        </Card>
      ) : null}

      <View style={{ flexDirection: dirRow, justifyContent: 'center', gap: 6, paddingVertical: 10 }}>
        {[0, 1, 2].map((i) => (
          <View
            key={i}
            style={{
              width: i === step ? 22 : 8,
              height: 8,
              borderRadius: 999,
              backgroundColor: i === step ? theme.primary : theme.cardAlt,
            }}
          />
        ))}
      </View>

      <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: 'center' }}>
        {t('onboarding.footer')}
      </Text>
    </Screen>
  );
}
