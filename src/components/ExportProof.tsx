import { KeyboardActions } from './KeyboardScrollView';
import React, { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { subscribeAppLocked, subscribePinChanged } from '../lib/lock-signal';
import { getProfileScope } from '../lib/storage';
import { AppIcon } from './AppIcon';
import { Modal } from './AppModal';
import { Text } from './AppText';
import { biometricFirst, checkBiometric, normalizeBiometricPreference, type BiometricStatus } from '../lib/security';
import { getPinLockoutRemainingMs, hasPinSet, validatePinFormat, verifyExportPin } from '../lib/pin-access';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { Btn, Field, useAppLayout, useTheme } from './ui';
import { AppKeyboardContainer } from './AppKeyboardContainer';

/**
 * إثبات حضور قبل تصدير ملف غير مشفّر (PDF / CSV).
 *
 * لماذا مكوّن منفصل؟ لأن التحقق يحتاج واجهة (رمز أو بصمة)، بينما قرار السماح
 * بالتصدير يعيش في `src/lib/pdf-guard.ts` كمنطق نقي. الشاشة تستدعي
 * `guardPlaintextExport` من الحارس وتمرّر له `requestExportProof` كدالة تحقّق —
 * فلا تُكرَّر نافذة الرمز في كل شاشة، ولا يعرف الحارس شيئاً عن React.
 *
 * قاعدة الفشل الآمن: لا واجهة مركّبة ⇒ `false` فوراً. لا تصدير بلا إثبات أبداً.
 *
 * الاتجاه: النافذة تُصيَّر في شجرة Modal منفصلة عن جذر `_layout.tsx`، فتأخذ
 * `dir` من `useAppLayout()` صراحةً على حاويتها الجذرية. الترويسة صف فيزيائي
 * (`rowStyle`) فيه العنوان على جهة البداية وزر الإغلاق ✕ على الجهة المقابلة.
 */

export type ExportProofKind = 'pdf' | 'csv';

interface PendingRequest {
  kind: ExportProofKind;
  resolve: (ok: boolean) => void;
}

/** الطلب الوحيد المعلّق — لا نكدّس نوافذ تحقّق فوق بعضها */
let pending: PendingRequest | null = null;
let timeout: ReturnType<typeof setTimeout> | undefined;
/** من يعرف كيف يرسم النافذة الآن */
const subscribers = new Set<(req: PendingRequest | null) => void>();
/** سقف زمني: نافذة لم تُحسم لا تُعلّق زر التصدير إلى الأبد */
const PROOF_TIMEOUT_MS = 60_000;

function publish(): void {
  for (const notify of subscribers) {
    try {
      notify(pending);
    } catch {
      // مشترك تالف لا يجوز أن يمنع بقية المستمعين
    }
  }
}

function settle(ok: boolean): void {
  const current = pending;
  if (timeout !== undefined) clearTimeout(timeout);
  timeout = undefined;
  pending = null;
  publish();
  current?.resolve(ok);
}

/**
 * يطلب إثباتاً (PIN أو بصمة) ويعيد النتيجة. يُستدعى من شاشات التصدير فقط،
 * ويُرافقها `<ExportProofHost />` في نفس الشجرة.
 */
export function requestExportProof(kind: ExportProofKind): Promise<boolean> {
  // واجهة غير مركّبة أو طلب سابق معلّق: fail-closed بلا تعليق الوعد
  if (pending || subscribers.size === 0) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    pending = { kind, resolve };
    timeout = setTimeout(() => {
      if (pending?.resolve === resolve) settle(false);
    }, PROOF_TIMEOUT_MS);
    publish();
  });
}

/** نص انتظار القفل: ثوانٍ تحت الدقيقة، ودقائق فوقها */
function lockWaitText(
  seconds: number,
  t: (key: string, vars?: Record<string, string | number>) => string
): string {
  const safe = Math.max(0, Math.ceil(seconds));
  if (safe >= 60) return t('lock.pinLockedMinutes', { n: Math.ceil(safe / 60) });
  return t('lock.pinLocked', { n: safe });
}

