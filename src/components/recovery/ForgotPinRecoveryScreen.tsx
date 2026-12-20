import { KeyboardActions, KeyboardField, KeyboardInput as TextInput } from '../KeyboardScrollView';
import { runPinGatedRecoveryAction } from '../../security/recovery';
import { NEW_PIN_MIN_LENGTH, normalizeDigits } from '../../security/pin/normalizePin';
/**
 * ForgotPinRecoveryScreen — standalone "I forgot my PIN, recover with the paper key"
 * screen (WS-H1, v3.9.0 — wired in WS-H2)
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
 * `onApplyNewPin` is the only persistence door — this screen never writes a PIN or
 * a KeyRing itself. In WS-H2 the host behind that door is
 * `applyRecoveredSpaceKeyAndPin`, which refuses a KeyRing that does not match this
 * device's stored space keys before writing anything.
 *
 * Every string comes from `useI18n()` (`recovery.*` keys, identical in `ar`/`en`).
 *
 * The recovered KeyRing buffer is handed to `onApplyNewPin` and is deliberately
 * NOT zeroized here: the host may keep that reference as the active space key,
 * and wiping it after the hand-off would destroy the app's only working key.
 */

import React from 'react';
import { ActivityIndicator, View, useWindowDimensions } from 'react-native';
import { Text } from '../AppText';

import {
  PIN_MAX_LENGTH,
  validatePinFormat,
} from '../../lib/pin-crypto';
import { useI18n } from '../../lib/i18n';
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

/** Every string of this screen, resolved from the active locale (WS-H2). */
function buildCopy(t: (key: string, vars?: Record<string, string | number>) => string) {
  return {
    title: t('recovery.forgot.title'),
    intro: t('recovery.forgot.intro'),
    paste: t('recovery.forgot.paste'),
    pasteEmpty: t('recovery.forgot.pasteEmpty'),
    pasteDone: t('recovery.forgot.pasteDone'),
    pastePartial: (n: number, total: number) => t('recovery.forgot.pastePartial', { n, total }),
    keyIncomplete: (n: number, total: number) => t('recovery.forgot.keyIncomplete', { n, total }),
    keyLength: t('recovery.error.keyLength', { total: RECOVERY_PRINTED_CHARS }),
    submit: t('recovery.forgot.submit'),
    working: t('recovery.forgot.working'),
    workingNote: t('recovery.forgot.workingNote'),
    newPinTitle: t('recovery.forgot.newPinTitle'),
    newPinNote: t('recovery.forgot.newPinNote', { min: NEW_PIN_MIN_LENGTH, max: PIN_MAX_LENGTH }),
    newPinLabel: t('recovery.forgot.newPinLabel'),
    confirmLabel: t('recovery.forgot.confirmLabel'),
    pinInvalid: t('recovery.pinInvalid', { min: NEW_PIN_MIN_LENGTH, max: PIN_MAX_LENGTH }),
    pinMismatch: t('recovery.pinMismatch'),
    noKeyRing: t('recovery.forgot.noKeyRing'),
    applyPin: t('recovery.forgot.applyPin'),
    dataSafe: t('recovery.forgot.dataSafe'),
    newKeyTitle: t('recovery.forgot.newKeyTitle'),
    newKeyNote: t('recovery.forgot.newKeyNote'),
    rotateFailedTitle: t('recovery.forgot.rotateFailedTitle'),
    rotateFailedBody: t('recovery.forgot.rotateFailedBody'),
    retryRotation: t('recovery.forgot.retryRotation'),
    pinSaveFailed: t('recovery.forgot.pinSaveFailed'),
    spaceMismatch: t('recovery.forgot.spaceMismatch'),
    finish: t('recovery.finish'),
    cancel: t('common.cancel'),
    copied: (secondsLeft: number) => t('recovery.clipboard.copiedSeconds', { n: secondsLeft }),
    copy: t('recovery.clipboard.copy'),
    copyUnavailable: t('recovery.clipboard.unavailable'),
    readHint: t('recovery.key.readHint'),
    groupLabel: (index: number) => `${t('recovery.challenge.group')} ${index}`,
    // error surface used by describeRecoveryError
    keyEmpty: t('recovery.error.keyEmpty'),
    keyExcludedU: t('recovery.error.keyExcludedU'),
    keyInvalidChar: t('recovery.error.keyInvalidChar'),
    keyCheckFailed: t('recovery.error.keyCheckFailed'),
    keyInvalid: t('recovery.error.keyInvalid'),
    slotMissing: t('recovery.error.slotMissing'),
    storageUnavailable: t('recovery.error.storageUnavailable'),
    invalidSpace: t('recovery.error.invalidSpace'),
    slotCorrupt: t('recovery.error.slotCorrupt'),
    slotForeign: t('recovery.error.slotForeign'),
    unlockFailed: t('recovery.error.unlockFailed'),
  };
}

