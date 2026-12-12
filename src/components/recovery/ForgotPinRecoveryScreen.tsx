/**
 * ForgotPinRecoveryScreen — standalone "I forgot my PIN, recover with the paper key"
 * screen (WS-H1, v3.9.0)
 *
 * Flow (docs/09-recovery-key.md §5.2):
 *   1. eight fields (5 Crockford characters each) with Latin-only input,
 *      automatic normalization of Arabic-Indic/Persian digits and a
 *      "paste the whole key" button that spreads the clipboard text;
 *   2. the group whose mod-37 check fails is painted red immediately, both while
 *      typing and after a refused unwrap (`RecoveryKeyError.groupIndex`);
 *   3. `recoverKeyRingWithRecoveryKey` returns the very 64-byte KeyRing — no new
 *      key material is created, so the encrypted data stays 100% intact;
 *   4. a new 4–6 digit PIN is chosen and confirmed, then the paper key is rotated
 *      through `rotateRecoveryKey` and the fresh key is shown once with the
 *      reassurance that the encrypted records were never rewritten.
 *
 * Self-contained by design: it does not touch `settings.tsx`, `LockGate.tsx`,
 * `package.json` or the three frozen crypto files. `onApplyNewPin` is the only
 * persistence door — this screen never writes a PIN or a KeyRing itself.
 *
 * The recovered KeyRing buffer is handed to `onApplyNewPin` and is deliberately
 * NOT zeroized here: the host may keep that reference as the active space key,
 * and wiping it after the hand-off would destroy the app's only working key.
 */

import React from 'react';
import { ActivityIndicator, Text, TextInput, View, useWindowDimensions } from 'react-native';

import {
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
  validatePinFormat,
} from '../../lib/pin-crypto';
import { SafeClipboard, useTemporaryClipboard } from '../../lib/safe-clipboard';
import { useScreenCaptureGuard } from '../../lib/safe-screen-capture';
import {
  RECOVERY_GROUPS,
  RECOVERY_PRINTED_CHARS,
  crockfordValue,
  groupCheckValue,
  isRecoveryKeyError,
  isRecoverySlotError,
  isRecoveryStoreError,
  normalizeRecoveryInput,
  normalizeToGroups,
  recoverKeyRingWithRecoveryKey,
  rotateRecoveryKey,
  type ProvisionedRecoveryKey,
} from '../../security/recovery';
import {
  BackBar,
  Btn,
  Card,
  ProgressBar,
  Screen,
  SectionTitle,
  borderWidth,
  radius,
  spacing,
  touch,
  typography,
  useAppLayout,
  useTheme,
} from '../ui';
import { RecoveryKeyGroups } from './RecoveryKeyGroups';

const SCREEN_CAPTURE_KEY = 'mahfazati.recovery.forgot';
const GROUP_COLUMNS_TABLET = 4;
const GROUP_COLUMNS_PHONE = 2;
const TABLET_BREAKPOINT = 768;

