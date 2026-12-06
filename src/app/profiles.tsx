import React, { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useStore } from '../lib/store';
import { Screen, Header, Card, Btn } from '../components/ui';
import { useI18n } from '../lib/i18n';
import { useDir } from '../components/rtl';
import { listProfiles, createProfile, getActiveProfileId, type ProfileMeta } from '../lib/profiles';
import {
  authenticate,
  checkBiometric,
  getProfileLockEnabled,
  type BiometricStatus,
} from '../lib/security';

/** منتقي الشخصيات: يظهر عند الإقلاع إذا وُجد أكثر من شخصية، أو من زر تبديل الشخصية */
export default function ProfileSelector() {
  const { align: alignText, row: dirRow } = useDir();
  const { t } = useI18n();
  const { theme, switchProfile, db } = useStore();
  const [profiles, setProfiles] = useState<ProfileMeta[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [bio, setBio] = useState<BiometricStatus>({
    available: false,
    enrolled: false,
    label: t('bio.finger'),
  });
  // هل قرأنا حالة البصمة فعلاً؟ قبل ذلك لا نعتمد على القيمة الافتراضية
  const [bioReady, setBioReady] = useState(false);
  // يمنع نافذة بصمة ثانية فوق الأولى عند النقر المتكرر
  const gateRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      Promise.all([listProfiles(), getActiveProfileId(), checkBiometric()])
        .then(([items, activeId, status]) => {
          if (!alive) return;
          setProfiles(items);
          setActiveProfileId(activeId);
          setBio(status);
          setBioReady(true);
        })
        .catch(() => {
          if (alive) setProfiles([]);
        });
      return () => {
        alive = false;
      };
    }, [])
  );

  /**
   * تفعيل شخصية موجودة: قفل بالبصمة قبل التبديل إذا كان القفل مفعّلاً
   * على الشخصية الحالية أو على الشخصية الهدف.
   * بلا بصمة على الجهاز نسمح بالتبديل — لا نحبس المالك خارج تطبيقه.
   */
  const activate = async (id: string) => {
    if (gateRef.current) return;
    gateRef.current = true;
    try {
      const currentLocked = db.settings.lockEnabled === true;
      const targetLocked = currentLocked ? true : await getProfileLockEnabled(id);
      if (targetLocked) {
        // حالة حديثة من الجهاز — لا نعتمد على حالة قديمة قبل أول قراءة
        const status = bioReady ? bio : await checkBiometric();
        if (status.available && status.enrolled) {
          const ok = await authenticate(t('lock.unlockWith', { label: status.label }));
          if (!ok) {
            // فشل أو إلغاء: لا تبديل إطلاقاً
            Alert.alert(t('lock.title'), t('lock.failed', { label: status.label }));
            return;
          }
        }
      }
      await switchProfile(id);
      router.replace('/');
    } catch (error) {
      Alert.alert(t('profiles.title'), t('profiles.switchFailed'));
      console.warn('profile switch failed:', error);
    } finally {
      gateRef.current = false;
    }
  };

  const addProfile = async () => {
    try {
      const profile = await createProfile(name);
      await switchProfile(profile.id);
      setCreating(false);
      setName('');
      router.replace('/onboarding');
    } catch (error) {
      Alert.alert(t('profiles.title'), t('profiles.switchFailed'));
      console.warn('profile creation failed:', error);
    }
  };

  return (
    <Screen>
      <Header title={t('profiles.title')} subtitle={t('profiles.subtitle')} showSettings={false} />

      <View style={{ gap: 10, marginTop: 12 }}>
        {profiles.map((p) => (
          <Pressable key={p.id} onPress={() => activate(p.id)}>
            <Card style={{ flexDirection: dirRow, alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ color: theme.text, fontWeight: '800', fontSize: 15, textAlign: alignText }}>
                {p.name}
              </Text>
              <Text style={{ color: theme.primary, fontWeight: '800', fontSize: 13 }}>
                {t('profiles.open')}
              </Text>
            </Card>
          </Pressable>
        ))}
      </View>

      {creating ? (
        <Card style={{ gap: 10, marginTop: 10 }}>
          <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: alignText }}>
            {t('profiles.newName')}
          </Text>
          <TextInput
            value={name}
            onChangeText={setName}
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
          <Btn label={t('profiles.create')} onPress={addProfile} variant="primary" />
          <Btn label={t('common.cancel')} onPress={() => setCreating(false)} variant="ghost" />
        </Card>
      ) : (
        <View style={{ gap: 10, marginTop: 12 }}>
          <Btn label={t('profiles.addNew')} onPress={() => setCreating(true)} variant="primary" />
          {profiles.length > 0 ? (
            <Btn
              label={profiles.length > 1 ? t('profiles.continue') : t('profiles.switchHint')}
              disabled={profiles.length > 1 && !activeProfileId}
              onPress={() => void activate(activeProfileId ?? profiles[0].id)}
              variant="ghost"
            />
          ) : null}
        </View>
      )}
    </Screen>
  );
}
