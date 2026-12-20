import { KeyboardActions } from './KeyboardScrollView';
import { AppIcon } from './AppIcon';
// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * 🔐 `PINSetupModal` — نافذة ضبط/تغيير/إزالة رمز القفل، متمركزة **في النصف العلوي**
 * من الشاشة فوق لوحة الأرقام (v3.9.2).
 *
 * العطل الذي أُصلح (لقطتا الميدان 27.png و28.png): نموذج الرمز كان يُعرض في مكانه
 * داخل صفحة الإعدادات الطويلة، فحين تُفتح لوحة الأرقام تغطّي حقل «الرمز الجديد»
 * وحقل «تأكيد الرمز» وزر «حفظ» بالكامل — فلا يستطيع المستخدم إكمال ضبط القفل.
 *
 * الحل: نافذة مخصّصة مستقلة:
 *  - `AppKeyboardContainer` هي الحاضنة: ارتفاع لوحة المفاتيح يُقاس ويُضاف حشو سفلي
 *    ديناميكي (`keyboardHeight + insets.bottom + 28`)، والحقل المركَّز يُمرَّر تلقائياً.
 *  - البطاقة تبدأ من أعلى الشاشة (`justifyContent: 'flex-start'`) مع
 *    `paddingTop: insets.top + 32`، فتبقى العناصر الثلاثة **كلها** مكشوفة 100%
 *    فوق اللوحة على الهاتف والتابلت (Redmi Pad 2 بحدود `1280×800`).
 *  - أهداف اللمس ≥ 48dp، وزر «حفظ الرمز» بارز (`minHeight: 50`)، و«Done/Enter» في
 *    حقل التأكيد يحفظ فوراً.
 *
 * الهوية: Royal Emerald / Royal Ivory من `useTheme()` وحده، والعربية/الإنجليزية من
 * `useI18n()`، والاتجاه من `useAppLayout()` — لا لون ولا اتجاه مثبّت هنا.
 * ولا تُكتب أرقام الرمز في أي سجل: تُمسح من الحالة فور النجاح أو الإغلاق.
 */
import React from 'react';
import { Keyboard, Pressable, View } from 'react-native';
import { Modal } from './AppModal';
import { Text } from './AppText';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppKeyboardContainer } from './AppKeyboardContainer';
import { Btn, Field, useAppLayout, useTheme } from './ui';
import { useI18n } from '../lib/i18n';
import { useCloseOnAppStateLoss } from '../lib/app-state-close';
import {
  PIN_MAX_LENGTH,
  changePin,
  clearPin,
  removeVerifiedPin,
  setPin,
  validatePinFormat,
  verifyPin,
} from '../lib/pin-access';
import { NEW_PIN_MIN_LENGTH, normalizeDigits } from '../security/pin/normalizePin';
import { flags } from '../core/flags';
import {
  changePinMigration,
  getDefaultEnvelopeStateStore,
  removePinMigration,
} from '../security/migration/envelopeMigration';
import { getProfileScope } from '../lib/storage';
import { borderWidth, radius, spacing, touch } from '../theme/design-tokens';

/** نوع العملية التي تُنفَّذ في النافذة */
export type PinSetupMode = 'set' | 'change' | 'remove';

export interface PINSetupModalProps {
  visible: boolean;
  mode: PinSetupMode;
  /** إغلاق بلا حفظ (يُعاد إلى الشاشة) */
  onClose: () => void;
  /** نجاح العملية — تُمرَّر الوضعية المنفَّذة كي تحدّث الشاشة حالتها ورسائلها */
  onDone: (mode: PinSetupMode) => void;
}

/** مفاتيح عناوين النافذة حسب العملية */
const TITLE_KEYS: Readonly<Record<PinSetupMode, string>> = {
  set: 'security.pin.modalTitleSet',
  change: 'security.pin.modalTitleChange',
  remove: 'security.pin.modalTitleRemove',
};

/** رسالة الحقل الوصفي لكل عملية */
const NOTE_KEYS: Readonly<Record<PinSetupMode, string>> = {
  set: 'security.pin.note',
  change: 'security.pin.noteChange',
  remove: 'security.pin.noteRemove',
};

