import { KeyboardActions } from '../components/KeyboardScrollView';
import { KeyboardAwareModal } from '../components/KeyboardAwareModal';
import { AppIcon } from '../components/AppIcon';
import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, useWindowDimensions, View } from 'react-native';
import { Text } from '../components/AppText';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../lib/store';
import { Btn, Card, Field, IconTile, useAppLayout, useTheme } from '../components/ui';
import { AppKeyboardContainer } from '../components/AppKeyboardContainer';
import { useI18n } from '../lib/i18n';
import { getContentMaxWidth } from '../theme/design-tokens';
import { requestConfirm, requestNotice } from '../lib/confirm-queue';
import { localizeLegacyName } from '../lib/default-names';
import { planSpaceDelete } from '../lib/space-delete';
import {
  createSpace,
  getActiveProfileId,
  getActiveUser,
  logoutToUserGate,
  renameSpace,
  spacesOfUser,
  type ProfileMeta,
  type UserMeta,
} from '../lib/profiles';

/**
 * 🕒 لا عدّاد ولا دخول تلقائي في هذه الشاشة (v3.7.2):
 * شاشة تبديل المساحات صارت **يدوية بحتة** — لا مؤقّت ولا انتقال مفاجئ.
 * الإقلاع لم يعد يوجّه إليها إطلاقاً (`bootTarget` لا يعيد `'/profiles'`)؛
 * الدخول التلقائي الفوري/الصامت يعيش في `boot.ts` (`autoEntryPlan`) وبوابة
 * المستخدمين `UserGate`، وهذه الشاشة تُفتح من داخل التطبيق بقرار المستخدم فقط.
 */

/**
 * غلاف الشاشة: حشوة أعلى آمنة + تمرير يرفع الحقول فوق لوحة المفاتيح.
 * نستعمل `KeyboardAwareScrollView` (مساحة سفلية إضافية فوق ارتفاع اللوحة + تمرير
 * تلقائي للحقل المركَّز) كي لا يُغطّى حقل الإضافة/التسمية على أندرويد ولا iOS.
 */
function Shell({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const contentMaxWidth = getContentMaxWidth(width);
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top }}>
      <AppKeyboardContainer
        contentContainerStyle={{ padding: 18, alignItems: 'center' }}
        extraBottom={130}
      >
        {/* حدّ عرض المحتوى على التابلت (0 = بلا سقف على الهاتف) */}
        <View
          style={{
            width: '100%',
            maxWidth: contentMaxWidth > 0 ? contentMaxWidth : undefined,
            gap: 14,
          }}
        >
          {children}
        </View>
      </AppKeyboardContainer>
    </View>
  );
}

/**
 * مدير مساحات المستخدم الحالي فقط:
 *  - لا تُعرض هنا مساحات أي مستخدم آخر ولا أسماء المستخدمين الآخرين إطلاقاً
 *    (تبديل المستخدم يجري من بوابة الإقلاع بعد تسجيل الخروج).
 *  - فتح مساحة = `switchProfile` (إن لم تكن هي النشِطة) ثم `router.replace('/')` فوراً،
 *    فلا رجوع لهذه الشاشة ولا حلقة تنقّل. القفل — إن كان لتلك المساحة — تتولاه بوابة القفل.
 *  - **بلا عدّاد:** لا مؤقّت ولا انتقال تلقائي خارج الشاشة. كل فتح مساحة أو إضافة
 *    أو إعادة تسمية أو حذف يجري بنقرة صريحة من المستخدم (`v3.7.2` أزال العدّاد
 *    المرئي تماماً: لا شاشة انتظار عند الإقلاع ولا عند فتح هذه الشاشة).
 *  - حذف المساحة ممنوع عند بقاء مساحة واحدة فقط: الزر معطّل + نص `spaces.oneLeft`،
 *    فلا يبقى مستخدم بلا أي مساحة ولا تُحذف بياناته الأخيرة.
 *  - زر تسجيل الخروج يرفع علم البوابة (بلا حذف أي بيانات) ويعود للرئيسية،
 *    فتظهر بوابة اختيار المستخدم فوراً.
 */
export default function ProfilesRoute() {
  return <Redirect href="/" />;
}

