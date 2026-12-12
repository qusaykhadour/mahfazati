/**
 * EmergencyRecoverySetupScreen — standalone "create my paper key" screen (WS-H1)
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
 * Deliberately self-contained: it does not touch `settings.tsx`,
 * `LockGate.tsx`, `package.json` or the three frozen crypto files. All copy is
 * Arabic-first, the app's primary language (identifier/comment language stays
 * English); the strings move to i18n keys when the screen is wired to a route.
 */

import React from 'react';
import { ActivityIndicator, Alert, Platform, Text, TextInput, View } from 'react-native';

import { PIN_MAX_LENGTH, PIN_MIN_LENGTH } from '../../lib/pin-crypto';
import { useTemporaryClipboard } from '../../lib/safe-clipboard';
import { useScreenCaptureGuard } from '../../lib/safe-screen-capture';
import {
  RECOVERY_GROUPS,
  isRecoveryKeyError,
  isRecoveryStoreError,
  normalizeRecoveryInput,
  normalizeToGroups,
  provisionRecoveryKey,
  randomBytes,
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
/** How many groups the user must type back before the key counts as saved. */
const CHALLENGE_GROUP_COUNT = 3;
/** Arabic-first copy (see the file header for the i18n migration note). */
const COPY = {
  title: 'مفتاح الطوارئ',
  pinTitle: 'بوابة PIN إلزامية',
  pinNote:
    'لإصدار مفتاح طوارئ أو تدويره يجب إدخال رمز PIN الحالي أولاً. لا تُقبل البصمة في هذا المسار، ولا يوجد أي طريق مختصر.',
  pinLabel: `رمز PIN الحالي (${PIN_MIN_LENGTH}–${PIN_MAX_LENGTH} أرقام)`,
  pinPlaceholder: '••••••',
  pinWrong: 'رمز PIN الحالي غير صحيح.',
  pinInvalid: `أدخل أرقاماً فقط، من ${PIN_MIN_LENGTH} إلى ${PIN_MAX_LENGTH} رقماً.`,
  generate: 'تحقّق وأصدر المفتاح',
  generating: 'جارٍ توليد مفتاح 160 بت…',
  generatingNote: 'يُشتق المفتاح على هذا الجهاز فقط — لا خادم ولا إنترنت.',
  pinCheckFailed: 'تعذّر التحقق من رمز PIN الآن. أعد المحاولة.',
  replaceNote: 'إن كان لديك مفتاح طوارئ سابق فسيصبح بلا قيمة بعد إصدار الجديد.',
  revealTitle: 'اكتب هذا المفتاح على ورق',
  revealIntro:
    'هذا المفتاح هو نسختك الوحيدة خارج الجهاز. من يجد الورقة يستطيع محاولة فتح نسخة من بياناتك — احفظها في مكان خاص.',
  readHint: 'المجموعات مرقّمة من 1 إلى 8، وتُقرأ من اليسار إلى اليمين.',
  copy: 'نسخ مؤقت لمدة 60 ثانية',
  copied: 'منسوخ — يُمسح بعد',
  copyLimit:
    'النسخ مؤقت للتسهيل فقط: بعد 60 ثانية تُمسح الحافظة إن كانت ما زالت تحمل المفتاح، والورق يبقى النسخة الوحيدة.',
  copyUnavailable: 'النسخ غير متاح على هذا الجهاز — انقل المفتاح يدوياً.',
  challengeTitle: 'تأكيد الحفظ خارج الجهاز',
  challengeIntro: 'أدخل المجموعات الثلاث التالية من الورقة لتأكيد أنك حفظتها فعلاً:',
  challengeGroup: 'المجموعة',
  challengeIncomplete: 'أكمل المجموعات الثلاث (5 محارف لكل مجموعة).',
  challengeWrong: 'هذه المجموعات لا تطابق المفتاح:',
  showKeyAgain: 'أظهر المفتاح مرة أخرى',
  confirm: 'تحقّق من الحفظ',
  saved: 'حفظت المفتاح — تابع',
  doneTitle: 'تم تأكيد حفظ مفتاح الطوارئ',
  doneNote:
    'الآن تستطيع استعادة نفس مفتاح المساحة على أي جهاز بمفتاح الورق هذا، حتى لو فُقد الجهاز أو تلف.',
  doneButton: 'تم',
  cancel: 'إلغاء',
  exitTitle: 'لم تُكمل تأكيد الحفظ',
  exitBody:
    'سيبقى مفتاح الطوارئ محفوظاً، لكنك لم تُثبت أنك حفظت الورقة. تستطيع معاودة التأكيد لاحقاً من الإعدادات.',
  exitStay: 'بقاء',
  exitLeave: 'خروج',
  failureGeneric: 'تعذّر إنشاء مفتاح الطوارئ. لم يتغيّر شيء.',
} as const;

type SetupStep = 'pin' | 'generating' | 'reveal' | 'challenge' | 'done';

export interface EmergencyRecoverySetupScreenProps {
  /** Space whose KeyRing is wrapped; one recovery slot per space. */
  spaceId: string;
  /** The 64-byte Space KeyRing — wrapped verbatim, never modified here. */
  keyRing: Uint8Array;
  /** PIN-only gate (decision 4). Must resolve `true` for the current PIN. */
  verifyCurrentPin: (pin: string) => boolean | Promise<boolean>;
  /** Close the screen (no key is created when the PIN gate rejects). */
  onClose: () => void;
  /** Fires exactly once, after the mandatory write-down challenge passes. */
  onSuccess?: (provisioned: ProvisionedRecoveryKey) => void;
}

function describeProvisionError(error: unknown): string {
  if (isRecoveryStoreError(error)) {
    switch (error.code) {
      case 'pin-required':
      case 'invalid-pin-verifier':
        return 'لم يُتحقّق من رمز PIN، فلم يُنشأ أي مفتاح.';
      case 'storage-unavailable':
        return 'مخزن الجهاز الآمن غير متاح الآن. لم يُنشأ أي مفتاح.';
      case 'write-failed':
        return 'فشلت الكتابة في مخزن الجهاز، فأُعيدت الحالة السابقة. لم يُحفظ المفتاح.';
      case 'rollback-failed':
        return 'فشلت الكتابة وتعذّرت استعادة الحالة السابقة — راجع حالة مفتاح الطوارئ في الإعدادات قبل أي محاولة جديدة.';
      case 'invalid-space-id':
        return 'معرّف المساحة غير صالح — لم يُنشأ أي مفتاح.';
      case 'key-ring-invalid':
        return 'مفتاح المساحة غير صالح (يجب أن يكون 64 بايت) — لم يُنشأ أي مفتاح.';
      default:
        return COPY.failureGeneric;
    }
  }
  if (isRecoveryKeyError(error)) {
    return 'قُرئ المفتاح المولّد خطأً — أعد المحاولة. لم يُحفظ شيء.';
  }
  return COPY.failureGeneric;
}

/**
 * Three distinct group numbers, shuffled with device entropy when available.
 * This is a usability challenge, not a secret: the fallback stays deterministic
 * enough and never touches any key material.
 */
async function pickChallengeGroups(count: number): Promise<number[]> {
  const order = Array.from({ length: RECOVERY_GROUPS }, (_, index) => index);
  let entropy: Uint8Array | null = null;
  try {
    entropy = await randomBytes(RECOVERY_GROUPS);
  } catch {
    entropy = null;
  }
  for (let index = order.length - 1; index > 0; index -= 1) {
    const draw = entropy !== null ? entropy[index] : Math.floor(Math.random() * 256);
    const swapWith = draw % (index + 1);
    const current = order[index];
    order[index] = order[swapWith];
    order[swapWith] = current;
  }
  return order.slice(0, Math.min(count, RECOVERY_GROUPS)).sort((a, b) => a - b);
}

export function EmergencyRecoverySetupScreen({
  spaceId,
  keyRing,
  verifyCurrentPin,
  onClose,
  onSuccess,
}: EmergencyRecoverySetupScreenProps) {
  const theme = useTheme();
  const layout = useAppLayout();
  const { textAlign: alignText, writingDirection } = layout;

  const [step, setStep] = React.useState<SetupStep>('pin');
  const [pin, setPin] = React.useState('');
  const [pinError, setPinError] = React.useState<string | null>(null);
  const [fatalError, setFatalError] = React.useState<string | null>(null);
  const [provisioned, setProvisioned] = React.useState<ProvisionedRecoveryKey | null>(null);
  const [challenge, setChallenge] = React.useState<number[]>([]);
  const [answers, setAnswers] = React.useState<Record<number, string>>({});
  const [badChallengeGroups, setBadChallengeGroups] = React.useState<number[]>([]);
  const [challengeError, setChallengeError] = React.useState<string | null>(null);

  const pinGateRef = React.useRef(false);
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
      setPinError(COPY.pinInvalid);
      return;
    }
    if (!(keyRing instanceof Uint8Array) || keyRing.length !== 64) {
      setFatalError('مفتاح المساحة غير صالح (يجب أن يكون 64 بايت) — لم يُنشأ أي مفتاح.');
      return;
    }

    setPinError(null);
    setFatalError(null);
    setStep('generating');
    let verified = false;
    try {
      verified = (await verifyCurrentPin(pin)) === true;
    } catch {
      if (!mountedRef.current) return;
      setPinError(COPY.pinCheckFailed);
      setStep('pin');
      return;
    }
    pinGateRef.current = verified;
    if (!verified) {
      if (!mountedRef.current) return;
      setPinError(COPY.pinWrong);
      setStep('pin');
      return;
    }
    try {
      const created = await provisionRecoveryKey(spaceId, keyRing, () => pinGateRef.current);
      if (!mountedRef.current) return;
      setProvisioned(created);
      setPin('');
      setStep('reveal');
    } catch (error) {
      if (!mountedRef.current) return;
      pinGateRef.current = false;
      setFatalError(describeProvisionError(error));
      setPinError(null);
      setStep('pin');
    }
  }, [keyRing, pin, spaceId, step, verifyCurrentPin]);

  const startChallenge = React.useCallback(async () => {
    setChallengeError(null);
    setBadChallengeGroups([]);
    setAnswers({});
    setChallenge(await pickChallengeGroups(CHALLENGE_GROUP_COUNT));
    if (mountedRef.current) setStep('challenge');
  }, []);

  const verifyChallenge = React.useCallback(() => {
    if (!provisioned) return;
    const expected = normalizeToGroups(provisioned.formatted);
    const incomplete = challenge.filter(
      (index) => normalizeRecoveryInput(answers[index] ?? '').length !== 5
    );
    if (incomplete.length > 0) {
      setBadChallengeGroups([]);
      setChallengeError(COPY.challengeIncomplete);
      return;
    }
    const wrong = challenge.filter(
      (index) => normalizeRecoveryInput(answers[index] ?? '') !== expected[index]
    );
    if (wrong.length > 0) {
      setBadChallengeGroups(wrong);
      setChallengeError(`${COPY.challengeWrong} ${wrong.map((index) => index + 1).join('، ')}.`);
      return;
    }
    setBadChallengeGroups([]);
    setChallengeError(null);
    setStep('done');
    if (!successSentRef.current) {
      successSentRef.current = true;
      onSuccess?.(provisioned);
    }
  }, [answers, challenge, onSuccess, provisioned]);

  const requestExit = React.useCallback(() => {
    Alert.alert(COPY.exitTitle, COPY.exitBody, [
      { text: COPY.exitStay, style: 'cancel' },
      { text: COPY.exitLeave, style: 'destructive', onPress: onClose },
    ]);
  }, [onClose]);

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
      <Card style={{ gap: spacing[3], borderColor: theme.gold }}>
        <Text style={{ color: theme.text, fontSize: 18, fontWeight: '900', textAlign: alignText, writingDirection }}>
          {COPY.pinTitle}
        </Text>
        <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 21, textAlign: alignText, writingDirection }}>
          {COPY.pinNote}
        </Text>
        <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: alignText, writingDirection }}>
          {COPY.pinLabel}
        </Text>
        <TextInput
          value={pin}
          onChangeText={(text) => {
            setPin(text.replace(/[^0-9]/g, ''));
            setPinError(null);
            setFatalError(null);
          }}
          placeholder={COPY.pinPlaceholder}
          placeholderTextColor={theme.muted}
          secureTextEntry
          keyboardType="number-pad"
          maxLength={PIN_MAX_LENGTH}
          autoFocus={Platform.OS !== 'web'}
          accessibilityLabel={COPY.pinLabel}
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
          {COPY.replaceNote}
        </Text>
        <Btn label={COPY.generate} onPress={submitPin} icon="🔑" />
        <Btn label={COPY.cancel} variant="ghost" onPress={onClose} />
      </Card>
    </>
  );

  const renderGenerating = () => (
    <Card style={{ gap: spacing[4], alignItems: 'center', paddingVertical: spacing[8] }}>
      <ActivityIndicator color={theme.primary} size="large" />
      <Text style={{ color: theme.text, fontSize: 15, fontWeight: '800', textAlign: 'center', writingDirection }}>
        {COPY.generating}
      </Text>
      <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: 'center', writingDirection }}>
        {COPY.generatingNote}
      </Text>
    </Card>
  );

  const renderReveal = () =>
    provisioned ? (
      <>
        <SectionTitle>{COPY.revealTitle}</SectionTitle>
        <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 21, textAlign: alignText, writingDirection }}>
          {COPY.revealIntro}
        </Text>
        <Card style={{ gap: spacing[3], borderColor: theme.gold }}>
          <Row justify="space-between">
            <Text style={{ color: theme.gold, fontSize: 12, fontWeight: '900', letterSpacing: 1 }}>
              EMERGENCY RECOVERY KEY
            </Text>
            <Text style={{ color: theme.muted, fontSize: 10.5, fontFamily: typography.fontFamily.mono }}>
              {provisioned.keyId}
            </Text>
          </Row>
          <RecoveryKeyGroups groups={groups} />
          <Text style={{ color: theme.muted, fontSize: 12, textAlign: alignText, writingDirection }}>
            {COPY.readHint}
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
        <Text style={{ color: theme.muted, fontSize: 12, lineHeight: 19, textAlign: alignText, writingDirection }}>
          {COPY.copyLimit}
        </Text>

        <Btn label={COPY.saved} onPress={() => void startChallenge()} icon="✓" />
        <Btn label={COPY.cancel} variant="ghost" onPress={requestExit} />
      </>
    ) : null;

  const renderChallenge = () => (
    <>
      <SectionTitle>{COPY.challengeTitle}</SectionTitle>
      <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 21, textAlign: alignText, writingDirection }}>
        {COPY.challengeIntro}
      </Text>
      <Card style={{ gap: spacing[4] }}>
        {challenge.map((groupIndex, position) => {
          const isBad = badChallengeGroups.includes(groupIndex);
          return (
            <View key={`challenge-${groupIndex}`} style={{ gap: 6 }}>
              <Text style={{ color: isBad ? theme.danger : theme.muted, fontSize: 12.5, fontWeight: '700', textAlign: alignText, writingDirection }}>
                {`${COPY.challengeGroup} ${groupIndex + 1}`}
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
                accessibilityLabel={`${COPY.challengeGroup} ${groupIndex + 1}`}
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
            </View>
          );
        })}
        {challengeError ? (
          <Text style={{ color: theme.danger, fontSize: 12.5, lineHeight: 20, textAlign: alignText, writingDirection }}>
            {challengeError}
          </Text>
        ) : null}
      </Card>
      <Btn label={COPY.confirm} onPress={verifyChallenge} icon="✓" />
      <Btn label={COPY.showKeyAgain} variant="soft" onPress={() => setStep('reveal')} />
    </>
  );

  const renderDone = () => (
    <>
      <Card tone="primary" style={{ gap: spacing[3], borderRadius: radius.cardLarge, padding: spacing[5] }}>
        <Text style={{ color: theme.onPrimary, fontSize: 20, fontWeight: '900', textAlign: alignText, writingDirection }}>
          {COPY.doneTitle}
        </Text>
        <Text style={{ color: theme.onPrimary, fontSize: 13, lineHeight: 21, textAlign: alignText, writingDirection, opacity: 0.9 }}>
          {COPY.doneNote}
        </Text>
      </Card>
      <Btn label={COPY.doneButton} onPress={onClose} />
    </>
  );

  return (
    <Screen keyboardAvoiding>
      <BackBar title={COPY.title} onBack={step === 'generating' ? () => undefined : handleBack} />
      {step === 'pin' ? renderPinStep() : null}
      {step === 'generating' ? renderGenerating() : null}
      {step === 'reveal' ? renderReveal() : null}
      {step === 'challenge' ? renderChallenge() : null}
      {step === 'done' ? renderDone() : null}
      {keyVisible ? (
        <Text style={styles.footnote(theme.muted)}>
          الحماية من لقطات الشاشة مفعّلة عبر FLAG_SECURE في بناء التطبيق الرسمي.
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = {
  footnote: (color: string) => ({
    color,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center' as const,
    writingDirection: 'rtl' as const,
    marginTop: spacing[2],
  }),
};

export default EmergencyRecoverySetupScreen;
