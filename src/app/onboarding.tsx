import { AppIcon } from '../components/AppIcon';
import React, { useEffect, useState } from 'react';
import { Platform, TextStyle, View } from 'react-native';
import { Text } from '../components/AppText';
import { useRouter } from 'expo-router';
import { AppKeyboardContainer } from '../components/AppKeyboardContainer';
import { tilePalette } from '../theme/design-tokens';
import { Btn, Card, Chip, Field, IconTile, Screen, useAppLayout, useTheme } from '../components/ui';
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

  const nextLabel = t('onboarding.next');
  /** تلميح لطيف عندما يترك المستخدم حقلي الاسم فارغين: ما الاسم الذي سيُستخدم */
  const bothNamesEmpty = userName.trim() === '' && spaceName.trim() === '';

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
        /**
         * 🔷 v4.0.0 / Phase 4A-4: الاسم الافتراضي عربي فصيح («حسابي الشخصي»)
         * بدل «User»، والمساحة الافتراضية «مصروف شخصي» بدل «Personal spending».
         * لا اسم لاتيني يظهر في واجهة عربية إذا ترك المستخدم الحقول فارغة.
         */
        if (!owner) owner = await createUser(wantedUser || t('users.defaultUserName'));
        else if (wantedUser) await renameUser(owner.id, wantedUser);
        const space = await createSpace(wantedSpace || t('users.defaultSpaceName'), owner.id);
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
        /*
         * 🔷 Phase 4B-8 — `flexGrow: 1` ضروري لتثبيت التذييل: بدونه يأخذ محتوى
         * `ScrollView` ارتفاعه الطبيعي فقط، فلا يجد `marginTop: 'auto'` مساحة
         * فراغ يدفع التذييل عبرها إلى أسفل الشاشة.
         */
        contentContainerStyle={{ padding: 18, gap: 14, flexGrow: 1 }}
        extraBottom={44}
      >
      {/*
        🔷 Phase 4B-8 — عمود واحد يملأ الشاشة: البطاقة في الأعلى ثم `flex: 1`
        ثم التذييل المثبَّت (`marginTop: 'auto'`)، فمؤشّر النقاط وسطر التذييل
        يبقيان في الموضع نفسه رأسياً في الخطوات الثلاث مهما اختلف طول المحتوى.
      */}
      <View style={{ flex: 1, gap: 14 }}>
        {/*
          الترويسة: الشعار في صفّ مركزي (rowStyle) والمحتوى تحته نصّ كامل العرض
          يأخذ محاذاته واتجاه كتابته من `useAppLayout()` وحده — يمين في العربية
          ويسار في الإنجليزية. لا `textAlign` صريح في الشاشة إطلاقاً.
        */}
        <View style={{ gap: 10, paddingVertical: 22 }}>
          <View style={[layout.rowStyle, { justifyContent: 'center' }]}>
            <BrandLogo size={64} />
          </View>
          <Text
            style={[
              dirText,
              // 🔷 4A-4: كل العناوين الرئيسية في الترحيب موسّطة (`textAlign: 'center'`)
              { color: theme.text, fontSize: layout.isRTL ? 26 : 23, fontWeight: '700', textAlign: 'center', width: '100%' },
            ]}
          >
            {step === 0 ? t('onboarding.welcome') : step === 1 ? t('onboarding.askName') : t('onboarding.ready')}
          </Text>
        </View>

        {step === 0 ? (
          <>
            <Card style={{ gap: 10 }}>
              <Text style={[{ color: theme.text, fontSize: 14.5, lineHeight: 24 }, dirText]}>
                {t('onboarding.intro')}
              </Text>
              {t('onboarding.features').split('\n').map((feature, index) => (
                <View key={index} style={[layout.rowStyle, { gap: 12, alignItems: 'center', minHeight: 52 }]}>
                  <IconTile name={(['wallet','shield-check','chart-column'] as const)[index]} />
                  <View style={{flex:1}}>
                    <Text style={[dirText,{color:theme.text,fontWeight:'600',fontSize:16}]}>{feature}</Text>
                    <Text style={[dirText,{color:theme.muted,fontSize:13,lineHeight:21}]}>
                      {t('onboarding.featureNotes').split('\n')[index]}
                    </Text>
                  </View>
                </View>
              ))}
              {/* 🔷 4A-4: زر التقدّم زمردي موحّد (#047857) بنصّ أبيض */}
              <Btn
                label={nextLabel}
                variant="emerald"
                onPress={() => setStep(1)}
              />
            </Card>

            {/*
              اختياري: تفعيل مجلد محفظتي بنقرة واحدة. التخطي متاح دائماً،
              وفشل التصريح لا يمنع إكمال الترحيب — يُطلب لاحقاً من الإعدادات.
              🔷 4A-4: بطاقة `SAF` لا معنى لها على الويب (لا نظام ملفات مصرَّح)،
              لذلك تُخفى تماماً عندما `Platform.OS === 'web'`.
            */}
            {Platform.OS === 'web' ? null : (
            <Card style={{ gap: 10 }}>
              <Text style={[{ color: theme.text, fontWeight: '800', fontSize: 14 }, dirText]}>
                {t('folder.onboardTitle')}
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
                    icon="folder-open"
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
            )}
          </>
        ) : null}

        {step === 1 ? (
          <Card form style={{ gap: 10 }}>
            {/* المستخدم = الحساب، والمساحة = محفظة معزولة داخله */}
            <Field
              label={t('onboarding.userLabel')}
              value={userName}
              onChangeText={setUserName}
              placeholder={t('onboarding.userPlaceholder')}
            />
            <Text style={[{ color: theme.muted, fontSize: 11.5 }, dirText]}>
              {t('onboarding.nameNote')}
            </Text>
            <Field
              label={t('onboarding.spaceLabel')}
              value={spaceName}
              onChangeText={setSpaceName}
              placeholder={t('onboarding.spacePlaceholder')}
            />
            {/*
              🔷 4A-4: عبارت «اكتب أي اسم أو اختر من المقترحات:» تحت حقل الإدخال
              وفوق أزرار المقترحات مباشرةً — لا فوق الحقل.
            */}
            <Text style={[{ color: theme.muted, fontSize: 11.5 }, dirText]}>
              {t('onboarding.spaceHint')}
            </Text>
            {/* اقتراحات جاهزة تملأ حقل المساحة بنقرة — أسرع من الكتابة على الهاتف */}
            {/*
              🔷 4B-2: المقترحات تبدأ من **يمين** الشاشة في العربية: `rowStyle`
              صفٌّ `row-reverse`، و`justifyContent: 'flex-start'` يثبّت البداية على
              أول المحور (يمين العربية) فلا تُدفع الأقراص إلى المنتصف أو اليسار.
            */}
            <View style={[layout.rowStyle, { flexWrap: 'wrap', gap: 8, justifyContent: 'flex-start' }]}>
              {QUICK_NAMES.map((key) => {
                const hint = t(key);
                return (
                  <Chip
                    key={key}
                    label={hint}
                    /*
                     * `nowrap` يمنع كسر «مكتب / متجر» على سطرين داخل القرص نفسه
                     * (كانت الكلمة تُقطع بقوس مقلوب المنظر على عرض 390px).
                     */
                    nowrap
                    active={spaceName.trim() === hint}
                    onPress={() => setSpaceName(hint)}
                  />
                );
              })}
            </View>
            {/*
              🔷 4B-2: تلميح الاسم الافتراضي — إن تُرك الحقلان فارغين لا يظهر اسم
              لاتيني أو «User»، بل «حسابي الشخصي» و«مصروف شخصي» (المفاتيح
              `users.defaultUserName`/`users.defaultSpaceName`). النص هادئ لا خطأ.
            */}
            {bothNamesEmpty ? (
              <Text style={[{ color: theme.muted, fontSize: 11.5, lineHeight: 19 }, dirText]}>
                {t('onboarding.defaultsNote')}
              </Text>
            ) : null}
            <View style={[layout.rowStyle, { gap: 8 }]}>
              <Btn label={t('common.back')} variant="soft" style={{ flex: 1 }} onPress={() => setStep(0)} />
              <Btn
                label={nextLabel}
                variant="emerald"
                style={{ flex: 1 }}
                onPress={() => setStep(2)}
              />
            </View>
          </Card>
        ) : null}

        {step === 2 ? (
          <Card style={{ gap: 10 }}>
            <View style={{ alignSelf: 'center' }}><AppIcon name="circle-check" size={42} color={theme.primary} /></View>
            <Text style={[{ color: theme.text, fontSize: 14.5, lineHeight: 24 }, dirText]}>
              {t('onboarding.firstStep')}
            </Text>
            <Text style={[{ color: theme.muted, fontSize: 12.5 }, dirText]}>
              {t('onboarding.firstTx')}
            </Text>
            {/*
              🔷 4B-2: زر «رجوع» هادئ بجانب «ابدأ الآن» في الخطوة الثالثة — كان
              الرجوع ممكناً من الخطوة الثانية فقط، فالخطوة الأخيرة طريق مسدود
              لمن يريد مراجعة اسمه قبل الإنهاء.
            */}
            <View style={[layout.rowStyle, { gap: 8 }]}>
              <Btn
                label={t('onboarding.back')}
                variant="ghost"
                style={{ flex: 1 }}
                onPress={() => setStep(1)}
              />
              <Btn
                label={t('onboarding.start')}
                variant="emerald"
                style={{ flex: 2 }}
                onPress={() => void finish()}
              />
            </View>
          </Card>
        ) : null}

        {/*
          🔷 Phase 4B-8 — التذييل المثبَّت: `marginTop: 'auto'` يدفعه إلى أسفل
          الشاشة دائماً، و`alignItems: 'center'` يجعل النقاط وسطر التذييل على
          محور واحد في الخطوات الثلاث (كانا يتحرّكان عمودياً حسب طول البطاقة).
        */}
        <View
          style={{
            marginTop: 'auto',
            alignItems: 'center',
            gap: 8,
            paddingTop: 12,
            width: '100%',
          }}
        >
          {/* مؤشّر الخطوات: صفّ من العقد (rowStyle) لا من اتجاه المنصّة */}
          <View
            style={[
              layout.rowStyle,
              { justifyContent: 'center', gap: 7, paddingVertical: 6 },
            ]}
          >
            {[0, 1, 2].map((i) => (
              <View
                key={i}
                style={{
                  width: i === step ? 32 : 14,
                  height: 5,
                  borderRadius: 999,
                  backgroundColor: i === step ? theme.primary : tilePalette[theme.name].control,
                }}
              />
            ))}
          </View>

          <Text
            style={[
              dirText,
              { color: theme.muted, fontSize: 10.5, textAlign: 'center', alignSelf: 'center' },
            ]}
          >
            {t('onboarding.footer').replace('100%', '\u2066100%\u2069')}
          </Text>
        </View>
      </View>
      </AppKeyboardContainer>
    </Screen>
  );
}
