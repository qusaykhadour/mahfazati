import { KeyboardActions, KeyboardField, KeyboardInput as TextInput } from '../KeyboardScrollView';
import { runPinGatedRecoveryAction, rotateRecoveryKey, isRecoveryFlowError } from '../../security/recovery';
/**
 * EmergencyRecoverySetupScreen — standalone "create my paper key" screen (WS-H1/WS-H2)
 *
 * Flow (docs/09-recovery-key.md §5.1, decisions 3/4):
 *   1. PIN-only gate — the current PIN is verified by the host BEFORE any key is
 *      generated, and `provisionRecoveryKey` receives a verifier that re-checks
 *      that same gate, so the store can never be called without it;
 *   2. generation — 160-bit key, printed as 8 groups of 5 Crockford characters;
 *   3. reveal — screenshot guard on, responsive 2×4 / 4×2 grid, temporary copy
 *      with a visible 60-second countdown and a guarded clear;
 *   4. mandatory write-down challenge — three random groups typed back;
 *   5. `onSuccess` fires exactly once, then the host closes the screen.
 *
 * WS-H2: every string now comes from `useI18n()` (`recovery.*` keys, identical in
 * `ar` and `en`) instead of a local Arabic-only `COPY` table, so the screen follows
 * the app language like the rest of the UI. It still does not touch `settings.tsx`,
 * `LockGate.tsx`, `package.json` or the three frozen crypto files.
 */

import React from 'react';
import { ActivityIndicator, Platform } from 'react-native';
import { Text } from '../AppText';