/**
 * Re-wrap the key envelope after the PIN itself has already changed.
 * Only S3_COMMITTED owns the source keys, so lower states are left untouched.
 * Throws when the committed envelope cannot be re-wrapped; the caller keeps the
 * old/new PIN pair and offers an immediate retry without changing the PIN again.
 */
export async function syncPinEnvelopeAfterChange(
  oldPin: string,
  newPin: string
): Promise<void> {
  if (!flags.keyEnvelopeV1) return;
  const scope = getProfileScope();
  if (!scope) return;
  const store = getDefaultEnvelopeStateStore();
  const row = await store.get(scope);
  if (row?.state === 'S3_COMMITTED') {
    await changePinMigration(store, scope, oldPin, newPin);
  }
}

/**
 * Unwrap and restore the legacy keys (S3_COMMITTED -> S0_LEGACY) before the PIN
 * record is cleared. Any failure preserves both the PIN and the committed row.
 * Returns true only when a committed envelope was actually unwrapped.
 */
export async function unwrapPinEnvelopeBeforeRemoval(pin: string): Promise<boolean> {
  if (!flags.keyEnvelopeV1) return false;
  const scope = getProfileScope();
  if (!scope) return false;
  const store = getDefaultEnvelopeStateStore();
  const row = await store.get(scope);
  if (row?.state !== 'S3_COMMITTED') return false;
  if (!(await verifyPin(pin))) throw new Error('pin-wrong');
  await removePinMigration(store, scope, pin);
  return true;
}