type RecoveryCopy = ReturnType<typeof buildCopy>;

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

function describeRecoveryError(error: unknown, copy: RecoveryCopy): string {
  if (isRecoveryKeyError(error)) {
    switch (error.code) {
      case 'empty':
        return copy.keyEmpty;
      case 'wrong-length':
        return copy.keyLength;
      case 'excluded-u':
        return copy.keyExcludedU;
      case 'invalid-character':
        return copy.keyInvalidChar;
      case 'check-failed':
        return copy.keyCheckFailed;
      default:
        return copy.keyInvalid;
    }
  }
  if (isRecoveryStoreError(error)) {
    switch (error.code) {
      case 'slot-missing':
        return copy.slotMissing;
      case 'storage-unavailable':
        return copy.storageUnavailable;
      case 'invalid-space-id':
        return copy.invalidSpace;
      case 'metadata-malformed':
      case 'verification-failed':
        return copy.slotCorrupt;
      default:
        return copy.unlockFailed;
    }
  }
  if (isRecoverySlotError(error)) {
    return copy.slotForeign;
  }
  return copy.unlockFailed;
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
  const { t } = useI18n();
  const copy = React.useMemo(() => buildCopy(t), [t]);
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
      setNotice(copy.pasteEmpty);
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
        ? copy.pasteDone
        : copy.pastePartial(keyChars.length, RECOVERY_PRINTED_CHARS)
    );
  }, [copy]);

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
        copy.keyIncomplete(joined.length, RECOVERY_PRINTED_CHARS)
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
      setKeyError(describeRecoveryError(error, copy));
      setStep('key');
    }
  }, [copy, fields, spaceId, step]);

  const rotateKey = React.useCallback(
    async (keyRing: Uint8Array, pin: string) => {
      setStep('rotating');
      try {
        const rotatedKey = await runPinGatedRecoveryAction({
          spaceId, pin, action: 'rotate', run: grant => rotateRecoveryKey(spaceId, keyRing, grant),
        });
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
      setNewPin('');
      setConfirmPin('');
        setRotated(null);
        setStep('done');
      }
    },
    [spaceId]
  );

  const applyNewPin = React.useCallback(async () => {
    const keyRing = keyRingRef.current;
    if (!keyRing) {
      setPinError(copy.noKeyRing);
      return;
    }
    if (newPin.length < NEW_PIN_MIN_LENGTH || !validatePinFormat(newPin)) {
      setPinError(copy.pinInvalid);
      return;
    }
    if (newPin !== confirmPin) {
      setPinError(copy.pinMismatch);
      return;
    }
    setPinError(null);
    setStep('rotating');
    try {
      if (!rotationFailed) await onApplyNewPin(keyRing, newPin);
    } catch {
      if (!mountedRef.current) return;
      setPinError(copy.pinSaveFailed);
      setStep('newPin');
      return;
    }
    if (!mountedRef.current) return;
    // The PIN is applied; drop it from this screen's state before rotating.
    setNewPin('');
    setConfirmPin('');
    await rotateKey(keyRing, newPin);
  }, [copy, confirmPin, newPin, onApplyNewPin, rotateKey, rotationFailed]);

  const retryRotation = React.useCallback(() => {
    const keyRing = keyRingRef.current;
    if (keyRing) setStep('newPin');
  }, []);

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
                <KeyboardField key={`group-${index}`} style={{ flex: 1, minWidth: 0, gap: 4 }}>
                  <Text
                    style={{
                      color: isBad ? theme.danger : isOk ? theme.primary : theme.muted,
                      fontSize: 11.5,
                      fontWeight: '800',
                      textAlign: alignText,
                      writingDirection,
                    }}
                  >
                    {copy.groupLabel(index + 1)}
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
                    accessibilityLabel={copy.groupLabel(index + 1)}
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
                </KeyboardField>
              );
            })}
          </View>
        ))}
      </View>
    );
  };

  const renderKeyStep = () => (
    <>
      <SectionTitle>{copy.title}</SectionTitle>
      <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 21, textAlign: alignText, writingDirection }}>
        {copy.intro}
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
        <Btn label={copy.paste} variant="soft" icon="copy" onPress={() => void pasteWholeKey()} />
      </Card>
      <KeyboardActions>
        <Btn label={copy.submit} onPress={() => void submitKey()} icon="lock-open" />
      </KeyboardActions>
      <Btn label={copy.cancel} variant="ghost" onPress={onCancel} />
    </>
  );

  const renderWorking = () => (
    <Card style={{ gap: spacing[4], alignItems: 'center', paddingVertical: spacing[8] }}>
      <ActivityIndicator color={theme.primary} size="large" />
      <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800', textAlign: 'center', writingDirection }}>
        {copy.working}
      </Text>
      <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: 'center', writingDirection }}>
        {copy.workingNote}
      </Text>
    </Card>
  );

  const renderNewPin = () => (
    <>
      <SectionTitle>{rotationFailed ? copy.retryRotation : copy.newPinTitle}</SectionTitle>
      <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 21, textAlign: alignText, writingDirection }}>
        {rotationFailed ? t('recovery.forgot.retryPin') : copy.newPinNote}
      </Text>
      <Card form style={{ gap: spacing[3] }}>
        <KeyboardField style={{ gap: 6 }}>
          <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: alignText, writingDirection }}>
            {copy.newPinLabel}
          </Text>
          <TextInput
            value={newPin}
            onChangeText={(text) => {
              setNewPin(normalizeDigits(text).replace(/[^0-9]/g, ''));
              setPinError(null);
            }}
            placeholder="••••••"
            placeholderTextColor={theme.muted}
            secureTextEntry
            keyboardType="number-pad"
            maxLength={PIN_MAX_LENGTH}
            accessibilityLabel={copy.newPinLabel}
            style={[pinFieldBase, { borderColor: pinError ? theme.danger : (theme.cardBorder ?? theme.border) }]}
          />
        </KeyboardField>
        <KeyboardField style={{ gap: 6 }}>
          <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: alignText, writingDirection }}>
            {copy.confirmLabel}
          </Text>
          <TextInput
            value={confirmPin}
            onChangeText={(text) => {
              setConfirmPin(normalizeDigits(text).replace(/[^0-9]/g, ''));
              setPinError(null);
            }}
            placeholder="••••••"
            placeholderTextColor={theme.muted}
            secureTextEntry
            keyboardType="number-pad"
            maxLength={PIN_MAX_LENGTH}
            accessibilityLabel={copy.confirmLabel}
            style={[pinFieldBase, { borderColor: pinError ? theme.danger : (theme.cardBorder ?? theme.border) }]}
          />
        </KeyboardField>
        {pinError ? (
          <Text style={{ color: theme.danger, fontSize: 12.5, lineHeight: 20, textAlign: alignText, writingDirection }}>
            {pinError}
          </Text>
        ) : null}
        <KeyboardActions>
          <Btn label={copy.applyPin} onPress={() => void applyNewPin()} icon="✓" />
        </KeyboardActions>
      </Card>
    </>
  );

  const renderDone = () =>
    rotated ? (
      <>
        <Card tone="primary" style={{ gap: spacing[3], borderRadius: radius.cardLarge, padding: spacing[5] }}>
          <Text style={{ color: theme.onPrimary, fontSize: 19, fontWeight: '900', textAlign: alignText, writingDirection }}>
            {copy.dataSafe}
          </Text>
        </Card>
        <SectionTitle>{copy.newKeyTitle}</SectionTitle>
        <Card style={{ gap: spacing[3], borderColor: theme.gold }}>
          <RecoveryKeyGroups groups={renderedGroups} highlightedGroups={[]} />
          <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText, writingDirection }}>
            {copy.readHint}
          </Text>
          <Text style={{ color: theme.gold, fontSize: 12.5, fontWeight: '800', lineHeight: 20, textAlign: alignText, writingDirection }}>
            {copy.newKeyNote}
          </Text>
        </Card>
        <Btn
          label={clipboard.copied ? copy.copied(clipboard.secondsLeft) : copy.copy}
          variant={clipboard.copied ? 'soft' : 'primary'}
          icon={clipboard.copied ? 'clock' : 'copy'}
          onPress={clipboard.copy}
        />
        {clipboard.copied ? (
          <ProgressBar value={clipboard.secondsLeft / clipboard.totalSeconds} color={theme.gold} />
        ) : null}
        {clipboard.unavailable ? (
          <Text style={{ color: theme.danger, fontSize: 12.5, textAlign: alignText, writingDirection }}>
            {copy.copyUnavailable}
          </Text>
        ) : null}
        <Btn label={copy.finish} onPress={finish} />
      </>
    ) : (
      <>
        <Card style={{ gap: spacing[3], borderColor: theme.danger }}>
          <Text style={{ color: theme.danger, fontSize: 17, fontWeight: '900', textAlign: alignText, writingDirection }}>
            {copy.rotateFailedTitle}
          </Text>
          <Text style={{ color: theme.text, fontSize: 13, lineHeight: 21, textAlign: alignText, writingDirection }}>
            {copy.rotateFailedBody}
          </Text>
        </Card>
        <Btn
          label={copy.retryRotation}
          onPress={retryRotation}
          icon="refresh-cw"
        />
        <Btn label={copy.finish} variant="ghost" onPress={finish} />
      </>
    );

  return (
    <Screen form keyboardAvoiding>
      <BackBar
        title={copy.title}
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
