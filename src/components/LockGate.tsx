import React, { useEffect, useRef, useState } from 'react';
import { AppState, Text, View } from 'react-native';
import { Btn, useTheme } from './ui';
import { Logo } from './Logo';
import { AUTO_LOCK_MS, authenticate, checkBiometric } from '../lib/security';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';

/**
 * بوابة القفل: تغمّد التطبيق كاملاً عند التفعيل، وعند العودة بعد غياب ربع ساعة.
 * تُستخدم فقط عندما يكون القفل مفعّلاً بالإعدادات. فشل القفل لا يلمس البيانات أبداً.
 */
export function LockGate({ children }: { children: React.ReactNode }) {
  const { db } = useStore();
  const { t } = useI18n();
  const theme = useTheme();
  const enabled = db.settings.lockEnabled === true;

  const [locked, setLocked] = useState(false);
  const [label, setLabel] = useState(t('lock.fingerprint'));
  const [checking, setChecking] = useState(false);
  const [failedOnce, setFailedOnce] = useState(false);
  const lastAway = useRef<number | null>(null);
  const wasEnabled = useRef(false);

  useEffect(() => {
    checkBiometric().then((status) => setLabel(status.label));
  }, []);

  // تفعيل القفل من الإعدادات = قفل فوري للتجربة والتأكيد
  useEffect(() => {
    if (enabled && !wasEnabled.current) setLocked(true);
    wasEnabled.current = enabled;
  }, [enabled]);

  // القفل التلقائي بعد الغياب
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        const away = lastAway.current;
        lastAway.current = null;
        if (enabled && away != null && Date.now() - away > AUTO_LOCK_MS) setLocked(true);
      } else {
        lastAway.current = Date.now();
      }
    });
    return () => sub.remove();
  }, [enabled]);

  // محاولة فتح تلقائية عند ظهور البوابة
  useEffect(() => {
    if (!locked) return;
    let alive = true;
    (async () => {
      setChecking(true);
      const ok = await authenticate(t('lock.unlockWith', { label }));
      if (!alive) return;
      setChecking(false);
      if (ok) setLocked(false);
      else setFailedOnce(true);
    })();
    return () => {
      alive = false;
    };
  }, [locked, label]);

  if (!enabled || !locked) return <>{children}</>;

  const retry = async () => {
    setChecking(true);
    const ok = await authenticate(t('lock.unlockWith', { label }));
    setChecking(false);
    if (ok) {
      setFailedOnce(false);
      setLocked(false);
    } else {
      setFailedOnce(true);
    }
  };

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.bg,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
        padding: 28,
      }}
    >
      <Logo size={64} />
      <Text style={{ color: theme.text, fontSize: 20, fontWeight: '900', textAlign: 'center' }}>
        {t('lock.title')}
      </Text>
      <Text style={{ color: theme.muted, fontSize: 13, textAlign: 'center' }}>
        {checking
          ? t('lock.waiting', { label })
          : failedOnce
            ? t('lock.failed', { label })
            : t('lock.hint', { label })}
      </Text>
      {!checking ? <Btn label={t('lock.unlockBtn', { label })} icon="🔐" onPress={retry} /> : null}
      <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: 'center' }}>
        {t('lock.note')}
      </Text>
    </View>
  );
}