export function PINSetupModal({
  visible,
  mode,
  onClose,
  onDone,
}: PINSetupModalProps): React.JSX.Element | null {
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();

  const [current, setCurrent] = React.useState('');
  const [next, setNext] = React.useState('');
  const [confirm, setConfirm] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState('');
  /** True only after a successful PIN change whose envelope re-wrap failed. */
  const [envelopeRetry, setEnvelopeRetry] = React.useState(false);

  const busyRef = React.useRef(false);
  const envelopeRetryRef = React.useRef(false);
  const pendingEnvelopeRef = React.useRef<{ current: string; next: string } | null>(null);

  /** مسح كل الأرقام من الذاكرة — يُستدعى عند الإغلاق وبعد أي نتيجة */
  const resetFields = React.useCallback(() => {
    setCurrent('');
    setNext('');
    setConfirm('');
    setMessage('');
    pendingEnvelopeRef.current = null;
    envelopeRetryRef.current = false;
    setEnvelopeRetry(false);
  }, []);

  // إغلاق النافذة عند خروج التطبيق: لا يبقى حقل رمز فوق شاشة القفل بعد العودة
  useCloseOnAppStateLoss(() => {
    if (busyRef.current || envelopeRetryRef.current) return;
    resetFields();
    onClose();
  }, visible);

  const close = React.useCallback(() => {
    if (busyRef.current || envelopeRetryRef.current) return;
    resetFields();
    onClose();
  }, [onClose, resetFields]);

  const submit = React.useCallback(async () => {
    if (busyRef.current || envelopeRetryRef.current) return;
    setMessage('');
    const wantsNewPin = mode !== 'remove';
    if (wantsNewPin && (next.length < NEW_PIN_MIN_LENGTH || !validatePinFormat(next))) {
      setMessage(t('security.pin.newInvalid'));
      return;
    }
    if (wantsNewPin && next !== confirm) {
      setMessage(t('security.pin.mismatch'));
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      Keyboard.dismiss();
      if (mode === 'set') {
        await setPin(next);
      } else if (mode === 'change') {
        const ok = await changePin(current, next);
        if (!ok) {
          setMessage(t('security.pin.wrong'));
          return;
        }
        // مزامنة تغيير رمز الدخول مع مغلف المفاتيح (KeyEnvelope) إن كان مفعّلاً والمساحة في الحالة S3_COMMITTED
        try {
          await syncPinEnvelopeAfterChange(current, next);
        } catch {
          // The PIN itself is already saved. Keep the old/new pair for the retry
          // button and never call changePin again (the old PIN is now invalid).
          pendingEnvelopeRef.current = { current, next };
          envelopeRetryRef.current = true;
          setEnvelopeRetry(true);
          setMessage(t('security.pin.envelopeUpdateFailed'));
          return;
        }
      } else {
        let unwrapped = false;
        try {
          unwrapped = await unwrapPinEnvelopeBeforeRemoval(current);
        } catch (error) {
          if (error instanceof Error && error.message === 'pin-wrong') {
            setMessage(t('security.pin.wrong'));
          } else {
            setMessage(t('security.pin.removeEnvelopeFailed'));
          }
          return;
        }
        if (unwrapped) {
          // The PIN was verified by unwrapPinEnvelopeBeforeRemoval before S0 was restored.
          await clearPin();
        } else {
          const ok = await removeVerifiedPin(current);
          if (!ok) {
            setMessage(t('security.pin.wrong'));
            return;
          }
        }
      }
      resetFields();
      busyRef.current = false;
      setBusy(false);
      onDone(mode);
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      setMessage(code === 'pin-removal-unverified' ? t('security.pin.removalUnverified')
        : code === 'pin-timeout' ? t('lock.timeout')
        : code === 'pin-exists' ? t('security.pin.wrong') : t('security.pin.failed'));
    } finally {
      if (busyRef.current) { busyRef.current = false; setBusy(false); }
    }
  }, [confirm, current, mode, next, onDone, resetFields, t]);

  const retryEnvelope = React.useCallback(async () => {
    const pending = pendingEnvelopeRef.current;
    if (busyRef.current || !pending) return;
    busyRef.current = true;
    setBusy(true);
    setMessage('');
    try {
      await syncPinEnvelopeAfterChange(pending.current, pending.next);
      resetFields();
      busyRef.current = false;
      setBusy(false);
      onDone('change');
    } catch {
      setMessage(t('security.pin.envelopeUpdateFailed'));
    } finally {
      if (busyRef.current) {
        busyRef.current = false;
        setBusy(false);
      }
    }
  }, [onDone, resetFields, t]);

  if (!visible) return null;

  const showsCurrent = mode !== 'set';
  const showsNew = mode !== 'remove';

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={close}
      statusBarTranslucent
    >
      {/*
        الحاضنة تملأ الشاشة، والمحتوى يبدأ من الأعلى (لا من الوسط): بطاقة الرمز
        القصيرة تبقى كاملة فوق اللوحة، ولا تُدفع خارج الشاشة عند ظهورها.
      */}
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' }}>
        <AppKeyboardContainer
          style={{ flex: 1 }}
          extraBottom={28}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: 'flex-start',
            paddingHorizontal: spacing[4],
            paddingTop: insets.top + 32,
          }}
        >
          <View
            accessibilityViewIsModal
            style={{
              width: '100%',
              maxWidth: 540,
              alignSelf: 'center',
              backgroundColor: theme.card,
              borderRadius: radius.modal,
              borderWidth: borderWidth.default,
              borderColor: theme.border,
              padding: spacing[4],
              gap: spacing[3],
            }}
          >
            {/* الترويسة: عنوان العملية + إغلاق بهدف لمس ≥ 48dp */}
            <View style={[rowStyle, { alignItems: 'center', gap: spacing[2] }]}>
              <AppIcon name="lock-keyhole" color={theme.primary} size={24} />
              <Text
                style={[
                  textStyle,
                  { flex: 1, color: theme.text, fontSize: 18, fontWeight: '600' },
                ]}
              >
                {t(TITLE_KEYS[mode])}
              </Text>
              <Pressable
                onPress={close}
                disabled={busy || envelopeRetry}
                accessibilityRole="button"
                accessibilityLabel={t('common.close')}
                style={({ pressed }) => ({
                  width: touch.min,
                  height: touch.min,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: radius.pill,
                  backgroundColor: theme.cardAlt,
                  borderWidth: borderWidth.default,
                  borderColor: theme.cardBorder ?? theme.border,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <AppIcon name="close" color={theme.primary} size={20} />
              </Pressable>
            </View>

            <Text style={[textStyle, { color: theme.muted, fontSize: 14, lineHeight: 22 }]}>
              {t(NOTE_KEYS[mode])}
            </Text>

            {showsCurrent ? (
              <Field
                label={t('security.pin.current')}
                accessibilityLabel={t('security.pin.current')}
                value={current}
                onChangeText={(text) => {
                  setCurrent(normalizeDigits(text).replace(/[^0-9]/g, ''));
                  setMessage('');
                }}
                keyboardType="number-pad"
                secureTextEntry
                editable={!envelopeRetry}
                maxLength={PIN_MAX_LENGTH}
                autoFocus
                textContentType="oneTimeCode"
                placeholder={t('lock.pinHint')}
              />
            ) : null}

            {showsNew ? (
              <>
                <Field
                  label={t('security.pin.new')}
                  accessibilityLabel={t('security.pin.new')}
                  value={next}
                  onChangeText={(text) => {
                    setNext(normalizeDigits(text).replace(/[^0-9]/g, ''));
                    setMessage('');
                  }}
                  keyboardType="number-pad"
                  secureTextEntry
                  editable={!envelopeRetry}
                  maxLength={PIN_MAX_LENGTH}
                  autoFocus={!showsCurrent}
                  placeholder={t('security.pin.newHint')}
                />
                <Field
                  label={t('security.pin.confirm')}
                  /**
                   * 🎯 v3.9.2: تسمية وصول صريحة لحقل التأكيد — قارئ الشاشة كان يقرأ
                   * الملصق البصري فقط بلا توضيح أنه الحقل الثاني للتأكيد.
                   */
                  accessibilityLabel={t('security.pin.confirmLabel')}
                  accessibilityHint={t('security.pin.confirmHint')}
                  value={confirm}
                  onChangeText={(text) => {
                    setConfirm(normalizeDigits(text).replace(/[^0-9]/g, ''));
                    setMessage('');
                  }}
                  keyboardType="number-pad"
                  secureTextEntry
                  editable={!envelopeRetry}
                  maxLength={PIN_MAX_LENGTH}
                  returnKeyType="done"
                  // الحفظ الفوري عند Done/Enter في حقل التأكيد
                  onSubmitEditing={() => void submit()}
                  placeholder={t('security.pin.newHint')}
                />
              </>
            ) : null}

            {message ? (
              <Text
                accessibilityLiveRegion="polite"
                style={[textStyle, { color: theme.expense, fontSize: 12, fontWeight: '800' }]}
              >
                {message}
              </Text>
            ) : null}

            {envelopeRetry ? (
              <Btn
                label={busy ? t('security.pin.saving') : t('security.pin.envelopeRetry')}
                icon="refresh"
                onPress={() => void retryEnvelope()}
                disabled={busy}
                style={{ minHeight: Math.max(50, touch.min) }}
              />
            ) : null}

            {/* زر الحفظ بارز (≥ 50dp) + إلغاء — هدفا لمس واضحان فوق اللوحة */}
            <KeyboardActions>
              <View style={[rowStyle, { gap: spacing[2] }]}>
                <Btn
                  label={t('common.cancel')}
                  variant="soft"
                  style={{ flex: 1 }}
                  onPress={close}
                  disabled={busy || envelopeRetry}
                />
                <Btn
                  label={busy ? t('security.pin.saving') : t('security.pin.saveLabel')}
                  style={{ flex: 1, minHeight: Math.max(50, touch.min) }}
                  onPress={() => void submit()}
                  disabled={busy || envelopeRetry}
                />
              </View>
            </KeyboardActions>

            <Text style={[textStyle, { color: theme.muted, fontSize: 10.5, textAlign: 'center' }]}>
              {showsNew ? t('security.pin.lengthNote') : t('lock.pinHint')}
            </Text>
          </View>
        </AppKeyboardContainer>
      </View>
    </Modal>
  );
}

export default PINSetupModal;
