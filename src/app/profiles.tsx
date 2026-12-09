import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../lib/store';
import { Btn, Card, Field, useAppLayout, useTheme } from '../components/ui';
import { KeyboardAwareScrollView } from '../components/KeyboardAwareScrollView';
import { useI18n } from '../lib/i18n';
import { getContentMaxWidth } from '../theme/design-tokens';
import {
  createSpace,
  deleteSpace,
  getActiveProfileId,
  getActiveUser,
  logoutToUserGate,
  renameSpace,
  spacesOfUser,
  type ProfileMeta,
  type UserMeta,
} from '../lib/profiles';

/**
 * عدد ثواني «الدخول التلقائي الذكي» للمساحة الوحيدة: ٣ ← ٢ ← ١ ثم دخول.
 * عدّاد ظاهر دائماً مع زر إيقاف — لا مفاجأة ولا خروج من الشاشة بلا رجعة.
 */
const AUTO_ENTER_SECONDS = 3;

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
      <KeyboardAwareScrollView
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
      </KeyboardAwareScrollView>
    </View>
  );
}

/**
 * مدير مساحات المستخدم الحالي فقط:
 *  - لا تُعرض هنا مساحات أي مستخدم آخر ولا أسماء المستخدمين الآخرين إطلاقاً
 *    (تبديل المستخدم يجري من بوابة الإقلاع بعد تسجيل الخروج).
 *  - فتح مساحة = `switchProfile` (إن لم تكن هي النشِطة) ثم `router.replace('/')` فوراً،
 *    فلا رجوع لهذه الشاشة ولا حلقة تنقّل. القفل — إن كان لتلك المساحة — تتولاه بوابة القفل.
 *  - **دخول تلقائي ذكي:** إن كان للمستخدم مساحة **واحدة بالضبط** يبدأ عدّاد ظاهر ٣ ثوانٍ
 *    ثم يفتحها تلقائياً. زر «إيقاف العدّ» يُلغي العدّاد نهائياً لهذه الزيارة، وكذلك زر
 *    «إضافة مساحة» وفتح نموذج التسمية (أي تفاعل مع الشاشة يعني «لا تستعجلني»).
 *    ومع مساحتين فأكثر لا يوجد عدّاد إطلاقاً — القرار للمستخدم.
 *    المؤقّت يُنظَّف عند الخروج من الشاشة (unmount) وعند فقدان التركيز (blur).
 *  - حذف المساحة ممنوع عند بقاء مساحة واحدة فقط: الزر معطّل + نص `spaces.oneLeft`،
 *    فلا يبقى مستخدم بلا أي مساحة ولا تُحذف بياناته الأخيرة.
 *  - زر تسجيل الخروج يرفع علم البوابة (بلا حذف أي بيانات) ويعود للرئيسية،
 *    فتظهر بوابة اختيار المستخدم فوراً.
 */
