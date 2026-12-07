import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useStore } from '../lib/store';
import { Btn, Card, Field, Screen, Header, useTheme } from '../components/ui';
import { useI18n } from '../lib/i18n';
import { useDir } from '../components/rtl';
import {
  createSpace,
  createUser,
  deleteSpace,
  deleteUser,
  ensureUserLayer,
  getActiveProfileId,
  getActiveUser,
  renameSpace,
  renameUser,
  spacesOfUser,
  type ProfileMeta,
  type UserMeta,
} from '../lib/profiles';
import {
  authenticate,
  checkBiometric,
  getProfileLockEnabled,
  type BiometricStatus,
} from '../lib/security';

/** نموذج التسمية المفتوح حالياً — مساحة أو مستخدم */
type EditTarget = { kind: 'space' | 'user'; id: string } | null;

/**
 * مدير المستخدمين والمساحات:
 *  - أعلى الشاشة: المستخدم النشِط ومساحاته، مع تبديل فوري للمساحة.
 *  - أسفلها: قائمة المستخدمين لتبديل الحساب أو إدارته.
 * كل تبديل ينتهي بـ `router.replace('/')` مباشرة — لا رجوع إلى هذه الشاشة،
 * وهو ما يقطع حلقة التنقل بين الرئيسية والمنتقي.
 */
