import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useStore } from '../lib/store';
import { Btn, Card, Field, Screen, useTheme } from '../components/ui';
import { useI18n } from '../lib/i18n';
import { useDir } from '../components/rtl';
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
 * مدير مساحات المستخدم الحالي فقط:
 *  - لا تُعرض هنا مساحات أي مستخدم آخر ولا أسماء المستخدمين الآخرين إطلاقاً
 *    (تبديل المستخدم يجري من بوابة الإقلاع بعد تسجيل الخروج).
 *  - فتح مساحة = `switchProfile` ثم `router.replace('/')` فوراً، فلا رجوع لهذه
 *    الشاشة ولا حلقة تنقّل. القفل — إن كان لتلك المساحة — تتولاه بوابة القفل.
 *  - حذف المساحة ممنوع عند بقاء مساحة واحدة فقط (نص `spaces.oneLeft` بدل الزر)،
 *    فلا يبقى مستخدم بلا أي مساحة ولا تُحذف بياناته الأخيرة.
 *  - زر تسجيل الخروج يرفع علم البوابة (بلا حذف أي بيانات) ويعود للرئيسية،
 *    فتظهر بوابة اختيار المستخدم فوراً.
 */
export default function SpacesScreen() {
  const { align: alignText, row: dirRow, isRTL } = useDir();
  const { t } = useI18n();
  const theme = useTheme();
  const { switchProfile, updateSettings } = useStore();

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

  /** فتح مساحة: تبديل فوري ثم الرئيسية — بلا أي شاشة وسيطة */
  const openSpace = async (space: ProfileMeta) => {
    if (busyRef.current) return;
    if (space.id === activeProfileId) {
      router.replace('/');
      return;
    }
    busyRef.current = true;
    try {
      await switchProfile(space.id);
      router.replace('/');
    } catch (error) {
      Alert.alert(t('spaces.title'), t('profiles.switchFailed'));
      console.warn('space switch failed:', error);
    } finally {
      busyRef.current = false;
    }
  };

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
        text: t('common.delete'),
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

  if (loading) {
    return (
      <Screen>
        <View style={{ paddingVertical: 40, alignItems: 'center' }}>
          <ActivityIndicator color={theme.primary} />
        </View>
      </Screen>
    );
  }

  const onlyOne = spaces.length <= 1;

  return (
    <Screen>
      {/* الترويسة: رجوع للرئيسية + عنوان الشاشة + المستخدم الحالي */}
      <View style={{ flexDirection: dirRow, alignItems: 'center', gap: 10 }}>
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
          <Text style={{ color: theme.text, fontSize: 22, fontWeight: '900', textAlign: alignText }}>
            {t('spaces.title')}
          </Text>
          <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText }}>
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

      {/* مساحات المستخدم الحالي فقط — لا مستخدمين آخرين هنا */}
      <View style={{ gap: 8 }}>
        {spaces.length === 0 ? (
          <Card>
            <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: alignText }}>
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
                  onPress={() => void openSpace(space)}
                  style={({ pressed }) => ({
                    flexDirection: dirRow,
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
                        textAlign: alignText,
                      }}
                      numberOfLines={1}
                    >
                      {space.name}
                    </Text>
                    <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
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
                    <View style={{ flexDirection: dirRow, gap: 8 }}>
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
                  <View style={{ flexDirection: dirRow, gap: 8 }}>
                    <Btn
                      label={t('spaces.rename')}
                      small
                      variant="soft"
                      style={{ flex: 1 }}
                      onPress={() => {
                        setEditingId(space.id);
                        setEditName(space.name);
                        setAdding(false);
                        setNewName('');
                      }}
                    />
                    {/* المساحة الأخيرة: يُستبدل زر الحذف بنص توضيحي (لا حذف) */}
                    {onlyOne ? (
                      <Text
                        style={{
                          flex: 1,
                          color: theme.muted,
                          fontSize: 11.5,
                          textAlign: 'center',
                          textAlignVertical: 'center',
                        }}
                      >
                        {t('spaces.oneLeft')}
                      </Text>
                    ) : (
                      <Btn
                        label={t('common.delete')}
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
          <Btn
            label={t('spaces.add')}
            variant="soft"
            onPress={() => {
              setAdding(true);
              setEditingId(null);
              setEditName('');
              setNewName('');
            }}
          />
        )}
      </View>

      <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: 'center' }}>
        {t('onboarding.footer')}
      </Text>
    </Screen>
  );
}