export function ExportProofHost(): React.ReactElement | null {
  const theme = useTheme();
  const layout = useAppLayout();
  const { t } = useI18n();
  const { db, ownerId } = useStore();
  const scope = getProfileScope();
  const allowBio = db.settings.lockEnabled === true && db.settings.biometricEnabled === true;
  const preference = normalizeBiometricPreference(db.settings.biometricPreference);
  const [req, setReq] = useState<PendingRequest | null>(pending);
  const [pin, setPin] = useState('');
  const [message, setMessage] = useState('');
  const [pinSet, setPinSet] = useState(false);
  const [biometric, setBiometric] = useState<BiometricStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = React.useRef<PendingRequest | null>(null);

  useEffect(() => {
    const notify = (next: PendingRequest | null) => {
      setPin('');
      setMessage('');
      setBusy(false);
      setPinSet(false);
      setBiometric(null);
      setReq(next);
    };
    subscribers.add(notify);
    const cancel = () => { if (pending) settle(false); };
    const locked = subscribeAppLocked(cancel);
    const pinChanged = subscribePinChanged(cancel);
    const background = AppState.addEventListener('change', state => {
      if (state === 'background') cancel();
    });
    return () => {
      subscribers.delete(notify);
      locked();
      pinChanged();
      background.remove();
      if (!subscribers.size && pending) settle(false);
    };
  }, []);

  const runBiometric = async (bio: BiometricStatus | null) => {
    if (!req || pending !== req || inFlight.current === req || !allowBio || !bio?.available || !bio.enrolled) return;
    inFlight.current = req;
    setBusy(true);
    try {
      const ok = await biometricFirst(
        t('export.guardBioPrompt'), () => pending === req, bio.level, preference, bio.supportedTypes
      );
      if (pending !== req) return;
      if (ok && scope === getProfileScope()) settle(true);
      else setMessage(t('export.guardDenied'));
    } catch {
      if (pending === req) setMessage(t('export.guardDenied'));
    } finally {
      if (inFlight.current === req) inFlight.current = null;
      if (pending === req) setBusy(false);
    }
  };

  React.useLayoutEffect(() => () => {
    if (req && pending === req) settle(false);
  }, [req, ownerId, scope, allowBio, preference]);

  // عند فتح النافذة: هل يوجد رمز؟ هل البصمة متاحة؟ وهل الحساب مقفل الآن؟
  useEffect(() => {
    if (!req) return;
    let alive = true;
    (async () => {
      try {
        const [hasPin, bio, remainingMs] = await Promise.all([
          hasPinSet(),
          allowBio ? checkBiometric(preference) : null,
          getPinLockoutRemainingMs(),
        ]);
        if (!alive || pending !== req) return;
        setPinSet(hasPin);
        setBiometric(bio);
        if (remainingMs > 0) {
          setMessage(lockWaitText(remainingMs / 1000, t));
          return;
        }
        if (!hasPin) {
          if (bio?.available && bio.enrolled) void runBiometric(bio);
          else setMessage(t('export.guardDenied'));
        }
      } catch {
        if (alive) setMessage(t('export.guardDenied'));
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req]);

  const submitPin = async () => {
    if (!req || pending !== req || inFlight.current === req || !pinSet) return;
    if (!validatePinFormat(pin)) {
      setMessage(t('security.pin.invalid'));
      return;
    }
    inFlight.current = req;
    setBusy(true);
    try {
      const attempt = await verifyExportPin(pin);
      if (pending !== req) return;
      setPin('');
      if (attempt.ok && scope === getProfileScope()) {
        settle(true);
        return;
      }
      setMessage(
        attempt.remainingMs > 0
          ? lockWaitText(attempt.remainingMs / 1000, t)
          : t('lock.pinWrong', { n: attempt.attemptsLeft })
      );
    } catch {
      if (pending === req) setMessage(t('export.guardDenied'));
    } finally {
      if (inFlight.current === req) inFlight.current = null;
      if (pending === req) setBusy(false);
    }
  };

  if (!req) return null;

  const bioReady = allowBio && !!biometric?.available && !!biometric?.enrolled;

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => settle(false)}
      statusBarTranslucent
    >
      <View style={[styles.backdrop, { direction: layout.dir }]}>
        <AppKeyboardContainer
          style={{ width: '100%' }}
          extraBottom={32}
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
        >
        <View
          style={[
            styles.sheet,
            { backgroundColor: theme.card, borderColor: theme.border, direction: layout.dir },
          ]}
        >
          {/* الترويسة: العنوان على جهة البداية، زر الإغلاق ✕ على الجهة المقابلة */}
          <View style={{ ...layout.rowStyle, alignItems: 'center', gap: 10 }}>
            <AppIcon name="lock-keyhole" color={theme.primary} />
            <Text
              style={[
                styles.title,
                { flex: 1, color: theme.text },
                layout.textStyle,
              ]}
            >
              {t('export.guardPinPrompt')}
            </Text>
            <Pressable
              onPress={() => settle(false)}
              accessibilityRole="button"
              accessibilityLabel={t('common.close')}
              style={{
                width: 48,
                height: 48,
                borderRadius: 999,
                backgroundColor: theme.cardAlt,
                borderWidth: 1,
                borderColor: theme.border,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <AppIcon name="close" color={theme.text} size={20} />
            </Pressable>
          </View>

          <Text style={[styles.body, { color: theme.muted }, layout.textStyle]}>
            {t('export.guardConfirmNote')}
          </Text>

          {pinSet ? (
            <Field
              label={t('lock.pinTitle')}
              accessibilityHint={t('lock.pinHint')}
              value={pin}
              onChangeText={(next) => {
                setPin(next.replace(/[^0-9]/g, '').slice(0, 6));
                setMessage('');
              }}
              onSubmitEditing={() => void submitPin()}
              keyboardType="number-pad"
              maxLength={6}
              secureTextEntry
              autoFocus
              placeholder={t('lock.pinHint')}
              placeholderTextColor={theme.muted}
              inputStyle={[
                styles.input,
                {
                  color: theme.text,
                  borderColor: theme.border,
                  backgroundColor: theme.cardAlt,
                  // رمز PIN: أرقام دائماً LTR، والمحاذاة وسط الحقل
                  writingDirection: 'ltr',
                },
              ]}
            />
          ) : null}

          {message ? (
            <Text style={[styles.message, { color: theme.expense }, layout.textStyle]}>
              {message}
            </Text>
          ) : null}

          <View style={styles.actions}>
            {pinSet ? (
              <KeyboardActions>
                <Btn
                  label={t('lock.pinUnlock')}
                  onPress={() => void submitPin()}
                  disabled={busy}
                />
              </KeyboardActions>
            ) : null}
            {bioReady ? (
              <Btn
                label={t('export.guardBioBtn', { label: biometric?.label ?? t('bio.finger') })}
                variant={pinSet ? 'soft' : 'primary'}
                onPress={() => void runBiometric(biometric)}
                disabled={busy}
              />
            ) : null}
            <Btn label={t('common.cancel')} variant="ghost" onPress={() => settle(false)} />
          </View>
        </View>
        </AppKeyboardContainer>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 22,
  },
  sheet: {
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 12,
  },
  title: { fontSize: 18, fontWeight: '600' },
  body: { fontSize: 14, lineHeight: 22 },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 20,
    letterSpacing: 6,
    textAlign: 'center',
  },
  message: { fontSize: 13, fontWeight: '700' },
  actions: { gap: 8 },
});