export default function UsersAndSpacesScreen() {
  const { align: alignText, row: dirRow } = useDir();
  const { t } = useI18n();
  const theme = useTheme();
  const { switchProfile, reloadActiveProfile, updateSettings } = useStore();

  const [users, setUsers] = useState<UserMeta[]>([]);
  const [spaces, setSpaces] = useState<ProfileMeta[]>([]);
  const [activeUserId, setActiveUserId] = useState<string | null>(null);
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [bio, setBio] = useState<BiometricStatus>({
    available: false,
    enrolled: false,
    label: t('bio.finger'),
  });
  const [bioReady, setBioReady] = useState(false);

  // نماذج الكتابة: إضافة مساحة/مستخدم وإعادة التسمية
  const [addingSpace, setAddingSpace] = useState(false);
  const [addingUser, setAddingUser] = useState(false);
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<EditTarget>(null);
  const [editName, setEditName] = useState('');
  // يمنع نافذة بصمة ثانية فوق الأولى عند النقر المتكرر
  const gateRef = useRef(false);

  const refresh = useCallback(async () => {
    const all = await ensureUserLayer();
    const [activeProfile, activeUser] = await Promise.all([getActiveProfileId(), getActiveUser()]);
    const uid = activeUser?.id ?? all[0]?.id ?? null;
    const list = uid ? await spacesOfUser(uid) : [];
    return { all, uid, activeProfile, list };
  }, []);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        try {
          const [data, status] = await Promise.all([refresh(), checkBiometric()]);
          if (!alive) return;
          setUsers(data.all);
          setActiveUserId(data.uid);
          setActiveProfileId(data.activeProfile);
          setSpaces(data.list);
          setBio(status);
          setBioReady(true);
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

  /** إعادة قراءة الحالة بعد أي إضافة/حذف/تسمية */
  const reload = async () => {
    try {
      const data = await refresh();
      setUsers(data.all);
      setActiveUserId(data.uid);
      setActiveProfileId(data.activeProfile);
      setSpaces(data.list);
    } catch {
      // تجاهل: الشاشة تُحدَّث عند العودة
    }
  };

  /**
   * بوابة البصمة: لا نسأل إلا عند الحاجة فعلاً.
   * بلا بصمة مسجّلة على الجهاز نسمح بالمرور — لا نحبس المالك خارج تطبيقه.
   */
  const runGate = async (locked: boolean): Promise<boolean> => {
    if (!locked) return true;
    const status = bioReady ? bio : await checkBiometric();
    if (!status.available || !status.enrolled) return true;
    const ok = await authenticate(t('lock.unlockWith', { label: status.label }));
    if (!ok) Alert.alert(t('lock.title'), t('lock.failed', { label: status.label }));
    return ok;
  };

  /** قفل المساحة النشِطة — يُقاس من مخزون المساحة نفسها، لا من حالة قديمة */
  const activeLocked = async (): Promise<boolean> => {
    const activeId = await getActiveProfileId();
    if (!activeId) return false;
    return getProfileLockEnabled(activeId);
  };

  /** تبديل مساحة: قفل فقط إن كانت المساحة النشِطة محمية، ثم الرئيسية فوراً */
  const activateSpace = async (space: ProfileMeta) => {
    if (gateRef.current) return;
    if (space.id === activeProfileId) {
      router.replace('/');
      return;
    }
    gateRef.current = true;
    try {
      if (!(await runGate(await activeLocked()))) return;
      await switchProfile(space.id);
      router.replace('/');
    } catch (error) {
      Alert.alert(t('spaces.title'), t('profiles.switchFailed'));
      console.warn('space switch failed:', error);
    } finally {
      gateRef.current = false;
    }
  };

  /** تبديل مستخدم: القفل يُقرأ من أول مساحة للمستخدم الهدف */
  const activateUser = async (user: UserMeta) => {
    if (gateRef.current) return;
    if (user.id === activeUserId) return;
    gateRef.current = true;
    try {
      const first = (await spacesOfUser(user.id))[0];
      if (!first) {
        Alert.alert(t('users.title'), t('spaces.empty'));
        return;
      }
      if (!(await runGate(await getProfileLockEnabled(first.id)))) return;
      await switchProfile(first.id);
      router.replace('/');
    } catch (error) {
      Alert.alert(t('users.title'), t('profiles.switchFailed'));
      console.warn('user switch failed:', error);
    } finally {
      gateRef.current = false;
    }
  };

  /** إنشاء مساحة للمستخدم النشِط والانتقال إليها مباشرة */
  const addSpace = async () => {
    const name = newName.trim();
    try {
      const owner = activeUserId;
      if (!owner) return;
      const space = await createSpace(name || t('spaces.title'), owner);
      // مساحة جديدة بلا ترحيب: نعلّمها كمُرحَّب بها كي لا تعود شاشة الترحيب
      try {
        await switchProfile(space.id);
        updateSettings({ welcomed: true });
      } catch {
        // فشل التبديل لا يُفشل الإنشاء — تبقى المساحة في القائمة
      }
      setAddingSpace(false);
      setNewName('');
      router.replace('/');
    } catch (error) {
      Alert.alert(t('spaces.title'), t('profiles.switchFailed'));
      console.warn('space creation failed:', error);
    }
  };

  /** إنشاء مستخدم جديد + مساحته الأولى، والانتقال إليها */
  const addUser = async () => {
    const name = newName.trim();
    try {
      const user = await createUser(name || t('users.title'));
      // مستخدم بلا مساحة لا يمكن فتحه — ننشئ مساحته الأولى بنفس الاسم
      const space = await createSpace(name || user.name, user.id);
      try {
        await switchProfile(space.id);
        updateSettings({ welcomed: true });
      } catch {
        // يبقى المستخدم جديداً في القائمة حتى لو تعذّر التبديل
      }
      setAddingUser(false);
      setNewName('');
      router.replace('/');
    } catch (error) {
      Alert.alert(t('users.title'), t('profiles.switchFailed'));
      console.warn('user creation failed:', error);
    }
  };

  /** حفظ إعادة التسمية للمساحة أو المستخدم */
  const commitRename = async () => {
    if (!editing) return;
    const name = editName.trim();
    if (!name) {
      setEditing(null);
      setEditName('');
      return;
    }
    try {
      if (editing.kind === 'space') await renameSpace(editing.id, name);
      else await renameUser(editing.id, name);
      setEditing(null);
      setEditName('');
      await reload();
    } catch (error) {
      Alert.alert(t('common.save'), t('profiles.switchFailed'));
      console.warn('rename failed:', error);
    }
  };

  /**
   * حذف مساحة. إن كانت هي النشِطة نبدّل أولاً إلى مساحة أخرى (منعاً لإعادة
   * كتابة بياناتها من الذاكرة أثناء تبديل النطاق)، ثم نمحو مفاتيحها السبعة.
   */
  const performDeleteSpace = async (space: ProfileMeta) => {
    try {
      const activeId = await getActiveProfileId();
      const isActive = activeId === space.id;
      const other = spaces.find((item) => item.id !== space.id);
      if (isActive && other) await switchProfile(other.id);
      await deleteSpace(space.id);
      if (isActive && !other) {
        const remaining = await getActiveProfileId();
        if (!remaining) {
          router.replace('/onboarding');
          return;
        }
      }
      await reload();
    } catch (error) {
      Alert.alert(t('spaces.title'), t('profiles.switchFailed'));
      console.warn('space deletion failed:', error);
    }
  };

  const confirmDeleteSpace = (space: ProfileMeta) => {
    Alert.alert(t('spaces.title'), t('spaces.deleteConfirm', { name: space.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => void performDeleteSpace(space),
      },
    ]);
  };

  /** حذف مستخدم بكل مساحاته؛ إن كان نشِطاً ننتقل لأول مساحة متبقية */
  const performDeleteUser = async (user: UserMeta) => {
    try {
      const wasActive = user.id === activeUserId;
      await deleteUser(user.id);
      if (wasActive) {
        if (await getActiveProfileId()) await reloadActiveProfile();
        else {
          router.replace('/onboarding');
          return;
        }
      }
      await reload();
    } catch (error) {
      Alert.alert(t('users.title'), t('profiles.switchFailed'));
      console.warn('user deletion failed:', error);
    }
  };

  const confirmDeleteUser = (user: UserMeta) => {
    Alert.alert(t('users.title'), t('users.deleteConfirm', { name: user.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => void performDeleteUser(user),
      },
    ]);
  };

  const activeUser = users.find((user) => user.id === activeUserId) ?? null;

  /** نموذج تسمية مشترك (إضافة/إعادة تسمية) */
  const nameForm = (
    submitLabel: string,
    onSubmit: () => void,
    onCancel: () => void
  ) => (
    <Card style={{ gap: 10, marginTop: 8 }}>
      <TextInput
        value={newName}
        onChangeText={setNewName}
        autoFocus
        placeholder={t('profiles.namePlaceholder')}
        placeholderTextColor={theme.muted}
        style={{
          color: theme.text,
          borderWidth: 1,
          borderColor: theme.border,
          borderRadius: 12,
          padding: 12,
          textAlign: alignText,
        }}
      />
      <Btn label={submitLabel} onPress={onSubmit} variant="primary" />
      <Btn label={t('common.cancel')} onPress={onCancel} variant="ghost" />
    </Card>
  );

  if (loading) {
    return (
      <Screen>
        <Header title={t('users.title')} subtitle={t('profiles.subtitle')} showSettings={false} />
        <View style={{ paddingVertical: 40, alignItems: 'center' }}>
          <ActivityIndicator color={theme.primary} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <Header
        title={t('users.title')}
        subtitle={t('profiles.subtitle')}
        showSettings={false}
      />

      {/* المستخدم النشِط */}
      <Card tone="primary" style={{ marginTop: 12 }}>
        <Text style={{ color: theme.onPrimary, fontSize: 11.5, fontWeight: '700', textAlign: alignText }}>
          {t('users.current')}
        </Text>
        <Text style={{ color: theme.onPrimary, fontSize: 22, fontWeight: '900', textAlign: alignText }}>
          {activeUser?.name ?? t('users.title')}
        </Text>
        <Text style={{ color: theme.onPrimary, fontSize: 12, textAlign: alignText }}>
          {t('spaces.ofUser', { name: activeUser?.name ?? t('users.title') })}
        </Text>
      </Card>

      {/* مساحات المستخدم النشِط */}
      <View style={{ gap: 8, marginTop: 12 }}>
        {spaces.length === 0 ? (
          <Card>
            <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: alignText }}>
              {t('spaces.empty')}
            </Text>
          </Card>
        ) : (
          spaces.map((space) => {
            const isActive = space.id === activeProfileId;
            const renaming = editing?.kind === 'space' && editing.id === space.id;
            return (
              <Card key={space.id} style={{ gap: 8 }}>
                <Pressable
                  onPress={() => void activateSpace(space)}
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
                      style={{ color: theme.text, fontWeight: '800', fontSize: 15, textAlign: alignText }}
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
                          setEditing(null);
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
                        setEditing({ kind: 'space', id: space.id });
                        setEditName(space.name);
                        setNewName('');
                        setAddingSpace(false);
                        setAddingUser(false);
                      }}
                    />
                    <Btn
                      label={t('common.delete')}
                      small
                      variant="danger"
                      style={{ flex: 1 }}
                      onPress={() => confirmDeleteSpace(space)}
                    />
                  </View>
                )}
              </Card>
            );
          })
        )}

        {addingSpace
          ? nameForm(t('spaces.add'), () => void addSpace(), () => {
              setAddingSpace(false);
              setNewName('');
            })
          : null}
        {!addingSpace ? (
          <Btn
            label={t('spaces.add')}
            variant="soft"
            onPress={() => {
              setAddingSpace(true);
              setAddingUser(false);
              setEditing(null);
              setNewName('');
            }}
          />
        ) : null}
      </View>

      {/* قائمة المستخدمين */}
      <View style={{ marginTop: 18, gap: 8 }}>
        <Text style={{ color: theme.text, fontSize: 16, fontWeight: '900', textAlign: alignText }}>
          {t('users.title')}
        </Text>
        {users.map((user) => {
          const isActive = user.id === activeUserId;
          const renaming = editing?.kind === 'user' && editing.id === user.id;
          return (
            <Card key={user.id} style={{ gap: 8 }}>
              <Pressable
                onPress={() => void activateUser(user)}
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
                    borderRadius: 999,
                    backgroundColor: isActive ? theme.primarySoft : theme.cardAlt,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ fontSize: 16 }}>👤</Text>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text
                    style={{ color: theme.text, fontWeight: '800', fontSize: 15, textAlign: alignText }}
                  >
                    {user.name}
                  </Text>
                  <Text style={{ color: theme.muted, fontSize: 11.5, textAlign: alignText }}>
                    {isActive ? t('users.current') : t('profiles.switch')}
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
                    label={t('users.rename')}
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
                        setEditing(null);
                        setEditName('');
                      }}
                    />
                  </View>
                </View>
              ) : (
                <View style={{ flexDirection: dirRow, gap: 8 }}>
                  <Btn
                    label={t('users.rename')}
                    small
                    variant="soft"
                    style={{ flex: 1 }}
                    onPress={() => {
                      setEditing({ kind: 'user', id: user.id });
                      setEditName(user.name);
                      setNewName('');
                      setAddingSpace(false);
                      setAddingUser(false);
                    }}
                  />
                  <Btn
                    label={t('common.delete')}
                    small
                    variant="danger"
                    style={{ flex: 1 }}
                    onPress={() => confirmDeleteUser(user)}
                  />
                </View>
              )}
            </Card>
          );
        })}

        {addingUser
          ? nameForm(t('users.add'), () => void addUser(), () => {
              setAddingUser(false);
              setNewName('');
            })
          : null}
        {!addingUser ? (
          <Btn
            label={t('users.add')}
            variant="soft"
            onPress={() => {
              setAddingUser(true);
              setAddingSpace(false);
              setEditing(null);
              setNewName('');
            }}
          />
        ) : null}
      </View>
    </Screen>
  );
}