/** Arabic-first copy (see the file header for the i18n migration note). */
const COPY = {
  title: 'استعادة رمز PIN',
  intro:
    'أدخل مفتاح الطوارئ الورقي كاملاً: 8 مجموعات × 5 محارف. تُطبَّع الأرقام العربية والفارسية تلقائياً، والتدقيق يحدث قبل أي محاولة فكّ تغليف.',
  paste: 'لصق المفتاح كاملاً',
  pasteEmpty: 'الحافظة فارغة أو غير متاحة — الصق المفتاح أو أدخله يدوياً.',
  pasteDone: 'تم لصق المفتاح كاملاً — راجعه ثم تابع.',
  submit: 'فكّ المفتاح واستعد الوصول',
  working: 'جارٍ تدقيق المفتاح وفكّ التغليف…',
  workingNote: 'كل شيء على هذا الجهاز — لا خادم ولا اتصال.',
  newPinTitle: 'اختر رمز PIN جديداً',
  newPinNote: `رمز من ${PIN_MIN_LENGTH} إلى ${PIN_MAX_LENGTH} أرقام. يعمل على أي جهاز، ولا يعتمد على وجود مستشعر بصمة.`,
  newPinLabel: 'رمز PIN الجديد',
  confirmLabel: 'تأكيد الرمز الجديد',
  pinInvalid: `أدخل أرقاماً فقط، من ${PIN_MIN_LENGTH} إلى ${PIN_MAX_LENGTH} رقماً.`,
  pinMismatch: 'الرمزان غير متطابقين.',
  noKeyRing: 'لا يوجد مفتاح مستعاد في الذاكرة — أعد إدخال مفتاح الورق.',
  applyPin: 'تعيين الرمز ومتابعة',
  rotating: 'جارٍ تعيين الرمز وتدوير مفتاح الورق…',
  dataSafe:
    'بياناتك المشفّرة سليمة 100%: الاستعادة أعادت فتح نفس مفتاح التشفير، ولم تُعَد كتابة أي سجل ولم يُفقد أي شيء.',
  newKeyTitle: 'مفتاح الورق الجديد',
  newKeyNote: 'ورقتك القديمة أصبحت بلا قيمة بعد التدوير — احفظ هذه الورقة الجديدة في مكان خاص.',
  rotateFailedTitle: 'تمت الاستعادة، وفشل تدوير الورق',
  rotateFailedBody:
    'أُعيد الوصول إلى بياناتك وحُفظ رمز PIN الجديد، لكن تدوير مفتاح الورق لم يكتمل. مفتاحك القديم ما زال صالحاً — أعد المحاولة الآن أو لاحقاً من الإعدادات.',
  retryRotation: 'إعادة محاولة تدوير مفتاح الورق',
  finish: 'إنهاء',
  cancel: 'إلغاء',
  copied: 'منسوخ — يُمسح بعد',
  copy: 'نسخ مؤقت لمدة 60 ثانية',
  copyUnavailable: 'النسخ غير متاح على هذا الجهاز — انقل المفتاح يدوياً.',
  readHint: 'المجموعات مرقّمة من 1 إلى 8، وتُقرأ من اليسار إلى اليمين.',
} as const;

type RecoveryStep = 'key' | 'working' | 'newPin' | 'rotating' | 'done';

type GroupFieldStatus = 'empty' | 'partial' | 'ok' | 'bad';

export interface ForgotPinRecoveryScreenProps {
  /** Space whose recovery slot is opened. */
  spaceId: string;
  /**
   * Persist the recovered KeyRing with the new PIN (the only write this screen
   * delegates). Rejecting keeps the user on the PIN step with an error.
   */
  onApplyNewPin: (keyRing: Uint8Array, newPin: string) => void | Promise<void>;
  /** Leave without recovering anything. */
  onCancel: () => void;
  /** Finish: the rotated paper key, or `null` when the rotation failed. */
  onComplete: (provisioned: ProvisionedRecoveryKey | null) => void;
}

/** mod-37 status of one printed group; never throws (partial input is legal). */
function groupStatus(value: string, groupIndex: number): GroupFieldStatus {
  const normalized = normalizeRecoveryInput(value);
  if (normalized.length === 0) return 'empty';
  if (normalized.length < 5) return 'partial';
  const group = normalized.slice(0, 5);
  try {
    const expected = groupCheckValue(group.slice(0, 4), groupIndex + 1);
    const actual = crockfordValue(group.charAt(4));
    return actual !== null && actual === expected ? 'ok' : 'bad';
  } catch {
    return 'bad';
  }
}

function describeRecoveryError(error: unknown): string {
  if (isRecoveryKeyError(error)) {
    switch (error.code) {
      case 'empty':
        return 'لم تُدخل أي محرف.';
      case 'wrong-length':
        return `المفتاح غير كامل — يجب أن يكون ${RECOVERY_PRINTED_CHARS} محرفاً.`;
      case 'excluded-u':
        return 'الحرف U غير موجود في مفتاح الاسترداد — راجع الورقة.';
      case 'invalid-character':
        return 'أحد المحارف ليس من أبجدية المفتاح (Base32 Crockford).';
      case 'check-failed':
        return 'فشل تدقيق mod-37 — أحد المحارف مكتوب خطأً.';
      default:
        return 'المفتاح غير صحيح.';
    }
  }
  if (isRecoveryStoreError(error)) {
    switch (error.code) {
      case 'slot-missing':
        return 'لا يوجد مفتاح طوارئ محفوظ لهذه المساحة على هذا الجهاز.';
      case 'storage-unavailable':
        return 'مخزن الجهاز الآمن غير متاح الآن — أعد المحاولة.';
      case 'invalid-space-id':
        return 'معرّف المساحة غير صالح.';
      case 'metadata-malformed':
      case 'verification-failed':
        return 'سجلّ مفتاح الطوارئ على هذا الجهاز تالف — تعذّر فتحه.';
      default:
        return 'تعذّر فكّ المفتاح على هذا الجهاز.';
    }
  }
  if (isRecoverySlotError(error)) {
    return 'سجلّ مفتاح الطوارئ على هذا الجهاز غير صالح أو لا ينتمي لهذه المساحة.';
  }
  return 'تعذّر فكّ المفتاح على هذا الجهاز.';
}

