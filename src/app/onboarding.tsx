import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useDir } from '../components/rtl';
import { useRouter } from 'expo-router';
import { Btn, Card, Chip, Field, Screen, useTheme } from '../components/ui';
import { Logo } from '../components/Logo';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import {
  createSpace,
  createUser,
  ensureUserLayer,
  getActiveProfileId,
  getActiveUser,
  listProfiles,
  renameSpace,
  renameUser,
} from '../lib/profiles';

/** اقتراحات سريعة لاسم المساحة الأولى — تُملأ بالضغط على الشريحة */
const QUICK_NAMES = [
  'onboarding.quickPersonal',
  'onboarding.quickHome',
  'onboarding.quickWork',
  'onboarding.quickStore',
] as const;

/**
 * شاشة الترحيب الأولى — تظهر مرة واحدة فقط.
 * تسأل عن اسم المستخدم (الحساب) واسم أول مساحة له، فتصبح البنية جاهزة:
 * مستخدم واحد ← مساحة واحدة معزولة، والبيانات تبقى محلية على الجهاز.
 */
export default function OnboardingScreen() {
  const { db, updateSettings, switchProfile } = useStore();
  const { t } = useI18n();
  const theme = useTheme();
  const { align: alignText, row: dirRow } = useDir();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [userName, setUserName] = useState(db.settings.userName ?? '');
  const [spaceName, setSpaceName] = useState('');

  /**
   * إنهاء الترحيب:
   *  - إن وُجدت مساحة نشِطة (ترحيل قديم أو إعادة تشغيل): نُعيد تسمية مستخدمها ومساحتها.
   *  - إن لم توجد أي مساحة: نُنشئ مستخدماً (عند الحاجة) وأول مساحة له ثم نفعّلها.
   * كل شيء داخل try: فشل التسمية لا يمنع الدخول للرئيسية أبداً.
   */
  const finish = async () => {
    const wantedUser = userName.trim();
    const wantedSpace = spaceName.trim();
    try {
      const users = await ensureUserLayer();
      const [activeUser, activeId] = await Promise.all([getActiveUser(), getActiveProfileId()]);
      const activeSpace = activeId
        ? ((await listProfiles()).find((space) => space.id === activeId) ?? null)
        : null;

      if (activeSpace) {
        // مسار قائم: نُعيد التسمية فقط — لا مساحة ولا بيانات تُنشأ من جديد
        if (activeUser && wantedUser) await renameUser(activeUser.id, wantedUser);
        if (wantedSpace) await renameSpace(activeSpace.id, wantedSpace);
      } else {
        let owner = activeUser ?? users[0] ?? null;
        if (!owner) owner = await createUser(wantedUser || 'User');
        else if (wantedUser) await renameUser(owner.id, wantedUser);
        const space = await createSpace(wantedSpace || t('onboarding.quickPersonal'), owner.id);
        await switchProfile(space.id);
      }
    } catch {
      // تجاهل بهدوء: التسمية تُعاد من شاشة المساحات لاحقاً
    }
    updateSettings({ welcomed: true, userName: wantedUser || undefined });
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
          {/* المستخدم = الحساب، والمساحة = محفظة معزولة داخله */}
          <Field
            label={t('onboarding.userLabel')}
            value={userName}
            onChangeText={setUserName}
            placeholder={t('onboarding.userPlaceholder')}
          />
          {/* تلميح فوق حقل المساحة: الاسم حر، والمقترحات اختيارية */}
          <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
            {t('onboarding.spaceHint')}
          </Text>
          <Field
            label={t('onboarding.spaceLabel')}
            value={spaceName}
            onChangeText={setSpaceName}
            placeholder={t('onboarding.spacePlaceholder')}
          />
          <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
            {t('onboarding.nameNote')}
          </Text>
          {/* اقتراحات جاهزة تملأ حقل المساحة بنقرة — أسرع من الكتابة على الهاتف */}
          <View style={{ flexDirection: dirRow, flexWrap: 'wrap', gap: 8 }}>
            {QUICK_NAMES.map((key) => {
              const hint = t(key);
              return (
                <Chip
                  key={key}
                  label={hint}
                  active={spaceName.trim() === hint}
                  onPress={() => setSpaceName(hint)}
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
