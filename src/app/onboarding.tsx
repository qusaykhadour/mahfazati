import React, { useEffect, useState } from 'react';
import { Text, TextStyle, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppKeyboardContainer } from '../components/AppKeyboardContainer';
import { Btn, Card, Chip, Field, Screen, useAppLayout, useTheme } from '../components/ui';
import { BrandLogo } from '../components/BrandLogo';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { initFolder, requestFolderPermission } from '../lib/mahfazati-folder';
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
  const layout = useAppLayout();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [userName, setUserName] = useState(db.settings.userName ?? '');
  const [spaceName, setSpaceName] = useState('');

  /**
   * اتجاه النص من `useAppLayout()` حصراً — لا كتابة صريحة لـ rtl/ltr في الشاشة،
   * ولا textAlign يمين/يسار ثابت. يُستخدم كطبقة مشتركة فوق أنماط كل نص.
   * (نفس العقد في كل الشاشات: `textStyle` لكل نص، `rowStyle` لكل صف.)
   */
  const dirText: TextStyle = layout.textStyle;

  /**
   * v3.8.1: سهم «التالي» مرتبط صراحةً بـ `isRTL` — كان المحرف `‹` مدفوناً في نص
   * الترجمة نفسه متطابقاً في اللغتين، فيبدو السهم معكوساً في الإنجليزية.
   * الآن: `›` يشير لليمين في LTR و`‹` يشير لليسار في RTL.
   */
  const nextArrow = layout.isRTL ? ' ‹' : ' ›';

  /* ================= مجلد محفظتي (اختياري تماماً) ================= */
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderGranted, setFolderGranted] = useState(false);
  const [folderMsg, setFolderMsg] = useState('');

  // إن كان المجلد مصرَّحاً مسبقاً (ترحيل أو إعادة تشغيل) نعرضه مكتملاً بلا زر
  useEffect(() => {
    initFolder()
      .then((perm) => {
        if (perm) setFolderGranted(true);
      })
      .catch(() => {});
  }, []);

  /** تفعيل مجلد محفظتي بنقرة واحدة — لا يمنع إكمال الترحيب مهما فشل */
  const enableFolder = async () => {
    if (folderBusy) return;
    setFolderBusy(true);
    setFolderMsg('');
    try {
      const perm = await requestFolderPermission();
      if (perm) setFolderGranted(true);
      else setFolderMsg(t('folder.missing'));
    } catch {
      setFolderMsg(t('folder.missing'));
    } finally {
      setFolderBusy(false);
    }
  };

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
    // `await` بقصد: لا مغادرة للترحيب قبل أن يُطبَّق علم `welcomed` في المخزن
    // (نفس عقد الحفظ في نافذة اللغة الأولى: كتابة ثم انتقال، لا العكس).
    /**
     * 🔒 v3.9.3 — لا نكتب `userName: undefined` أبداً.
     *
     * العطل الميداني (لقطة ar-tablet-dark 15/59/80/215): بعد إدخال «QA User» ظلّ
     * الاسم «User 1» في الرئيسية والمساحات. السبب: تمرير `undefined` إلى
     * `updateSettings` يحذف الحقل عند الحفظ (JSON يُسقط المفاتيح غير المعرَّفة)،
     * فيرجع العرض إلى الاسم الافتراضي. الآن: نكتب الاسم فقط إن كان غير فارغ،
     * وإلا نُبقي المحفوظ كما هو (لا حذف ولا كتابة فوق اسم قائم).
     */
    const settingsPatch: { welcomed: true; userName?: string } = { welcomed: true };
    if (wantedUser) settingsPatch.userName = wantedUser;
    await updateSettings(settingsPatch);
    router.replace('/');
  };

  return (
    <Screen scroll={false} padded={false}>
      {/*
        بديل ScrollView: يرفع المحتوى فوق لوحة المفاتيح حتى لا يختفي حقل
        الاسم خلفها. الحشو والاتجاه هنا فقط، والحقول تعتمد `dirText`.
      */}
      <AppKeyboardContainer
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 18, gap: 14 }}
        extraBottom={44}
      >
        {/*
          الترويسة: الشعار في صفّ مركزي (rowStyle) والمحتوى تحته نصّ كامل العرض
          يأخذ محاذاته واتجاه كتابته من `useAppLayout()` وحده — يمين في العربية
          ويسار في الإنجليزية. لا `textAlign` صريح في الشاشة إطلاقاً.
        */}
        <View style={{ gap: 10, paddingVertical: 22 }}>
          <View style={[layout.rowStyle, { justifyContent: 'center' }]}>
            <BrandLogo size={74} />
          </View>
          <Text style={[dirText, { color: theme.text, fontSize: 26, fontWeight: '900' }]}>
            {step === 0 ? t('onboarding.welcome') : step === 1 ? t('onboarding.askName') : t('onboarding.ready')}
          </Text>
        </View>

        {step === 0 ? (
          <>
            <Card style={{ gap: 10 }}>
              <Text style={[{ color: theme.text, fontSize: 14.5, lineHeight: 24 }, dirText]}>
                {t('onboarding.intro')}
              </Text>
              <Text style={[{ color: theme.muted, fontSize: 12.5, lineHeight: 22 }, dirText]}>
                {t('onboarding.features')}
              </Text>
              <Btn label={`${t('onboarding.next')}${nextArrow}`} onPress={() => setStep(1)} />
            </Card>

            {/*
              اختياري: تفعيل مجلد محفظتي بنقرة واحدة. التخطي متاح دائماً،
              وفشل التصريح لا يمنع إكمال الترحيب — يُطلب لاحقاً من الإعدادات.
            */}
            <Card style={{ gap: 10 }}>
              <Text style={[{ color: theme.text, fontWeight: '800', fontSize: 14 }, dirText]}>
                📁 {t('folder.onboardTitle')}
              </Text>
              <Text style={[{ color: theme.muted, fontSize: 11.5, lineHeight: 20 }, dirText]}>
                {t('folder.onboardBody')}
              </Text>
              {folderGranted ? (
                <Text style={[{ color: theme.primary, fontWeight: '800', fontSize: 12.5 }, dirText]}>
                  {t('folder.onboardDone')}
                </Text>
              ) : (
                <>
                  <Btn
                    label={t('folder.onboardEnable')}
                    icon="📁"
                    variant="soft"
                    disabled={folderBusy}
                    onPress={() => void enableFolder()}
                  />
                  {folderMsg ? (
                    <Text style={[{ color: theme.expense, fontSize: 11.5 }, dirText]}>{folderMsg}</Text>
                  ) : null}
                  <Btn
                    label={t('folder.onboardSkip')}
                    variant="ghost"
                    small
                    onPress={() => setStep(1)}
                  />
                </>
              )}
            </Card>
          </>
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
            <Text style={[{ color: theme.muted, fontSize: 11.5 }, dirText]}>
              {t('onboarding.spaceHint')}
            </Text>
            <Field
              label={t('onboarding.spaceLabel')}
              value={spaceName}
              onChangeText={setSpaceName}
              placeholder={t('onboarding.spacePlaceholder')}
            />
            <Text style={[{ color: theme.muted, fontSize: 11.5 }, dirText]}>
              {t('onboarding.nameNote')}
            </Text>
            {/* اقتراحات جاهزة تملأ حقل المساحة بنقرة — أسرع من الكتابة على الهاتف */}
            <View style={[layout.rowStyle, { flexWrap: 'wrap', gap: 8 }]}>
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
            <View style={[layout.rowStyle, { gap: 8 }]}>
              <Btn label={t('common.back')} variant="soft" style={{ flex: 1 }} onPress={() => setStep(0)} />
              <Btn label={`${t('onboarding.next')}${nextArrow}`} style={{ flex: 1 }} onPress={() => setStep(2)} />
            </View>
          </Card>
        ) : null}

        {step === 2 ? (
          <Card style={{ gap: 10 }}>
            <Text style={[{ color: theme.text, fontSize: 14.5, lineHeight: 24 }, dirText]}>
              {t('onboarding.firstStep')}
            </Text>
            <Text style={[{ color: theme.muted, fontSize: 12.5 }, dirText]}>
              {t('onboarding.firstTx')}
            </Text>
            <Btn label={t('onboarding.start')} onPress={() => void finish()} />
          </Card>
        ) : null}

        {/* مؤشّر الخطوات: صفّ من العقد (rowStyle) لا من اتجاه المنصّة */}
        <View
          style={[
            layout.rowStyle,
            { justifyContent: 'center', gap: 6, paddingVertical: 10 },
          ]}
        >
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

        <Text style={[dirText, { color: theme.muted, fontSize: 10.5 }]}>
          {t('onboarding.footer')}
        </Text>
      </AppKeyboardContainer>
    </Screen>
  );
}