export function ForgotPinRecoveryScreen({
  spaceId,
  onApplyNewPin,
  onCancel,
  onComplete,
}: ForgotPinRecoveryScreenProps) {
  const theme = useTheme();
  const layout = useAppLayout();
  const { textAlign: alignText, writingDirection } = layout;
  const { width } = useWindowDimensions();
  const columns = width >= TABLET_BREAKPOINT ? GROUP_COLUMNS_TABLET : GROUP_COLUMNS_PHONE;

  const [step, setStep] = React.useState<RecoveryStep>('key');
  const [fields, setFields] = React.useState<string[]>(() =>
    Array.from({ length: RECOVERY_GROUPS }, () => '')
  );
  const [badGroups, setBadGroups] = React.useState<number[]>([]);
  const [keyError, setKeyError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [newPin, setNewPin] = React.useState('');
  const [confirmPin, setConfirmPin] = React.useState('');
  const [pinError, setPinError] = React.useState<string | null>(null);
  const [rotated, setRotated] = React.useState<ProvisionedRecoveryKey | null>(null);
  const [rotationFailed, setRotationFailed] = React.useState(false);

  const keyRingRef = React.useRef<Uint8Array | null>(null);
  const fieldsRef = React.useRef<Array<React.ComponentRef<typeof TextInput> | null>>([]);
  const mountedRef = React.useRef(true);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // Never zeroize here: after `onApplyNewPin` the host may own this buffer.
      keyRingRef.current = null;
    };
  }, []);

  const keyShown = step === 'done' && rotated !== null;
  useScreenCaptureGuard(keyShown, SCREEN_CAPTURE_KEY);

  const clipboard = useTemporaryClipboard(keyShown ? (rotated?.formatted ?? null) : null, {
    normalize: normalizeRecoveryInput,
  });

  const renderedGroups = React.useMemo(
    () => (rotated ? normalizeToGroups(rotated.formatted) : []),
    [rotated]
  );

  const setField = React.useCallback((index: number, text: string) => {
    const normalized = normalizeRecoveryInput(text).slice(0, 5);
    setFields((previous) => {
      const next = [...previous];
      next[index] = normalized;
      return next;
    });
    setBadGroups((previous) => previous.filter((value) => value !== index + 1));
    setKeyError(null);
    if (normalized.length === 5 && index < RECOVERY_GROUPS - 1) {
      fieldsRef.current[index + 1]?.focus();
    }
  }, []);

  const pasteWholeKey = React.useCallback(async () => {
    const text = await SafeClipboard.readText();
    const normalized = normalizeRecoveryInput(text ?? '');
    if (normalized.length === 0) {
      setNotice(COPY.pasteEmpty);
      return;
    }
    const keyChars = normalized.slice(0, RECOVERY_PRINTED_CHARS);
    setFields(
      Array.from({ length: RECOVERY_GROUPS }, (_, index) => keyChars.slice(index * 5, index * 5 + 5))
    );
    setBadGroups([]);
    setKeyError(null);
    setNotice(
      keyChars.length === RECOVERY_PRINTED_CHARS
        ? COPY.pasteDone
        : `اللصق أعطى ${keyChars.length} من ${RECOVERY_PRINTED_CHARS} محرفاً — أكمل الباقي يدوياً.`
    );
  }, []);

  const submitKey = React.useCallback(async () => {
    if (step !== 'key') return;
    const joined = normalizeRecoveryInput(fields.join(''));
    if (joined.length !== RECOVERY_PRINTED_CHARS) {
      setBadGroups(
        fields
          .map((value, index) => (groupStatus(value, index) === 'bad' ? index + 1 : 0))
          .filter((value) => value > 0)
      );
      setKeyError(
        `المفتاح غير مكتمل: ${joined.length} من ${RECOVERY_PRINTED_CHARS} محرفاً — أكمل المجموعات الناقصة.`
      );
      return;
    }

    setStep('working');
    setKeyError(null);
    setNotice(null);
    try {
      const keyRing = await recoverKeyRingWithRecoveryKey(spaceId, joined);
      if (!mountedRef.current) return;
      keyRingRef.current = keyRing;
      setBadGroups([]);
      setStep('newPin');
    } catch (error) {
      if (!mountedRef.current) return;
      if (isRecoveryKeyError(error) && error.groupIndex !== null) {
        setBadGroups([error.groupIndex]);
      }
      setKeyError(describeRecoveryError(error));
      setStep('key');
    }
  }, [fields, spaceId, step]);

  const rotateKey = React.useCallback(
    async (keyRing: Uint8Array) => {
      setStep('rotating');
      try {
        const rotatedKey = await rotateRecoveryKey(spaceId, keyRing);
        if (!mountedRef.current) return;
        keyRingRef.current = null;
        setRotated(rotatedKey);
        setRotationFailed(false);
        setNewPin('');
        setConfirmPin('');
        setPinError(null);
        setStep('done');
      } catch {
        if (!mountedRef.current) return;
        // The host already has the KeyRing and the new PIN, so access is safe;
        // the old paper still works and a later retry can rotate again.
        setRotationFailed(true);
        setRotated(null);
        setStep('done');
      }
    },
    [spaceId]
  );

  const applyNewPin = React.useCallback(async () => {
    const keyRing = keyRingRef.current;
    if (!keyRing) {
      setPinError(COPY.noKeyRing);
      return;
    }
    if (!validatePinFormat(newPin)) {
      setPinError(COPY.pinInvalid);
      return;
    }
    if (newPin !== confirmPin) {
      setPinError(COPY.pinMismatch);
      return;
    }
    setPinError(null);
    setStep('rotating');
    try {
      await onApplyNewPin(keyRing, newPin);
    } catch {
      if (!mountedRef.current) return;
      setPinError('تعذّر حفظ رمز PIN الجديد — لم يتغيّر شيء، أعد المحاولة.');
      setStep('newPin');
      return;
    }
    if (!mountedRef.current) return;
    // The PIN is applied; drop it from this screen's state before rotating.
    setNewPin('');
    setConfirmPin('');
    await rotateKey(keyRing);
  }, [confirmPin, newPin, onApplyNewPin, rotateKey]);

  const finish = React.useCallback(() => {
    onComplete(rotated);
  }, [onComplete, rotated]);

  const handleBack = React.useCallback(() => {
    if (step === 'key') {
      onCancel();
      return;
    }
    if (step === 'newPin') {
      setPinError(null);
      setNewPin('');
      setConfirmPin('');
      // The host never received this buffer, so simply drop the reference.
      keyRingRef.current = null;
      setStep('key');
      return;
    }
    if (step === 'done') {
      finish();
    }
  }, [finish, onCancel, step]);

  const fieldBase = {
    backgroundColor: theme.name === 'light' ? theme.card : theme.cardAlt,
    borderColor: theme.cardBorder ?? theme.border,
    color: theme.text,
    borderWidth: borderWidth.default,
    borderRadius: radius.input,
    paddingHorizontal: spacing[2],
    minHeight: Math.max(touch.comfortable, 52),
    fontSize: 17,
    fontFamily: typography.fontFamily.mono,
    letterSpacing: 1.5,
    writingDirection: 'ltr' as const,
    textAlign: 'center' as const,
  };

  const pinFieldBase = {
    backgroundColor: theme.name === 'light' ? theme.card : theme.cardAlt,
    borderColor: theme.cardBorder ?? theme.border,
    color: theme.text,
    borderWidth: borderWidth.default,
    borderRadius: radius.input,
    paddingHorizontal: spacing[3],
    minHeight: Math.max(touch.comfortable, 52),
    fontSize: 20,
    letterSpacing: 8,
    fontFamily: typography.fontFamily.mono,
    writingDirection: 'ltr' as const,
    textAlign: 'center' as const,
  };

  const renderKeyFields = () => {
    const rows: number[][] = [];
    for (let index = 0; index < RECOVERY_GROUPS; index += columns) {
      rows.push(
        Array.from({ length: Math.min(columns, RECOVERY_GROUPS - index) }, (_, offset) => index + offset)
      );
    }
    return (
      <View style={{ gap: spacing[3] }}>
        {rows.map((row) => (
          <View key={`row-${row[0]}`} style={{ flexDirection: 'row', gap: spacing[2] }}>
            {row.map((index) => {
              const status = groupStatus(fields[index] ?? '', index);
              const isBad = status === 'bad' || badGroups.includes(index + 1);
              const isOk = status === 'ok';
              return (
                <View key={`group-${index}`} style={{ flex: 1, minWidth: 0, gap: 4 }}>
                  <Text
                    style={{
                      color: isBad ? theme.danger : isOk ? theme.primary : theme.muted,
                      fontSize: 11.5,
                      fontWeight: '800',
                      textAlign: alignText,
                      writingDirection,
                    }}
                  >
                    {`المجموعة ${index + 1}`}
                  </Text>
                  <TextInput
                    ref={(node) => {
                      fieldsRef.current[index] = node;
                    }}
                    value={fields[index] ?? ''}
                    onChangeText={(text) => setField(index, text)}
                    placeholder="XXXXX"
                    placeholderTextColor={theme.muted}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={5}
                    accessibilityLabel={`المجموعة ${index + 1}`}
                    style={[
                      fieldBase,
                      {
                        borderColor: isBad
                          ? theme.danger
                          : isOk
                            ? theme.primary
                            : (theme.cardBorder ?? theme.border),
                        borderWidth: isBad ? borderWidth.focus : borderWidth.default,
                      },
                    ]}
                  />
                </View>
              );
            })}
          </View>
        ))}
      </View>
    );
  };

  const renderKeyStep = () => (
    <>
      <SectionTitle>{COPY.title}</SectionTitle>
      <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 21, textAlign: alignText, writingDirection }}>
        {COPY.intro}
      </Text>
      <Card style={{ gap: spacing[3] }}>
        {renderKeyFields()}
        {keyError ? (
          <Text style={{ color: theme.danger, fontSize: 12.5, lineHeight: 20, textAlign: alignText, writingDirection }}>
            {keyError}
          </Text>
        ) : null}
        {notice ? (
          <Text style={{ color: theme.muted, fontSize: 12.5, lineHeight: 20, textAlign: alignText, writingDirection }}>
            {notice}
          </Text>
        ) : null}
        <Btn label={COPY.paste} variant="soft" icon="📋" onPress={() => void pasteWholeKey()} />
      </Card>
      <Btn label={COPY.submit} onPress={() => void submitKey()} icon="🔓" />
      <Btn label={COPY.cancel} variant="ghost" onPress={onCancel} />
    </>
  );

  const renderWorking = () => (
    <Card style={{ gap: spacing[4], alignItems: 'center', paddingVertical: spacing[8] }}>
      <ActivityIndicator color={theme.primary} size="large" />
      <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800', textAlign: 'center', writingDirection }}>
        {COPY.working}
      </Text>
      <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: 'center', writingDirection }}>
        {COPY.workingNote}
      </Text>
    </Card>
  );

  const renderNewPin = () => (
    <>
      <SectionTitle>{COPY.newPinTitle}</SectionTitle>
      <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 21, textAlign: alignText, writingDirection }}>
        {COPY.newPinNote}
      </Text>
      <Card style={{ gap: spacing[3] }}>
        <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: alignText, writingDirection }}>
          {COPY.newPinLabel}
        </Text>
        <TextInput
          value={newPin}
          onChangeText={(text) => {
            setNewPin(text.replace(/[^0-9]/g, ''));
            setPinError(null);
          }}
          placeholder="••••••"
          placeholderTextColor={theme.muted}
          secureTextEntry
          keyboardType="number-pad"
          maxLength={PIN_MAX_LENGTH}
          accessibilityLabel={COPY.newPinLabel}
          style={[pinFieldBase, { borderColor: pinError ? theme.danger : (theme.cardBorder ?? theme.border) }]}
        />
        <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: alignText, writingDirection }}>
          {COPY.confirmLabel}
        </Text>
        <TextInput
          value={confirmPin}
          onChangeText={(text) => {
            setConfirmPin(text.replace(/[^0-9]/g, ''));
            setPinError(null);
          }}
          placeholder="••••••"
          placeholderTextColor={theme.muted}
          secureTextEntry
          keyboardType="number-pad"
          maxLength={PIN_MAX_LENGTH}
          accessibilityLabel={COPY.confirmLabel}
          style={[pinFieldBase, { borderColor: pinError ? theme.danger : (theme.cardBorder ?? theme.border) }]}
        />
        {pinError ? (
          <Text style={{ color: theme.danger, fontSize: 12.5, lineHeight: 20, textAlign: alignText, writingDirection }}>
            {pinError}
          </Text>
        ) : null}
        <Btn label={COPY.applyPin} onPress={() => void applyNewPin()} icon="✓" />
      </Card>
    </>
  );

  const renderDone = () =>
    rotated ? (
      <>
        <Card tone="primary" style={{ gap: spacing[3], borderRadius: radius.cardLarge, padding: spacing[5] }}>
          <Text style={{ color: theme.onPrimary, fontSize: 19, fontWeight: '900', textAlign: alignText, writingDirection }}>
            {COPY.dataSafe}
          </Text>
        </Card>
        <SectionTitle>{COPY.newKeyTitle}</SectionTitle>
        <Card style={{ gap: spacing[3], borderColor: theme.gold }}>
          <RecoveryKeyGroups groups={renderedGroups} highlightedGroups={[]} />
          <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText, writingDirection }}>
            {COPY.readHint}
          </Text>
          <Text style={{ color: theme.gold, fontSize: 12.5, fontWeight: '800', lineHeight: 20, textAlign: alignText, writingDirection }}>
            {COPY.newKeyNote}
          </Text>
        </Card>
        <Btn
          label={clipboard.copied ? `${COPY.copied} ${clipboard.secondsLeft} ثانية` : COPY.copy}
          variant={clipboard.copied ? 'soft' : 'primary'}
          icon={clipboard.copied ? '⏳' : '📋'}
          onPress={clipboard.copy}
        />
        {clipboard.copied ? (
          <ProgressBar value={clipboard.secondsLeft / clipboard.totalSeconds} color={theme.gold} />
        ) : null}
        {clipboard.unavailable ? (
          <Text style={{ color: theme.danger, fontSize: 12.5, textAlign: alignText, writingDirection }}>
            {COPY.copyUnavailable}
          </Text>
        ) : null}
        <Btn label={COPY.finish} onPress={finish} />
      </>
    ) : (
      <>
        <Card style={{ gap: spacing[3], borderColor: theme.danger }}>
          <Text style={{ color: theme.danger, fontSize: 17, fontWeight: '900', textAlign: alignText, writingDirection }}>
            {COPY.rotateFailedTitle}
          </Text>
          <Text style={{ color: theme.text, fontSize: 13, lineHeight: 21, textAlign: alignText, writingDirection }}>
            {COPY.rotateFailedBody}
          </Text>
        </Card>
        <Btn
          label={COPY.retryRotation}
          onPress={() => {
            const keyRing = keyRingRef.current;
            if (keyRing) void rotateKey(keyRing);
          }}
          icon="🔄"
        />
        <Btn label={COPY.finish} variant="ghost" onPress={finish} />
      </>
    );

  return (
    <Screen keyboardAvoiding>
      <BackBar
        title={COPY.title}
        onBack={step === 'working' || step === 'rotating' ? () => undefined : handleBack}
      />
      {step === 'key' ? renderKeyStep() : null}
      {step === 'working' ? renderWorking() : null}
      {step === 'newPin' ? renderNewPin() : null}
      {step === 'rotating' ? renderWorking() : null}
      {step === 'done' ? renderDone() : null}
    </Screen>
  );
}

export default ForgotPinRecoveryScreen;