export default function SpacesScreen() {
  const { isRTL, rowStyle, textStyle } = useAppLayout();
  const alignText = textStyle.textAlign;
  const writingDir = textStyle.writingDirection;
  const { t } = useI18n();
  const theme = useTheme();
  const { switchProfile, updateSettings } = useStore();

  const [user, setUser] = useState<UserMeta | null>(null);
  const [spaces, setSpaces] = useState<ProfileMeta[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  /** هل الشاشة في المقدمة؟ (يوقف العدّاد عند blur ويُنظّف مؤقّته) */
  const [focused, setFocused] = useState(false);

  // نماذج الكتابة: إضافة مساحة وإعادة التسمية
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  // يمنع تبديلين متتاليين (نقر مزدوج) أثناء قراءة/كتابة المخزون
  const busyRef = useRef(false);

  /** بقيّة ثواني الدخول التلقائي — null = لا عدّاد */
  const [autoLeft, setAutoLeft] = useState<number | null>(null);
  /** ألغى المستخدم العدّاد لهذه الزيارة (زر إيقاف / إضافة مساحة / تسمية) */
  const autoCancelledRef = useRef(false);
  /** منع تنفيذ الدخول التلقائي مرتين لو أُعيد التصيير قبل الانتقال */
  const autoFiredRef = useRef(false);

  const refresh = useCallback(async () => {
    const [activeUser, activeId] = await Promise.all([getActiveUser(), getActiveProfileId()]);
    const list = activeUser ? await spacesOfUser(activeUser.id) : [];
    return { activeUser, activeId, list };
  }, []);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      setFocused(true);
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
        // مغادرة الشاشة (blur أو unmount): يُوقف العدّاد ويُنظَّف مؤقّته
        setFocused(false);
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

  /** إلغاء الدخول التلقائي نهائياً لهذه الزيارة (يُستدعى من زر الإيقاف وأي تحرير) */
  const stopAutoEnter = useCallback(() => {
    autoCancelledRef.current = true;
    setAutoLeft(null);
  }, []);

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
        Alert.alert(t('spaces.title'), t('profiles.switchFailed'));
        console.warn('space switch failed:', error);
      } finally {
        busyRef.current = false;
      }
    },
    [activeProfileId, switchProfile, t]
  );

  /** هدف العدّاد: مساحة واحدة بالضبط بعد اكتمال القراءة (وإلا null = بلا عدّاد) */
  const autoTarget = !loading && spaces.length === 1 ? spaces[0] : null;

  /** مرجع الدخول: يبقى مؤقّت الثانية الواحدة مستقراً ولا يُعاد إنشاؤه مع كل تصيير */
  const enterSpaceRef = useRef(enterSpace);
  useEffect(() => {
    enterSpaceRef.current = enterSpace;
  }, [enterSpace]);

  /**
   * محرّك العدّاد: خطوة واحدة كل ثانية، والتنظيف يمسح المؤقّت دائماً.
   * ٣ حالة ابتدائية ← ٢ ← ١ ← ٠ (دخول). لا يعمل إلا والشاشة في المقدمة.
   */
  useEffect(() => {
    if (!focused || !autoTarget) {
      setAutoLeft(null);
      return;
    }
    if (autoCancelledRef.current) {
      setAutoLeft(null);
      return;
    }
    if (autoLeft === null) {
      // بداية العدّاد: تظهر «٣» فوراً
      setAutoLeft(AUTO_ENTER_SECONDS);
      return;
    }
    if (autoLeft <= 0) {
      // انتهى العدّاد: دخول تلقائي — مرة واحدة فقط
      if (autoFiredRef.current) return;
      autoFiredRef.current = true;
      void enterSpaceRef.current(autoTarget);
      return;
    }
    const timer = setTimeout(() => {
      setAutoLeft((current) => (current === null ? null : current - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [focused, autoTarget, autoLeft]);

  /** إضافة مساحة للمستخدم الحالي والانتقال إليها مباشرة */
  const addSpace = async () => {
    const name = newName.trim();
    if (!user) return;
    try {
      const space = await createSpace(name || t('spaces.title'), user.id);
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
      Alert.alert(t('spaces.title'), t('profiles.switchFailed'));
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
      Alert.alert(t('common.save'), t('profiles.switchFailed'));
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
      const activeId = await getActiveProfileId();
      const isActive = activeId === space.id;
      const other = spaces.find((item) => item.id !== space.id);
      if (!other) return; // حماية أخيرة: المساحة الوحيدة لا تُحذف
      if (isActive) {
        // تبديل المساحة النشِطة أولاً ثم محو مفاتيح المساحة المحذوفة
        await switchProfile(other.id);
      }
      await deleteSpace(space.id);
      await reload();
    } catch (error) {
      Alert.alert(t('spaces.title'), t('profiles.switchFailed'));
      console.warn('space deletion failed:', error);
    }
  };

  const confirmDelete = (space: ProfileMeta) => {
    if (spaces.length <= 1) return; // لا حذف للمساحة الأخيرة
    Alert.alert(t('spaces.title'), t('spaces.deleteConfirm', { name: space.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        // نص الزر من مفتاح الشاشة نفسه: يظهر «Delete» في الإنجليزية
        text: t('spaces.delete'),
        style: 'destructive',
        onPress: () => void performDelete(space),
      },
    ]);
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

  /** فتح نموذج الإضافة: يُلغي العدّاد (المستخدم يريد التحرير لا الدخول) */
  const startAdd = () => {
    stopAutoEnter();
    setAdding(true);
    setEditingId(null);
    setEditName('');
    setNewName('');
  };

  /** فتح نموذج التسمية: يُلغي العدّاد كذلك كي لا يُخطف المستخدم وسط الكتابة */
  const startRename = (space: ProfileMeta) => {
    stopAutoEnter();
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
  const showCountdown = !!autoTarget && autoLeft !== null && autoLeft > 0;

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
            width: 40,
            height: 40,
            borderRadius: 999,
            backgroundColor: theme.card,
            borderWidth: 1,
            borderColor: theme.border,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text
            style={{
              color: theme.text,
              fontSize: 18,
              fontWeight: '800',
              transform: [{ scaleX: isRTL ? 1 : -1 }],
            }}
          >
            ›
          </Text>
        </Pressable>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: theme.text, fontSize: 22, fontWeight: '900', textAlign: alignText, writingDirection: writingDir }}>
            {t('spaces.title')}
          </Text>
          <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText, writingDirection: writingDir }}>
            {user ? t('spaces.ofUser', { name: user.name }) : t('spaces.empty')}
          </Text>
        </View>
      </View>

      {/* زر تسجيل الخروج: في منطقة الترويسة، بعيد عن أزرار المساحات */}
      <Btn
        label={t('users.logout')}
        icon="⇄"
        variant="soft"
        small
        onPress={() => void signOut()}
      />

      {/* ⏱️ العدّاد: يظهر فقط مع مساحة واحدة بالضبط — ظاهر وقابل للإيقاف */}
      {showCountdown ? (
        <Card tone="primary" style={{ gap: 10 }}>
          <Text
            style={{
              color: theme.onPrimary,
              fontSize: 14,
              fontWeight: '900',
              textAlign: alignText, writingDirection: writingDir
            }}
          >
            {t('spaces.autoEnter', { n: autoLeft ?? AUTO_ENTER_SECONDS })}
          </Text>
          <Btn
            label={t('spaces.autoEnterStop')}
            small
            variant="soft"
            onPress={stopAutoEnter}
          />
        </Card>
      ) : null}

      {/* مساحات المستخدم الحالي فقط — لا مستخدمين آخرين هنا */}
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
              <Card key={space.id} style={{ gap: 8 }}>
                <Pressable
                  onPress={() => void enterSpace(space)}
                  style={({ pressed }) => ({
                    ...rowStyle,
                    alignItems: 'center',
                    gap: 10,
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  <View
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 13,
                      backgroundColor: isActive ? theme.primarySoft : theme.cardAlt,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text style={{ fontSize: 17 }}>🏠</Text>
                  </View>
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
                      {space.name}
                    </Text>
                    <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText, writingDirection: writingDir }}>
                      {isActive ? t('spaces.current') : t('spaces.switch')}
                    </Text>
                  </View>
                  {isActive ? (
                    <Text style={{ color: theme.primary, fontWeight: '900', fontSize: 15 }}>✓</Text>
                  ) : (
                    <Text style={{ color: theme.primary, fontWeight: '800', fontSize: 15 }}>‹</Text>
                  )}
                </Pressable>

                {renaming ? (
                  <View style={{ gap: 8 }}>
                    <Field
                      label={t('spaces.rename')}
                      value={editName}
                      onChangeText={setEditName}
                      autoFocus
                      placeholder={t('profiles.namePlaceholder')}
                      onSubmitEditing={() => void commitRename()}
                    />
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
                  </View>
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
          <Card style={{ gap: 10, marginTop: 8 }}>
            <Field
              label={t('spaces.add')}
              value={newName}
              onChangeText={setNewName}
              autoFocus
              placeholder={t('spaces.newName')}
              onSubmitEditing={() => void addSpace()}
            />
            <Btn label={t('spaces.add')} variant="primary" onPress={() => void addSpace()} />
            <Btn
              label={t('common.cancel')}
              variant="ghost"
              onPress={() => {
                setAdding(false);
                setNewName('');
              }}
            />
          </Card>
        ) : (
          <Btn label={t('spaces.add')} variant="soft" onPress={startAdd} />
        )}
      </View>

      <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: 'center' }}>
        {t('onboarding.footer')}
      </Text>
    </Shell>
  );
}