// Retain the former management screen off the route for legacy compatibility.
// Retain the legacy view for backward source compatibility. Only the redirect is mounted.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function SpacesScreen() {
  const { isRTL, rowStyle, textStyle } = useAppLayout();
  const alignText = textStyle.textAlign;
  const writingDir = textStyle.writingDirection;
  const { t, locale } = useI18n();
  const theme = useTheme();
  /**
   * 🗑️ v4.0.0 / Phase 4B-8 — الحذف يمرّ عبر `deleteSpaceAtomic` في المتجر
   * (انتقال حالة ذرّي واحد) لا عبر تبديلٍ ثم حذفٍ ثم إعادة تحميل في الشاشة.
   */
  const { switchProfile, updateSettings, deleteSpaceAtomic } = useStore();

  const [user, setUser] = useState<UserMeta | null>(null);
  const [spaces, setSpaces] = useState<ProfileMeta[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // نماذج الكتابة: إضافة مساحة وإعادة التسمية
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  // يمنع تبديلين متتاليين (نقر مزدوج) أثناء قراءة/كتابة المخزون
  const busyRef = useRef(false);

  const refresh = useCallback(async () => {
    const [activeUser, activeId] = await Promise.all([getActiveUser(), getActiveProfileId()]);
    const list = activeUser ? await spacesOfUser(activeUser.id) : [];
    return { activeUser, activeId, list };
  }, []);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void (async () => {
        try {
          const data = await refresh();
          if (!alive) return;
          setUser(data.activeUser);
          setActiveProfileId(data.activeId);
          setSpaces(data.list);
        } catch {
          // فشل القراءة لا يعلّق الشاشة: تبقى القائمة كما هي
        } finally {
          if (alive) setLoading(false);
        }
      })();
      return () => {
        alive = false;
      };
    }, [refresh])
  );

  /** إعادة قراءة الحالة بعد أي إضافة/تسمية/حذف */
  const reload = async () => {
    try {
      const data = await refresh();
      setUser(data.activeUser);
      setActiveProfileId(data.activeId);
      setSpaces(data.list);
    } catch {
      // تجاهل: الشاشة تُحدَّث عند العودة
    }
  };

  /** فتح مساحة: تبديل إن لزم ثم الرئيسية — بلا أي شاشة وسيطة */
  const enterSpace = useCallback(
    async (space: ProfileMeta) => {
      if (busyRef.current) return;
      busyRef.current = true;
      try {
        // المساحة النشِطة نفسها: لا داعي لإعادة تحميل قاعدة البيانات
        if (space.id !== activeProfileId) await switchProfile(space.id);
        router.replace('/');
      } catch (error) {
        void requestNotice(t('profiles.switchFailed'), { title: t('spaces.title'), icon: '⚠️' });
        console.warn('space switch failed:', error);
      } finally {
        busyRef.current = false;
      }
    },
    [activeProfileId, switchProfile, t]
  );

  /** إضافة مساحة للمستخدم الحالي والانتقال إليها مباشرة */
  const addSpace = async () => {
    const name = newName.trim();
    if (!user) return;
    try {
      // 🔷 4A-4: المساحة الافتراضية عربية فصيحة («مصروف شخصي») لا «Personal spending»
      const space = await createSpace(name || t('users.defaultSpaceName'), user.id);
      try {
        await switchProfile(space.id);
        // مساحة جديدة بلا ترحيب: نعلّمها كمُرحَّب بها كي لا تعود شاشة الترحيب
        updateSettings({ welcomed: true });
      } catch {
        // فشل التبديل لا يُفشل الإنشاء — تبقى المساحة في القائمة
      }
      setAdding(false);
      setNewName('');
      router.replace('/');
    } catch (error) {
      void requestNotice(t('profiles.switchFailed'), { title: t('spaces.title'), icon: '⚠️' });
      console.warn('space creation failed:', error);
    }
  };

  /** حفظ إعادة تسمية المساحة */
  const commitRename = async () => {
    if (!editingId) return;
    const name = editName.trim();
    if (!name) {
      setEditingId(null);
      setEditName('');
      return;
    }
    try {
      await renameSpace(editingId, name);
      setEditingId(null);
      setEditName('');
      await reload();
    } catch (error) {
      void requestNotice(t('profiles.switchFailed'), { title: t('common.save'), icon: '⚠️' });
      console.warn('rename failed:', error);
    }
  };

  /**
   * حذف مساحة (لا يُسمح إلا عند وجود مساحتين فأكثر):
   * إن كانت هي النشِطة نبدّل أولاً إلى مساحة أخرى، ثم يمحو `deleteSpace`
   * فهرسها وكل مفاتيح بياناتها.
   */
  const performDelete = async (space: ProfileMeta) => {
    try {
      /**
       * 🔒 قرار واحد قبل أي كتابة، ثم انتقال ذرّي واحد في المتجر.
       *
       * `planSpaceDelete` تحسب: من يبقى؟ ومن يصبح نشِطاً؟ وهل يبقى المستخدم داخل
       * التطبيق؟ و`deleteSpaceAtomic` تنفّذ الحذف وتنشر `activeProfileId`
       * و`profiles` و`welcomed: true` **دفعة واحدة**، فلا لحظة وسطى يقرأ فيها
       * أحدٌ مخزوناً افتراضياً فيقفز إلى `/onboarding` (العطل الميداني).
       */
      const plan = planSpaceDelete(spaces, activeProfileId, space.id);
      if (plan.nextActiveId === null) return; // المساحة الوحيدة لا تُحذف
      await deleteSpaceAtomic(space.id);
      const after = await refresh();
      setUser(after.activeUser);
      setActiveProfileId(after.activeId);
      setSpaces(after.list);
      /**
       * التوجيه إلى الترحيب **فقط** عندما تنتهي المساحات فعلياً — وبعد اكتمال
       * التحميل داخل المتجر (`bootReady` صار `true` في نهاية `deleteSpaceAtomic`).
       */
      if (after.list.length === 0) router.replace('/onboarding');
    } catch (error) {
      void requestNotice(t('profiles.switchFailed'), { title: t('spaces.title'), icon: '⚠️' });
      console.warn('space deletion failed:', error);
    }
  };

  /**
   * 🪟 v3.9.1: تأكيد حذف المساحة في ThemedConfirmDialog بهوية التطبيق (لا نافذة
   * نظام سوداء). الزر تحذيري، والإغلاق الخارجي = إلغاء، والحذف لا يقع إلا بالتأكيد.
   */
  const confirmDelete = (space: ProfileMeta) => {
    if (spaces.length <= 1) return; // لا حذف للمساحة الأخيرة
    void requestConfirm({
      title: t('spaces.title'),
      message: t('spaces.deleteConfirm', { name: localizeLegacyName(space.name, locale) }),
      confirmLabel: t('spaces.delete'),
      cancelLabel: t('common.cancel'),
      danger: true,
      icon: '🗑️',
    }).then((ok) => {
      if (ok) void performDelete(space);
    });
  };

  /**
   * تسجيل الخروج: يرفع علم البوابة فقط (لا حذف بيانات) ثم الرئيسية.
   * بوابة القفل تشترك داخلياً في هذا الحدث فتظهر بوابة المستخدمين فوراً.
   */
  const signOut = async () => {
    try {
      await logoutToUserGate();
    } catch {
      // حتى لو فشل الحفظ: القفل/البوابة يتصرّفان حسب الحالة المتاحة
    }
    router.replace('/');
  };

  /** فتح نموذج الإضافة */
  const startAdd = () => {
    setAdding(true);
    setEditingId(null);
    setEditName('');
    setNewName('');
  };

  /** فتح نموذج التسمية */
  const startRename = (space: ProfileMeta) => {
    setEditingId(space.id);
    setEditName(space.name);
    setAdding(false);
    setNewName('');
  };

  if (loading) {
    return (
      <Shell>
        <View style={{ paddingVertical: 40, alignItems: 'center' }}>
          <ActivityIndicator color={theme.primary} />
        </View>
      </Shell>
    );
  }

  const onlyOne = spaces.length <= 1;

  return (
    <Shell>
      {/* الترويسة: رجوع للرئيسية + عنوان الشاشة + المستخدم الحالي */}
      <View style={{ ...rowStyle, alignItems: 'center', gap: 10 }}>
        <Pressable
          onPress={() => router.replace('/')}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          style={{
            // 🎯 v3.9.2: هدف لمس 48dp (كان 40)
            width: 48,
            height: 48,
            borderRadius: 999,
            backgroundColor: theme.card,
            borderWidth: 1,
            borderColor: theme.border,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <AppIcon name={isRTL ? 'chevron-right' : 'chevron-left'} size={20} color={theme.text} />
        </Pressable>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: theme.text, fontSize: 22, fontWeight: '900', textAlign: alignText, writingDirection: writingDir }}>
            {t('spaces.title')}
          </Text>
          <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText, writingDirection: writingDir }}>
            {/*
              🔷 4B-8: «مساحات حسابي الشخصي» بدل «مساحات User» — الأسماء
              الافتراضية الإنجليزية القديمة تُطوَّع عند العرض فقط (بلا ترحيل
              ولا مساس بأي بيانات مخزّنة).
            */}
            {user
              ? t('spaces.ofUser', { name: localizeLegacyName(user.name, locale) })
              : t('spaces.empty')}
          </Text>
        </View>
      </View>

      {/* زر تسجيل الخروج: في منطقة الترويسة، بعيد عن أزرار المساحات */}
      <Btn
        label={t('users.logout')}
        icon="arrow-right-left"
        variant="soft"
        small
        onPress={() => void signOut()}
      />

      {/* مساحات المستخدم الحالي فقط — لا مستخدمين آخرين هنا (بلا أي عدّاد انتظار) */}
      <View style={{ gap: 8 }}>
        {spaces.length === 0 ? (
          <Card>
            <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: alignText, writingDirection: writingDir }}>
              {t('spaces.empty')}
            </Text>
          </Card>
        ) : (
          spaces.map((space) => {
            const isActive = space.id === activeProfileId;
            const renaming = editingId === space.id;
            return (
              <Card key={space.id} style={{ gap: 10 }}>
                <Pressable
                  accessibilityRole="button" onPress={() => void enterSpace(space)}
                  style={({ pressed }) => ({
                    ...rowStyle,
                    alignItems: 'center',
                    gap: 10, minHeight: 66,
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  <IconTile name="layers" />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={{
                        color: theme.text,
                        fontWeight: '800',
                        fontSize: 15,
                        textAlign: alignText, writingDirection: writingDir
                      }}
                      numberOfLines={1}
                    >
                      {localizeLegacyName(space.name, locale)}
                    </Text>
                    <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
                      {isActive ? t('spaces.current') : t('spaces.switch')}
                    </Text>
                  </View>
                  <AppIcon name={isActive ? "circle-check" : "chevron-down"} color={theme.primary} size={22} />
                </Pressable>

                {renaming ? (
                  <KeyboardAwareModal visible presentation="sheet" title={t('spaces.rename')} onClose={() => {setEditingId(null);setEditName('');}}>
                    <Field
                      label={t('spaces.rename')}
                      value={editName}
                      onChangeText={setEditName}
                      autoFocus
                      placeholder={t('profiles.namePlaceholder')}
                      onSubmitEditing={() => void commitRename()}
                    />
                    <KeyboardActions>
                      <View style={{ ...rowStyle, gap: 8 }}>
                        <Btn
                          label={t('common.save')}
                          small
                          style={{ flex: 1 }}
                          onPress={() => void commitRename()}
                        />
                        <Btn
                          label={t('common.cancel')}
                          small
                          variant="ghost"
                          style={{ flex: 1 }}
                          onPress={() => {
                            setEditingId(null);
                            setEditName('');
                          }}
                        />
                      </View>
                    </KeyboardActions>
                  </KeyboardAwareModal>
                ) : (
                  <View style={{ ...rowStyle, gap: 8 }}>
                    <Btn
                      label={t('spaces.rename')}
                      small
                      variant="soft"
                      style={{ flex: 1 }}
                      onPress={() => startRename(space)}
                    />
                    {/* المساحة الأخيرة: زر الحذف معطّل + سبب التعطيل تحته (لا حذف) */}
                    {onlyOne ? (
                      <View style={{ flex: 1, gap: 4 }}>
                        <Btn
                          label={t('spaces.delete')}
                          small
                          variant="danger"
                          disabled
                          onPress={() => undefined}
                        />
                        <Text
                          style={{
                            color: theme.muted,
                            fontSize: 10.5,
                            textAlign: 'center',
                            // اتجاه الكتابة من عقد التخطيط وحده (النص مُوسَّط أفقياً)
                            writingDirection: writingDir,
                          }}
                        >
                          {t('spaces.oneLeft')}
                        </Text>
                      </View>
                    ) : (
                      <Btn
                        label={t('spaces.delete')}
                        small
                        variant="danger"
                        style={{ flex: 1 }}
                        onPress={() => confirmDelete(space)}
                      />
                    )}
                  </View>
                )}
              </Card>
            );
          })
        )}

        {adding ? (
          <KeyboardAwareModal visible presentation="sheet" title={t('spaces.add')} onClose={() => {setAdding(false);setNewName('');}}>
            <Field
              label={t('spaces.add')}
              value={newName}
              onChangeText={setNewName}
              autoFocus
              placeholder={t('spaces.newName')}
              onSubmitEditing={() => void addSpace()}
            />
            <KeyboardActions>
              <Btn label={t('spaces.add')} variant="primary" onPress={() => void addSpace()} />
            </KeyboardActions>
            <Btn
              label={t('common.cancel')}
              variant="ghost"
              onPress={() => {
                setAdding(false);
                setNewName('');
              }}
            />
          </KeyboardAwareModal>
        ) : (
          <Btn label={t('spaces.add')} variant="soft" onPress={startAdd} />
        )}
      </View>

      <Text
        style={{
          color: theme.muted,
          fontSize: 10.5,
          textAlign: 'center',
          writingDirection: writingDir,
        }}
      >
        {t('onboarding.footer').replace('100%', '\u2066100%\u2069')}
      </Text>
    </Shell>
  );
}