import { PIN_MAX_LENGTH, PIN_MIN_LENGTH } from '../../lib/pin-crypto';
import { useI18n } from '../../lib/i18n';
import { useTemporaryClipboard } from '../../lib/safe-clipboard';
import { useScreenCaptureGuard } from '../../lib/safe-screen-capture';
import { requestConfirm } from '../../lib/confirm-queue';
import {
  RECOVERY_CHALLENGE_GROUP_COUNT,
  formatGroupNumbers,
  isRecoveryKeyError,
  isRecoveryStoreError,
  normalizeRecoveryInput,
  normalizeToGroups,
  pickRecoveryChallengeGroups,
  provisionRecoveryKey,
  verifyRecoveryChallenge,
  type ProvisionedRecoveryKey,
} from '../../security/recovery';
import {
  BackBar,
  Btn,
  Card,
  ProgressBar,
  Row,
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

/** Protection key used by `SafeScreenCapture` while the paper key is on screen. */
const SCREEN_CAPTURE_KEY = 'mahfazati.recovery.setup';

/** Every string of this screen, resolved from the active locale (WS-H2). */
function buildCopy(t: (key: string, vars?: Record<string, string | number>) => string) {
  return {
    title: t('recovery.setup.title'),
    pinTitle: t('recovery.setup.pinTitle'),
    pinNote: t('recovery.setup.pinNote'),
    pinLabel: t('recovery.gate.pinLabel', { min: PIN_MIN_LENGTH, max: PIN_MAX_LENGTH }),
    pinPlaceholder: t('recovery.pin.placeholder'),
    pinWrong: t('recovery.gate.pinWrong'),
    pinInvalid: t('recovery.gate.pinInvalid', { min: PIN_MIN_LENGTH, max: PIN_MAX_LENGTH }),
    generate: t('recovery.setup.generate'),
    generating: t('recovery.setup.generating'),
    generatingNote: t('recovery.setup.generatingNote'),
    pinCheckFailed: t('recovery.gate.checkFailed'),
    replaceNote: t('recovery.setup.replaceNote'),
    revealTitle: t('recovery.setup.revealTitle'),
    revealIntro: t('recovery.setup.revealIntro'),
    readHint: t('recovery.key.readHint'),
    keyLabel: t('recovery.key.label'),
    copy: t('recovery.clipboard.copy'),
    copied: (secondsLeft: number) => t('recovery.clipboard.copiedSeconds', { n: secondsLeft }),
    copyLimit: t('recovery.clipboard.limit'),
    copyUnavailable: t('recovery.clipboard.unavailable'),
    challengeTitle: t('recovery.challenge.title'),
    challengeIntro: t('recovery.challenge.intro'),
    challengeGroup: t('recovery.challenge.group'),
    challengeIncomplete: t('recovery.challenge.incomplete'),
    challengeWrong: (groups: string) => t('recovery.challenge.wrong', { groups }),
    showKeyAgain: t('recovery.challenge.showAgain'),
    confirm: t('recovery.challenge.confirm'),
    saved: t('recovery.challenge.saved'),
    doneTitle: t('recovery.setup.doneTitle'),
    doneNote: t('recovery.setup.doneNote'),
    doneButton: t('recovery.done'),
    cancel: t('common.cancel'),
    exitTitle: t('recovery.setup.exitTitle'),
    exitBody: t('recovery.setup.exitBody'),
    exitStay: t('recovery.setup.exitStay'),
    exitLeave: t('recovery.setup.exitLeave'),
    failureGeneric: t('recovery.setup.failureGeneric'),
    keyRingInvalid: t('recovery.error.keyRingInvalid'),
    pinRequiredError: t('recovery.error.pinRequired'),
    storageUnavailableError: t('recovery.error.storageUnavailable'),
    writeFailedError: t('recovery.error.writeFailed'),
    rollbackFailedError: t('recovery.error.rollbackFailed'),
    invalidSpaceError: t('recovery.error.invalidSpace'),
    generatedKeyReadFailed: t('recovery.error.generatedKeyReadFailed'),
    captureNote: t('recovery.setup.captureNote'),
  };
}

type SetupCopy = ReturnType<typeof buildCopy>;

type SetupStep = 'pin' | 'generating' | 'reveal' | 'challenge' | 'done';

export interface EmergencyRecoverySetupScreenProps {
  /** Space whose KeyRing is wrapped; one recovery slot per space. */
  spaceId: string;
  /** The 64-byte Space KeyRing — wrapped verbatim, never modified here. */
  keyRing: Uint8Array;
  /** PIN-only gate (decision 4). Must resolve `true` for the current PIN. */
  mode: 'provision' | 'rotate';
  /** Close the screen (no key is created when the PIN gate rejects). */
  onClose: () => void;
  /** Fires exactly once, after the mandatory write-down challenge passes. */
  onSuccess?: (provisioned: ProvisionedRecoveryKey) => void;
}

function describeProvisionError(error: unknown, copy: SetupCopy): string {
  if (isRecoveryStoreError(error)) {
    switch (error.code) {
      case 'pin-required':
      case 'invalid-pin-verifier':
        return copy.pinRequiredError;
      case 'storage-unavailable':
        return copy.storageUnavailableError;
      case 'write-failed':
        return copy.writeFailedError;
      case 'rollback-failed':
        return copy.rollbackFailedError;
      case 'invalid-space-id':
        return copy.invalidSpaceError;
      case 'key-ring-invalid':
        return copy.keyRingInvalid;
      default:
        return copy.failureGeneric;
    }
  }
  if (isRecoveryKeyError(error)) {
    return copy.generatedKeyReadFailed;
  }
  return copy.failureGeneric;
}

/**
 * Three distinct group numbers, shuffled with device entropy when available.
 * This is a usability challenge, not a secret: the fallback stays deterministic
 * enough and never touches any key material.
 */
/**
 * The three groups to type back come from `pickRecoveryChallengeGroups` (tested in
 * `recovery-ui-flow.test.ts`); this screen only drives the state around it.
 */
export function EmergencyRecoverySetupScreen({
  spaceId,
  keyRing,
  mode,
  onClose,
  onSuccess,
}: EmergencyRecoverySetupScreenProps) {
  const theme = useTheme();
  const layout = useAppLayout();
  const { textAlign: alignText, writingDirection } = layout;
  const { t } = useI18n();
  // Every string comes from the active locale catalog - no fixed Arabic inside the component
  const copy = React.useMemo(() => buildCopy(t), [t]);

  const [step, setStep] = React.useState<SetupStep>('pin');
  const [pin, setPin] = React.useState('');
  const [pinError, setPinError] = React.useState<string | null>(null);
  const [fatalError, setFatalError] = React.useState<string | null>(null);
  const [provisioned, setProvisioned] = React.useState<ProvisionedRecoveryKey | null>(null);
  const [challenge, setChallenge] = React.useState<number[]>([]);
  const [answers, setAnswers] = React.useState<Record<number, string>>({});
  const [badChallengeGroups, setBadChallengeGroups] = React.useState<number[]>([]);
  const [challengeError, setChallengeError] = React.useState<string | null>(null);


  const successSentRef = React.useRef(false);
  const mountedRef = React.useRef(true);
  const challengeInputs = React.useRef<Array<React.ComponentRef<typeof TextInput> | null>>([]);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const keyVisible = step === 'reveal' || step === 'challenge';
  useScreenCaptureGuard(keyVisible, SCREEN_CAPTURE_KEY);

  const groups = React.useMemo(
    () => (provisioned ? normalizeToGroups(provisioned.formatted) : []),
    [provisioned]
  );

  const clipboard = useTemporaryClipboard(keyVisible ? (provisioned?.formatted ?? null) : null, {
    normalize: normalizeRecoveryInput,
  });

  const submitPin = React.useCallback(async () => {
    if (step !== 'pin') return;
    if (!/^\d+$/.test(pin) || pin.length < PIN_MIN_LENGTH || pin.length > PIN_MAX_LENGTH) {
      setPinError(copy.pinInvalid);
      return;
    }
    if (!(keyRing instanceof Uint8Array) || keyRing.length !== 64) {
      setFatalError(copy.keyRingInvalid);
      return;
    }

    setPinError(null);
    setFatalError(null);
    setStep('generating');
    try {
      const created = await runPinGatedRecoveryAction({
        spaceId, pin, action: mode,
        run: grant => mode === 'rotate'
          ? rotateRecoveryKey(spaceId, keyRing, grant)
          : provisionRecoveryKey(spaceId, keyRing, grant),
      });
      if (!mountedRef.current) return;
      setProvisioned(created);
      setPin('');
      setStep('reveal');
    } catch (error) {
      if (!mountedRef.current) return;
      if (isRecoveryFlowError(error)) {
        setPinError(error.code === 'pin-unavailable' ? copy.pinCheckFailed : copy.pinWrong);
        setStep('pin');
        return;
      }
      setFatalError(describeProvisionError(error, copy));
      setPinError(null);
      setStep('pin');
    }
  }, [copy, keyRing, pin, spaceId, step, mode]);

  const startChallenge = React.useCallback(async () => {
    setChallengeError(null);
    setBadChallengeGroups([]);
    setAnswers({});
    setChallenge(await pickRecoveryChallengeGroups(RECOVERY_CHALLENGE_GROUP_COUNT));
    if (mountedRef.current) setStep('challenge');
  }, []);

  const verifyChallenge = React.useCallback(() => {
    if (!provisioned) return;
    const result = verifyRecoveryChallenge(provisioned.formatted, challenge, answers);
    if (result.incomplete.length > 0) {
      setBadChallengeGroups([]);
      setChallengeError(copy.challengeIncomplete);
      return;
    }
    if (result.wrong.length > 0) {
      setBadChallengeGroups(result.wrong.map((group) => group - 1));
      setChallengeError(copy.challengeWrong(formatGroupNumbers(result.wrong)));
      return;
    }
    setBadChallengeGroups([]);
    setChallengeError(null);
    setStep('done');
    if (!successSentRef.current) {
      successSentRef.current = true;
      onSuccess?.(provisioned);
    }
  }, [answers, challenge, copy, onSuccess, provisioned]);

  const requestExit = React.useCallback(() => {
    // 🪟 v3.9.1: تحذير الخروج قبل اكتمال المفتاح — نافذة بهوية التطبيق
    void requestConfirm({
      title: copy.exitTitle,
      message: copy.exitBody,
      confirmLabel: copy.exitLeave,
      cancelLabel: copy.exitStay,
      danger: true,
      icon: 'key-round',
    }).then((ok) => {
      if (ok) onClose();
    });
  }, [onClose, copy.exitTitle, copy.exitBody, copy.exitLeave, copy.exitStay]);

  const handleBack = React.useCallback(() => {
    if (step === 'challenge') {
      setChallengeError(null);
      setStep('reveal');
      return;
    }
    if (step === 'reveal') {
      requestExit();
      return;
    }
    onClose();
  }, [onClose, requestExit, step]);

  const fieldBase = {
    backgroundColor: theme.name === 'light' ? theme.card : theme.cardAlt,
    borderColor: theme.cardBorder ?? theme.border,
    color: theme.text,
    borderWidth: borderWidth.default,
    borderRadius: radius.input,
    paddingHorizontal: spacing[3],
    minHeight: Math.max(touch.comfortable, 52),
    fontSize: 16,
  } as const;

  const renderPinStep = () => (
    <>
      <Card form style={{ gap: spacing[3], borderColor: theme.gold }}>
        <Text style={{ color: theme.text, fontSize: 18, fontWeight: '900', textAlign: alignText, writingDirection }}>
          {copy.pinTitle}
        </Text>
        <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 21, textAlign: alignText, writingDirection }}>
          {copy.pinNote}
        </Text>
        <KeyboardField style={{ gap: 6 }}>
          <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: alignText, writingDirection }}>
            {copy.pinLabel}
          </Text>
          <TextInput
            value={pin}
            onChangeText={(text) => {
              setPin(text.replace(/[^0-9]/g, ''));
              setPinError(null);
              setFatalError(null);
            }}
            placeholder={copy.pinPlaceholder}
            placeholderTextColor={theme.muted}
            secureTextEntry
            keyboardType="number-pad"
            maxLength={PIN_MAX_LENGTH}
            autoFocus={Platform.OS !== 'web'}
            accessibilityLabel={copy.pinLabel}
            style={[
              fieldBase,
              {
                writingDirection: 'ltr',
                textAlign: 'center',
                letterSpacing: 8,
                fontSize: 22,
                fontFamily: typography.fontFamily.mono,
                borderColor: pinError ? theme.danger : (theme.cardBorder ?? theme.border),
              },
            ]}
          />
        </KeyboardField>
        {pinError ? (
          <Text style={{ color: theme.danger, fontSize: 12.5, textAlign: alignText, writingDirection }}>
            {pinError}
          </Text>
        ) : null}
        {fatalError ? (
          <Text style={{ color: theme.danger, fontSize: 12.5, lineHeight: 20, textAlign: alignText, writingDirection }}>
            {fatalError}
          </Text>
        ) : null}
        <Text style={{ color: theme.muted, fontSize: 12, lineHeight: 19, textAlign: alignText, writingDirection }}>
          {copy.replaceNote}
        </Text>
        <KeyboardActions>
          <Btn label={copy.generate} onPress={submitPin} icon="key-round" />
        </KeyboardActions>
        <Btn label={copy.cancel} variant="ghost" onPress={onClose} />
      </Card>
    </>
  );

  const renderGenerating = () => (
    <Card style={{ gap: spacing[4], alignItems: 'center', paddingVertical: spacing[8] }}>
      <ActivityIndicator color={theme.primary} size="large" />
      <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800', textAlign: 'center', writingDirection }}>
        {copy.generating}
      </Text>
      <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: 'center', writingDirection }}>
        {copy.generatingNote}
      </Text>
    </Card>
  );

  const renderReveal = () =>
    provisioned ? (
      <>
        <SectionTitle>{copy.revealTitle}</SectionTitle>
        <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 21, textAlign: alignText, writingDirection }}>
          {copy.revealIntro}
        </Text>
        <Card style={{ gap: spacing[3], borderColor: theme.gold }}>
          <Row justify="space-between">
            <Text style={{ color: theme.gold, fontSize: 12, fontWeight: '900', letterSpacing: 1 }}>
              {copy.keyLabel}
            </Text>
            <Text style={{ color: theme.muted, fontSize: 10.5, fontFamily: typography.fontFamily.mono }}>
              {provisioned.keyId}
            </Text>
          </Row>
          <RecoveryKeyGroups groups={groups} />
          <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText, writingDirection }}>
            {copy.readHint}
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
        <Text style={{ color: theme.muted, fontSize: 12, lineHeight: 19, textAlign: alignText, writingDirection }}>
          {copy.copyLimit}
        </Text>

        <Btn label={copy.saved} onPress={() => void startChallenge()} icon="✓" />
        <Btn label={copy.cancel} variant="ghost" onPress={requestExit} />
      </>
    ) : null;

  const renderChallenge = () => (
    <>
      <SectionTitle>{copy.challengeTitle}</SectionTitle>
      <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 21, textAlign: alignText, writingDirection }}>
        {copy.challengeIntro}
      </Text>
      <Card form style={{ gap: spacing[4] }}>
        {challenge.map((groupIndex, position) => {
          const isBad = badChallengeGroups.includes(groupIndex);
          return (
            <KeyboardField key={`challenge-${groupIndex}`} style={{ gap: 6 }}>
              <Text style={{ color: isBad ? theme.danger : theme.muted, fontSize: 12.5, fontWeight: '700', textAlign: alignText, writingDirection }}>
                {`${copy.challengeGroup} ${groupIndex + 1}`}
              </Text>
              <TextInput
                ref={(node) => {
                  challengeInputs.current[position] = node;
                }}
                value={answers[groupIndex] ?? ''}
                onChangeText={(text) => {
                  const normalized = normalizeRecoveryInput(text).slice(0, 5);
                  setAnswers((previous) => ({ ...previous, [groupIndex]: normalized }));
                  setBadChallengeGroups((previous) => previous.filter((value) => value !== groupIndex));
                  setChallengeError(null);
                  if (normalized.length === 5 && position < challenge.length - 1) {
                    challengeInputs.current[position + 1]?.focus();
                  }
                }}
                placeholder="XXXXX"
                placeholderTextColor={theme.muted}
                autoCapitalize="characters"
                autoCorrect={false}
                autoComplete="off"
                spellCheck={false}
                maxLength={5}
                accessibilityLabel={`${copy.challengeGroup} ${groupIndex + 1}`}
                style={[
                  fieldBase,
                  {
                    writingDirection: 'ltr',
                    textAlign: 'center',
                    letterSpacing: 4,
                    fontFamily: typography.fontFamily.mono,
                    borderColor: isBad ? theme.danger : (theme.cardBorder ?? theme.border),
                    borderWidth: isBad ? borderWidth.focus : borderWidth.default,
                  },
                ]}
              />
            </KeyboardField>
          );
        })}
        {challengeError ? (
          <Text style={{ color: theme.danger, fontSize: 12.5, lineHeight: 20, textAlign: alignText, writingDirection }}>
            {challengeError}
          </Text>
        ) : null}
      </Card>
      <KeyboardActions>
        <Btn label={copy.confirm} onPress={verifyChallenge} icon="✓" />
      </KeyboardActions>
      <Btn label={copy.showKeyAgain} variant="soft" onPress={() => setStep('reveal')} />
    </>
  );

  const renderDone = () => (
    <>
      <Card tone="primary" style={{ gap: spacing[3], borderRadius: radius.cardLarge, padding: spacing[5] }}>
        <Text style={{ color: theme.onPrimary, fontSize: 20, fontWeight: '900', textAlign: alignText, writingDirection }}>
          {copy.doneTitle}
        </Text>
        <Text style={{ color: theme.onPrimary, fontSize: 13, lineHeight: 21, textAlign: alignText, writingDirection, opacity: 0.9 }}>
          {copy.doneNote}
        </Text>
      </Card>
      <Btn label={copy.doneButton} onPress={onClose} />
    </>
  );

  return (
    <Screen form keyboardAvoiding>
      <BackBar title={copy.title} onBack={step === 'generating' ? () => undefined : handleBack} />
      {step === 'pin' ? renderPinStep() : null}
      {step === 'generating' ? renderGenerating() : null}
      {step === 'reveal' ? renderReveal() : null}
      {step === 'challenge' ? renderChallenge() : null}
      {step === 'done' ? renderDone() : null}
      {keyVisible ? (
        <Text style={styles.footnote(theme.muted, writingDirection)}>
          {copy.captureNote}
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = {
  footnote: (color: string, writingDirection: 'rtl' | 'ltr') => ({
    color,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center' as const,
    writingDirection,
    marginTop: spacing[2],
  }),
};

export default EmergencyRecoverySetupScreen;
