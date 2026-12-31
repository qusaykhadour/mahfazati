import { PINSetupModal } from './PINSetupModal';
import { LockAction } from './LockAction';
import { AppIcon } from './AppIcon';
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { NavCapsuleProvider } from './NavCapsule';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Keyboard, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import { usePathname } from 'expo-router';
import { Btn, useAppLayout, useTheme } from './ui';
import { BrandLogo } from './BrandLogo';
import { UserGate } from './UserGate';
import { UndoSnackbar } from './UndoSnackbar';
import { ProtectedContent } from './ProtectedContent';
import ForgotPinRecoveryScreen from './recovery/ForgotPinRecoveryScreen';
import { applyRecoveredSpaceKeyAndPin, hasRecoveryKey } from '../security/recovery';
import { getProfileScope } from '../lib/storage';
import { notifyAppLocked, subscribePinChanged } from '../lib/lock-signal';
import { hapticAuthError, hapticAuthSuccess } from '../lib/haptics';
import { StaggerSessionProvider, useReducedMotionSetting } from './JadeMotion';
import { motion } from '../theme/design-tokens';
import { probeUserGate, shouldKeepUserGateBootCover, type UserGateProbe } from '../lib/user-gate-probe';
import {
  biometricFirst,
  checkBiometric,
  getProfileLockEnabled,
  type BiometricStatus,
} from '../lib/security';
import {
  biometricIconName,
  biometricLabelKey,
  normalizeBiometricPreference,
  type BiometricLevel,
  type BiometricPreference,
} from '../lib/biometric';
import {
  clearUserGate,
  isUserGateRequired,
  getActiveUser,
  logoutToUserGate,
  signInUser,
  subscribeUserGate,
} from '../lib/profiles';
import {
  armAutoAttempt,
  canAutoPromptNow,
  clearPersistedUnlock,
  clearUserSession,
  computeLockAvailability,
  decideAppStateEvent,
  isImmediateAutoLock,
  isSessionUnlocked,
  isUserSessionUnlocked,
  getSessionUserId,
  markSessionLocked,
  markSessionUnlocked,
  markUserSessionUnlocked,
  noteAutoTrigger,
  persistUnlock,
  registerBoot,
  resolveAutoLockMs,
  shouldDropPersistedUnlock,
  shouldRestoreUnlockOnColdStart,
  shouldTripRenderStorm,
} from '../lib/lock-guard';
import { trace } from '../lib/lock-trace';
import {
  PIN_MAX_ATTEMPTS,
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
  getPinAttemptState,
  hasPinSet,
  registerPinFailure,
  resetPinFailures,
  verifyPin,
  type PinAttemptState,
} from '../lib/pin-access';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import {
  clearPendingShortcutRoute,
  getPendingShortcutRoute,
  markAppLocked,
  markAppUnlocked,
  registerShortcutBootContext,
  resumePendingShortcutRoute,
  subscribePendingShortcutRoute,
} from '../lib/pending-route';

/** زر المسح في لوحة الأرقام — يُستبدل بنص الترجمة عند العرض */
const BACKSPACE = '⌫';
/** صفوف لوحة الأرقام: الفراغ حشوة، والأخير مسح */
const PAD_ROWS: readonly (readonly string[])[] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['', '0', BACKSPACE],
];

/** Maximum gate read time before offering retry while keeping content covered. */
const USER_GATE_TIMEOUT_MS = 2500;
/** أقصى انتظار لقراءة قفل الجهاز (بصمة/رمز الشاشة) قبل تجاوز الطبقة الإضافية */
const DEVICE_LOCK_TIMEOUT_MS = 2500;

/**
 * حالة محاولات محايدة (احتياط عند تعذّر قراءة العدّاد، وبعد نجاح التحقق).
 *
 * تُعرَّف كائناً ثابتاً خارج الاستدعاء لا حرفياً داخله: عقد `PinAttemptState` قد
 * يُضاف إليه حقل `stage` لاحقاً (سلالم القفل التصاعدي)، والكائن المعرَّف خارج
 * الاستدعاء يمرّ بنيوياً قبل الإضافة وبعدها — فلا ينكسر هذا الملف على أي حال.
 */
const PIN_ATTEMPTS_FALLBACK = { attemptsLeft: PIN_MAX_ATTEMPTS, lockedUntil: 0, stage: 0 };

/**
 * تنفيذ وعد بمهلة: إن تجاوزت المهلة (تخزين معلّق) نُعيد القيمة الاحتياطية.
 * تُستعمل لقراءة بوابة المستخدمين كي لا تتحول شاشة البداية إلى تعليق دائم.
 */
function withTimeout<T>(task: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (value: T) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      resolve(value);
    };
    timer = setTimeout(() => finish(fallback), ms);
    task.then((value) => finish(value)).catch(() => finish(fallback));
  });
}

/**
 * هل الجهاز محمي بقفل نظامي (بصمة/وجه/رمز شاشة)؟ يُستعمل لقفل الجهاز **قبل** بوابة
 * المستخدمين كي لا تظهر أسماء المستخدمين على جهاز مقفول.
 * فشل الاستدعاء = لا قفل جهاز: البوابة العادية تبقى قائمة، ولا نُحبس المستخدم أبداً.
 *
 * القرار يمرّ عبر `computeLockAvailability` وحدها (سبر قدرة للعرض)، **لا** عبر شرط
 * يدوي على `status.enrolled`: نفس النتيجة تماماً، لكن لا يوجد في هذا الملف أي شرط
 * بصمة مستقل يمكن أن يتسلل لاحقاً إلى مسار ضبط الرمز أو تفعيل القفل.
 */
async function readDeviceLock(): Promise<BiometricStatus | null> {
  try {
    const status = await checkBiometric();
    const probe = computeLockAvailability({
      biometricAvailable: status.available,
      biometricEnrolled: status.enrolled,
      pinSet: false,
    });
    return probe.biometricOffered ? status : null;
  } catch {
    return null;
  }
}

/**
 * بوابة القفل: تغمّد التطبيق كاملاً عند التفعيل، وعند العودة بعد غياب ربع ساعة.
 * تُستخدم فقط عندما يكون القفل مفعّلاً بالإعدادات. فشل القفل لا يلمس البيانات أبداً.
 *
 * طريقتان للفتح:
 *  - **رمز الدخول (PIN)** إن كان مضبوطاً: لوحة أرقام ٤–٦، وهي دائماً الطريقة الأولى
 *    (لا نافذة بصمة تلقائية فوقها — البصمة زر ثانوي اختياري).
 *  - **البصمة** إن لم يكن هناك رمز: كما كانت البوابة تعمل قبل إضافة الرمز.
 * في الحالتين مسار النجاح واحد: جلسة مفتوحة + فتح مستمر في التخزين + `setLocked(false)`.
 *
 * عند غياب الوسيلتين تبقى الستارة حتى إعداد رمز ثم التحقق منه.
 * 👥 ومع أكثر من مستخدم على الجهاز: زر ثانوي أسفل لوحة الرمز يعيد بوابة اختيار
 * المستخدمين فوراً (`logoutToUserGate`) بلا حذف بيانات أي مستخدم.
 *
 * ⚠️ عطل ميداني (أندرويد / MIUI / HyperOS) أُصلح هنا على خمس طبقات:
 * الخلل الحقيقي: نافذة البصمة النظامية تُسبب **إعادة إنشاء `MainActivity`** على MIUI،
 * فيُعاد تشغيل JS بالكامل وتُمسح ذاكرة الوحدات → إقلاع بارد جديد يرى القفل مفعّلاً
 * فيطلب البصمة من جديد. لذلك لا يكفي حارس داخل المكوّن ولا حارس داخل الجلسة.
 *  ١) `isAuthenticatingRef`: تُهمل أحداث `AppState` ما دامت المصادقة جارية.
 *  ٢) `authEndedAtRef`: فترة سماح `AUTH_GRACE_MS` (٤ ثوانٍ) تبدأ من **انتهاء** المصادقة.
 *  ٣) تصفير `backgroundedAtRef` فور النجاح: لا مدة خمول قديمة تُحسب.
 *  ٤) قاطع التيار: مصادقة تلقائية واحدة كل `AUTO_TRIGGER_COOLDOWN_MS` (١٠ ثوانٍ).
 *  ٥) **فتح مستمر عبر إعادة التشغيل**: وقت آخر بصمة ناجحة يُحفظ في `AsyncStorage`
 *     (`persistUnlock`)، فلو أعيد تشغيل JS خلال ١٥ ثانية يُفتح بلا بصمة. وإن تكرر
 *     الإقلاع أكثر من مرتين خلال ٢٠ ثانية (حلقة إقلاع) يُوقف التشغيل التلقائي
 *     ويُعرض زر الفتح اليدوي فقط — فلا يُحبس المستخدم أبداً.
 *
 * 👥 بوابة المستخدمين (طبقة خصوصية فوق القفل): إن كان على الجهاز مستخدمون اثنان
 * فأكثر تُعرض بوابة اختيار المستخدم **بدل** واجهة القفل، والمحتوى يبقى مركّباً تحتها
 * كطبقة مطلقة معتمة (لا تفكيك — نفس سبب عدم تفكيك الشجرة أعلاه). بعد الاختيار:
 * `signInUser` ثم `clearUserGate` ثم مسار الفتح العادي (الرمز/البصمة) على مساحة
 * المستخدم المختار؛ وإن كان القفل مطفأً في تلك المساحة يدخل مباشرة. مع مستخدم واحد
 * لا تظهر البوابة إطلاقاً (السلوك القديم). تسجيل الخروج من أي شاشة يرفع علم البوابة
 * ويُطلق مستمع الوحدة، فتعود البوابة فوراً بلا أي حذف للبيانات.
 *
 * 🔒 قفل الجهاز **قبل** بوابة المستخدمين (ترتيب إلزامي): إن كان الجهاز محمياً بقفل
 * نظامي (بصمة/وجه/رمز شاشة — `checkBiometric().available && enrolled`) وكان على
 * الجهاز أكثر من مستخدم، فلا تُعرض أسماء المستخدمين إطلاقاً قبل نجاح
 * `authenticate(t('lock.deviceFirst'))`. الشاشة المعروضة حينها هي شاشة القفل العادية
 * (بلا لوحة رمز — رمز المستخدم لا معنى له قبل اختيار المستخدم)، والمحتوى يبقى
 * مركّباً تحتها. أي إلغاء أو فشل = بقاء الأسماء مخفية مع زر محاولة يدوي (بلا أي
 * محاولة تلقائية مكرّرة: نفس حراس `isAuthenticatingRef` وقاطع التيار والعاصفة).
 * النجاح لا يفتح التطبيق: يُنزع الغطاء فقط فتُعرض بوابة الاختيار، ثم يأتي قفل
 * المساحة المختارة كالمعتاد. جهاز بلا قفل نظامي = لا طبقة إضافية إطلاقاً.
 */
export function LockGate({ children, onBootSurfaceLayout }: {
  children: React.ReactNode;
  onBootSurfaceLayout?: React.ComponentProps<typeof View>['onLayout'];
}) {
  const { db, ready, bootReady, ownerId, profileCount, reloadActiveProfile } = useStore();
  const { t } = useI18n();
  const theme = useTheme();
  // اتجاه الأقصوصة/النصوص/الأزرار من لغة التطبيق وحدها — لا من لغة الجهاز.
  // (تغييرات بصرية فقط: منطق القفل وحارساته لم يُمَس.)
  const layout = useAppLayout();
  /* ---------- v4.6.0 / M2: حركة فتح القفل واهتزاز الخطأ (بعد التحقق فقط) ---------- */
  const reducedMotion = useReducedMotionSetting();
  const reducedMotionRef = useRef(reducedMotion);
  useEffect(() => { reducedMotionRef.current = reducedMotion; }, [reducedMotion]);
  const [unlockBurst, setUnlockBurst] = useState(false);
  const burstTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stormTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shakeX = useSharedValue(0);
  const burstProgress = useSharedValue(0);
  const burstGlow = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shakeX.value }] }));
  const burstFadeStyle = useAnimatedStyle(() => ({ opacity: 1 - burstProgress.value }));
  const burstScaleStyle = useAnimatedStyle(() => ({ transform: [{ scale: 0.8 + 0.35 * burstProgress.value }] }));
  const burstGlowStyle = useAnimatedStyle(() => ({ opacity: burstGlow.value }));
  const enabled = db.settings.lockEnabled === true;
  /**
   * 🔒 v3.9.2 — مهلة القفل التلقائي من الإعدادات (الغياب = «فوري عند الخلفية»).
   * كل القرار يمرّ عبر `decideAppStateEvent`؛ لا حساب يدوي في هذه الشاشة.
   */
  const autoLockMs = resolveAutoLockMs(db.settings);
  const immediateLock = isImmediateAutoLock(db.settings);

  // القفل يبدأ من الجلسة لا من دورة حياة المكوّن (إعادة التركيب لا تُقفل بعد الفتح)
  const [lockRequested, setLocked] = useState<boolean>(() => enabled && !isSessionUnlocked());
  const [lastProtection, setLastProtection] = useState<string | null>(null);
  const [label, setLabel] = useState(t('lock.fingerprint'));
  const [checking, setChecking] = useState(false);
  const [failedOnce, setFailedOnce] = useState(false);
  /** هل انتهت قراءة حالة الإقلاع (فتح مستمر / حلقة إقلاع)؟ */
  const [bootChecked, setBootChecked] = useState(false);
  /** حلقة إقلاع: بلا بصمة تلقائية إطلاقاً — الزر اليدوي فقط */
  const [manualOnly, setManualOnly] = useState(false);
  /** عاصفة إعادة تصيير مرصودة (حلقة تصيير في JS) */
  const [stormTripped, setStormTripped] = useState(false);
  /** هل الجهاز يملك بصمة (hasHardwareAsync)؟ — سبر قدرة فقط، لا يمنع أي شيء */
  const [bioAvailable, setBioAvailable] = useState(false);
  /** هل توجد بصمة مسجّلة (isEnrolledAsync)؟ — سبر قدرة فقط، لا يمنع أي شيء */
  const [bioEnrolled, setBioEnrolled] = useState(false);
  /**
   * هل انتهى سبر البصمة (نجح أو فشل)؟ حارس منع الحبس لا يقرر «لا بصمة» قبل أن
   * ينتهي السبر: قراءة لم تكتمل ليست دليلاً على غياب الوسيلة.
   */
  const [bioProbed, setBioProbed] = useState(false);
  /** Enrolled/supported modalities reported by the platform. */
  const [bioSupportedTypes, setBioSupportedTypes] = useState<number[]>([]);
  /** هل البصمة متاحة ومسجّلة معاً؟ (تحدد ظهور الزر الثانوي في لوحة الرمز) */
  const bioEnabled = enabled && db.settings.biometricEnabled === true;
  const bioReady = bioEnabled && bioAvailable && bioEnrolled;
  const bioEnabledRef = useRef(bioEnabled);
  React.useLayoutEffect(() => {
    bioEnabledRef.current = bioEnabled;
  }, [bioEnabled]);
  const biometricPreference: BiometricPreference = normalizeBiometricPreference(
    db.settings.biometricPreference
  );
  const biometricIcon = biometricIconName(
    { supportedTypes: bioSupportedTypes },
    biometricPreference
  );

  /** هل يوجد رمز مضبوط؟ null = لم تُقرأ الحالة بعد (لا تُطلق بصمة تلقائية) */
  const [pinRevision, refreshPin] = React.useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribePinChanged(refreshPin), []);
  const pinKey = JSON.stringify([ownerId, getProfileScope(), enabled, pinRevision, bootReady]);
  const [checked, setChecked] = useState<{key:string; value:boolean} | null>(null);
  const pinSet = checked?.key === pinKey ? checked.value : null;
  /** حالة القفل المؤقت للرمز */
  const [attempts, setAttempts] = useState<PinAttemptState | null>(null);
  /** الأرقام المُدخلة (حتى ٦) */
  const [pin, setPin] = useState('');
  /** عملية تحقق جارية (خلالها تُعطَّل اللوحة) */
  const [pinBusy, setPinBusy] = useState(false);
  /** رسالة الخطأ: محاولات متبقية أو قفل مؤقت */
  const [pinMsg, setPinMsg] = useState<{ kind: 'wrong' | 'locked'; n: number } | null>(null);
  /** ساعة العد التنازلي (تُحدَّث كل ثانية أثناء القفل المؤقت) */
  const [nowTick, setNowTick] = useState(() => Date.now());
  /**
   * 🗝️ مسار «نسيت رمز PIN؟» (WS-H2): شاشة استعادة بمفتاح الطوارئ فوق شاشة القفل.
   * لا تُبنى إلا بضغطة صريحة، ولا تُفتح تلقائياً أبداً، والقفل يبقى قائماً حتى
   * ينجح الاسترداد فعلياً (`onApplyNewPin`).
   */
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  /**
   * هل توجد فتحة مفتاح طوارئ محفوظة لهذه المساحة؟ يحدد نص الزر التوضيحي فقط:
   * وجود المفتاح = دعوة مباشرة للاسترداد، وغيابه = إرشاد لإنشائه من الإعدادات.
   */
  const [recoveryKeyAvailable, setRecoveryKeyAvailable] = useState(false);
  /** معرّف المساحة النشطة — مصدره `getProfileScope` بعد اكتمال الإقلاع */
  const [recoverySpaceId, setRecoverySpaceId] = useState('');

  /**
   * عقد توفّر القفل الوحيد (`computeLockAvailability` من `lock-guard`):
   * الرمز (PIN) هو الطريقة الأولى على **كل** جهاز، والبصمة زر ثانوي إضافي يظهر
   * فقط عندما تكون متاحة ومسجّلة معاً. لا شرط في هذا العقد يمنع الفتح بالرمز.
   */
  const lockAvailability = computeLockAvailability({
    biometricAvailable: bioEnabled && pinSet === true && bioAvailable,
    biometricEnrolled: bioEnrolled,
    pinSet: pinSet === true,
  });

  /** هل انتهت قراءة شرط بوابة المستخدمين؟ (قبلها لا محتوى ولا قفل ولا بصمة) */
  const [gateProbe, setGateProbe] = useState<UserGateProbe>({ status: 'pending' });
  const gateChecked = gateProbe.status === 'resolved';
  /** هل البوابة مطلوبة الآن؟ (مستخدمان فأكثر + علم/لا جلسة) */
  const gateNeeded = gateProbe.status === 'resolved' && gateProbe.required;
  /**
   * 🔒 هل ما زال قفل الجهاز مطلوباً قبل عرض أسماء المستخدمين؟
   * true = شاشة قفل الجهاز وحدها معروضة، ولا تُركّب `UserGate` إطلاقاً (فلا اسم يُكشف).
   */
  const [deviceGatePending, setDeviceGatePending] = useState(false);
  /**
   * قراءة قفل الجهاز جارية: يبقى الغطاء المعتم (الشعار) مكان الأسماء حتى نعرف.
   * لازم عند تسجيل الخروج (لا سياق إقلاع) كي لا تُركّب البوابة ولو للحظة قبل القرار.
   */
  // React retries this render before committing children. Never paint the prior
  // user's unlocked route while a post-render effect catches up.
  const protection = JSON.stringify([ownerId, getProfileScope(), enabled]);
  if (ready && bootReady && bootChecked && protection !== lastProtection) {
    setLastProtection(protection);
    const verified = !!ownerId && ownerId === getSessionUserId() && isUserSessionUnlocked(ownerId);
    setLocked(enabled && !verified);
    setPin('');
    setPinMsg(null);
    setRecoveryOpen(false);
  }
  const noMethod = bootChecked && gateChecked && !gateNeeded && !deviceGatePending &&
    pinSet === false && bioProbed && !lockAvailability.biometricOffered;
  const locked = lockRequested;

  const [deviceGateChecking, setDeviceGateChecking] = useState(false);
  /** عملية اختيار مستخدم جارية — نقرة واحدة فقط */
  const [gateBusy, setGateBusy] = useState(false);
  const gateBusyRef = useRef(false);
  /** إعادة قراءة قرار البوابة دون تكرار تسجيل الإقلاع أو كشف المحتوى. */
  const gateRetryRef = useRef<(() => void) | null>(null);
  const gateReadGeneration = useRef(0);
  /** نسخة مرجعية من `gateNeeded` لمستمع AppState (لا يُعاد إنشاؤه عند كل تغيير) */
  const gateNeededRef = useRef(false);

  /** ١) حارس التزامن: مصادقة واحدة فقط في أي لحظة */
  const isAuthenticatingRef = useRef(false);
  /** ٢) لحظة انتهاء المصادقة — بداية فترة السماح الحقيقية */
  const authEndedAtRef = useRef(0);
  /** ٣) وقت الخروج الحقيقي — يُصفَّر إلى null فور نجاح المصادقة */
  const backgroundedAtRef = useRef<number | null>(null);
  /** ٤) هل صُرفت المحاولة التلقائية لهذا القفل؟ */
  const autoTriggeredRef = useRef(false);
  const wasEnabledRef = useRef(false);
  const mountedRef = useRef(true);
  /** حارس إدخال الرمز: نقرة مزدوجة لا تُطلق تحققين */
  const pinBusyRef = useRef(false);
  /** اسم طريقة التحقق والترجمة عبر refs: حتى يبقى `attemptUnlock` ثابتاً بلا إعادة إنشاء */
  const labelRef = useRef(t('lock.fingerprint'));
  const tRef = useRef(t);
  const bioLevelRef = useRef<BiometricLevel>('NONE');
  const bioPreferenceRef = useRef<BiometricPreference>('auto');
  const bioSupportedTypesRef = useRef<number[]>([]);
  const applyBiometricStatus = useCallback((status: BiometricStatus) => {
    const supportedTypes = Array.isArray(status.supportedTypes) ? status.supportedTypes : [];
    const level = status.level ?? 'NONE';
    bioLevelRef.current = level;
    bioSupportedTypesRef.current = supportedTypes;
    const nextLabel = tRef.current(
      biometricLabelKey({ supportedTypes }, bioPreferenceRef.current)
    );
    labelRef.current = nextLabel;
    setLabel(nextLabel);
    setBioAvailable(status.available === true);
    setBioEnrolled(status.enrolled === true);
    setBioSupportedTypes(supportedTypes);
    setBioProbed(true);
  }, []);
  /**
   * 👤 المستخدم النشِط (v3.9.1) — تُنسب إليه جلسة التحقق في الذاكرة، فيصحّ الانتقال
   * بين مساحات المستخدم نفسه بلا طلب بصمة جديدة. يُحدَّث مع تغيّر المخزون
   * (فتح مساحة/تبديل مستخدم) وهو **قراءة فقط**.
   */
  const activeUserIdRef = useRef<string | null>(null);

  /** مراقب عاصفة التصيير: أي حلقة تصيير توقف المحاولات التلقائية نهائياً */
  const renderTimesRef = useRef<number[]>([]);
  const stormRef = useRef(false);
  /**
   * 🔒 v3.9.2 — مرايا مراجع لثلاث حالات يحتاجها مستمع `AppState` بلا إعادة اشتراك:
   * هل هناك رمز مضبوط؟ هل البصمة مهيّأة؟ وهل التطبيق في الواجهة الآن؟
   */
  const pinSetRef = useRef<boolean | null>(null);
  const bioReadyRef = useRef(false);
  const manualOnlyRef = useRef(false);
  const appActiveRef = useRef(true);
  const authGeneration = useRef(0);

  // Count committed frames only. Discarded renders must not schedule timers.
  React.useLayoutEffect(() => {
    const now = Date.now();
    const times = renderTimesRef.current;
    times.push(now);
    if (times.length > 80) times.splice(0, times.length - 80);
    if (!stormRef.current && shouldTripRenderStorm(times, now)) {
      stormRef.current = true;
      if (stormTimerRef.current) clearTimeout(stormTimerRef.current);
      stormTimerRef.current = setTimeout(() => {
        stormTimerRef.current = null;
        if (!mountedRef.current) return;
        setStormTripped(true);
        setManualOnly(true);
        trace('RENDER_STORM');
      }, 0);
    }
  });

  useEffect(() => {
    tRef.current = t;
  }, [t]);
  useEffect(() => {
    bioPreferenceRef.current = biometricPreference;
  }, [biometricPreference]);
  // The visible wording/icon follows the chosen modality as soon as the preference changes.
  useEffect(() => {
    const nextLabel = t(biometricLabelKey({ supportedTypes: bioSupportedTypes }, biometricPreference));
    labelRef.current = nextLabel;
    setLabel(nextLabel);
  }, [biometricPreference, bioSupportedTypes, t]);

  /**
   * 📡 v4.0.0 / Phase 4A-2 — إشعار الشاشات لحظة القفل (بلا أي أثر على قرار القفل).
   *
   * شاشة «الحركات» تحمل نص بحث حساساً في حالة الواجهة؛ عند القفل يجب تفريغه كي
   * لا يظهر لأي ناظر عند أول فتح. الإشعار يقع مرة واحدة لكل انتقال إلى `locked`
   * (مرجع الحارس يمنع التكرار مع كل إعادة تصيير)، ولا يمسّ مكان `locked` ولا
   * حارساته — مجرّد استماع للقراءة.
   */
  const lockSignalRef = useRef(false);
  useEffect(() => {
    if (!locked) {
      lockSignalRef.current = false;
      return;
    }
    if (lockSignalRef.current) return;
    lockSignalRef.current = true;
    notifyAppLocked();
  }, [locked]);

  /**
   * 👤 v3.9.1 — معرّف المستخدم النشِط في مرجع، يُحدَّث مع كل تغيير مخزون
   * (فتح مساحة، عودة من الإعدادات، تبديل مستخدم). قراءة فقط وبلا أي كتابة.
   */
  React.useLayoutEffect(() => {
    if (!bootReady || activeUserIdRef.current !== ownerId) authGeneration.current++;
    if (bootReady) activeUserIdRef.current = ownerId ?? null;
  }, [bootReady,ownerId]);

  /** هل رُصد نطاق مساحة أول مرة؟ (أول رصد لا يُعدّ تبديلاً) */
  const scopeSeenRef = useRef(false);
  const scopeRef = useRef<string | null>(null);

  /**
   * 🔐 تبديل المساحة داخل نفس المستخدم لا يطلب بصمة/وجهاً من جديد (v3.9.1).
   *
   * القرار يعتمد جلسة المستخدم في الذاكرة وحدها:
   *  - جلسة مفتوحة لنفس المستخدم ⇒ تبقى الشاشة مفتوحة عند الانتقال بين مساحاته.
   *  - لا جلسة (بعد خمول/خلفية/تبديل مستخدم) ⇒ المساحة المقفولة تطلب وسيلتها كالمعتاد.
   *  - المساحة التي قفلها مطفأ لا تُغيّر حالة الجلسة (تعطيل قفل مساحة ليس قفلاً يدوياً).
   * أول رصد للنطاق يُسجَّل فقط ولا يُنفّذ شيئاً — كي لا يُقرأ الإقلاع كتبديل مساحة.
   */
  React.useLayoutEffect(() => {
    if (!ready || !bootReady || !bootChecked) return;
    const scope = getProfileScope();
    if (!scopeSeenRef.current) {
      scopeSeenRef.current = true;
      scopeRef.current = scope;
      return;
    }
    if (scope === scopeRef.current) return;
    scopeRef.current = scope;
    authGeneration.current++;
    if (!enabled || (ownerId && ownerId === getSessionUserId() && isUserSessionUnlocked(ownerId))) return;
    trace('SPACE_LOCK');
    clearUserSession();
    autoTriggeredRef.current = false;
    armAutoAttempt();
    markSessionLocked();
    void clearPersistedUnlock();
  }, [db, ready, bootReady, bootChecked, enabled, ownerId]);

  // مزامنة المرجع: مستمع AppState يحتاج «هل البوابة مطلوبة» بلا إعادة اشتراك
  useEffect(() => {
    gateNeededRef.current = gateNeeded;
  }, [gateNeeded]);

  // مزامنة مراجع القرار لمسار «العودة بعد خلفية» (v3.9.2) — قراءة فقط
  useEffect(() => {
    pinSetRef.current = pinSet;
  }, [pinSet]);
  useEffect(() => {
    bioReadyRef.current = bioReady;
  }, [bioReady]);
  useEffect(() => {
    manualOnlyRef.current = manualOnly;
  }, [manualOnly]);

  useEffect(() => {
    mountedRef.current = true;
    // تشخيص فقط: إعادة تركيب بعد فتح القفل تعني أن النظام أعاد بناء الشجرة
    if (isSessionUnlocked()) trace('REMOUNT');

    let alive = true;
    const checkGate = async (boot: Awaited<ReturnType<typeof registerBoot>> | null) => {
      const generation = ++gateReadGeneration.current;
      const current = () => alive && mountedRef.current && generation === gateReadGeneration.current;
      setGateProbe({ status: 'pending' });
      // 👥 بوابة المستخدمين أولاً: مع مستخدمين اثنين فأكثر لا يُستأنف أي فتح سابق.
      const decision = await probeUserGate(isUserGateRequired, USER_GATE_TIMEOUT_MS);
      if (!current()) return;
      if (decision.status !== 'resolved') {
        setGateProbe(decision);
        return;
      }
      const needGate = decision.required;

      // 🔒 قراءة قفل الجهاز قبل أي قرار: الأسماء لا تُعرض على جهاز مقفول.
      // مهلة قصيرة كحال البوابة: تعليق استدعاء النظام لا يحوّل شاشة البداية إلى غطاء دائم
      // (فشل مفتوح = تظهر البوابة بلا طبقة إضافية، ولا يُحبس المستخدم أبداً).
      const deviceLock = await withTimeout(readDeviceLock(), DEVICE_LOCK_TIMEOUT_MS, null);
      if (!current()) return;
      if (deviceLock) {
        // Preserve the real SecurityLevel/types so the device gate can use the
        // same weak/face and strong/fingerprint policy as the app lock.
        applyBiometricStatus(deviceLock);
      }

      setGateProbe(decision);
      if (needGate) {
        // لا استئناف فتح ولا بصمة تلقائية قبل اختيار المستخدم
        trace('USER_GATE');
        markSessionLocked();
        void clearPersistedUnlock();
        // الترتيب: قفل الجهاز ← بوابة المستخدمين ← قفل المساحة
        if (deviceLock && bioEnabledRef.current) {
          trace('DEVICE_GATE');
          // محاولة تلقائية واحدة فقط، بنفس حراس البصمة العادية
          autoTriggeredRef.current = false;
          armAutoAttempt();
          setDeviceGatePending(true);
        } else {
          setDeviceGatePending(false);
        }
        setLocked(true);
        setBootChecked(true);
        return;
      }

      // لا بوابة: قفل الجهاز لا معنى له هنا (المستخدم واحد ومساحته هي المقفولة)
      setDeviceGatePending(false);

      if (boot?.unlockedRecently) {
        /*
         * 🔒 v3.9.2: استئناف الفتح **للبصمة وحدها**. نافذة ١٥ ثانية وُجدت لعلاج
         * إعادة إنشاء `MainActivity` التي تُسببها نافذة البصمة النظامية على MIUI؛
         * أما الفتح برمز PIN فلا يُستأنف أبداً: الإقلاع البارد يعيد شاشة القفل دائماً.
         */
        const active = await withTimeout(getActiveUser(), USER_GATE_TIMEOUT_MS, null);
        if (!current()) return;
        if (appActiveRef.current && boot.ownerId && boot.ownerId === active?.id && shouldRestoreUnlockOnColdStart(boot)) {
          markSessionUnlocked(boot.ownerId);
          trace('UNLOCK_RESTORED');
          setLocked(false);
          setManualOnly(false);
        } else {
          trace('PIN_COLD_START_LOCK');
          setLocked(true);
        }
      } else if (boot?.bootLoop) {
        // ثلاث إقلاعات خلال ٢٠ ثانية: أوقف التلقائي تماماً واترك الزر اليدوي
        trace('BOOT_LOOP');
        setManualOnly(true);
        setLocked(true);
      }
      setBootChecked(true);
    };
    // Retrying only rechecks the gate; it never registers another boot or restores
    // an old persisted unlock after logout. The newest read owns the decision.
    gateRetryRef.current = () => { void checkGate(null); };
    const initialGeneration = gateReadGeneration.current;
    void (async () => {
      const boot = await withTimeout(registerBoot(), USER_GATE_TIMEOUT_MS, null);
      if (!alive || !mountedRef.current || initialGeneration !== gateReadGeneration.current) return;
      if (boot?.bootLoop) setManualOnly(true);
      await checkGate(boot);
    })();

    return () => {
      alive = false;
      // Invalidate the latest request, including one started after this effect.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      gateReadGeneration.current++;
      gateRetryRef.current = null;
      mountedRef.current = false;
      // خصوصية: عند تفكيك البوابة لا يبقى في الشجرة أي رقم مُدخل (الحالة تُفقد
      // مع المكوّن أصلاً، والمسح هنا تصريح بالنيّة لا أكثر — بلا أي خطر).
      setPin('');
    };
  }, [applyBiometricStatus]);

  /**
   * مستمع تسجيل الخروج: يرفع العلم في `logoutToUserGate` فتظهر البوابة فوراً،
   * والجلسة تُقفل حتى لا يبقى فتح سابق صالحاً لمستخدم آخر.
   */
  useEffect(() => {
    const unsubscribe = subscribeUserGate(() => {
      if (!mountedRef.current) return;
      trace('USER_GATE');
      markSessionLocked();
      // v3.9.1: تسجيل الخروج = تبديل مستخدم ⇒ جلسة التحقق السابقة تُصفَّر فوراً
      clearUserSession();
      void clearPersistedUnlock();
      setPin('');
      setPinMsg(null);
      setFailedOnce(false);
      // تسجيل الخروج يُغلق شاشة الاسترداد: مساحة أخرى = مفتاح طوارئ آخر
      setRecoveryOpen(false);
      setLocked(true);
      setGateProbe({ status: 'pending' });
      gateRetryRef.current?.();
    });
    return () => {
      unsubscribe();
    };
  }, []);

  // حالة البصمة (الاسم + توفّرها) — سبر قدرة لعرض الزر الثانوي في لوحة الرمز
  useEffect(() => {
    checkBiometric()
      .then((status) => {
        if (!mountedRef.current) return;
        applyBiometricStatus(status);
      })
      .catch(() => {
        // الاحتفاظ بالاسم الافتراضي — الفشل لا يعطّل البوابة. انتهى السبر (بلا نتيجة):
        // تبقى الشاشة محمية حتى التحقق أو إعداد رمز ثم التحقق منه.
        if (mountedRef.current) setBioProbed(true);
      });
  }, [applyBiometricStatus]);

  // قراءة حالة الرمز مرة واحدة عند الإقلاع: هل مضبوط؟ وكم محاولة متبقية؟
  useEffect(() => {
    let alive = true;
    void (async () => {
      const [hasPin, attemptState] = await Promise.all([
        hasPinSet().catch(() => null),
        getPinAttemptState().catch(() => PIN_ATTEMPTS_FALLBACK),
      ]);
      if (!alive || !mountedRef.current) return;
      if (hasPin !== null) setChecked({key:pinKey, value:hasPin});
      setAttempts(attemptState);
      setNowTick(Date.now());
      if (attemptState.lockedUntil > Date.now()) {
        setPinMsg({
          kind: 'locked',
          n: Math.ceil((attemptState.lockedUntil - Date.now()) / 1000),
        });
      }
    })();
    return () => {
      alive = false;
    };
  }, [pinKey]);

  /**
   * 🗝️ قراءة وجود مفتاح الطوارئ لهذه المساحة (WS-H2) — قراءة فقط لهيكل السجل،
   * بلا أي `KDF` وبلا فكّ تغليف، فلا تُبطئ شاشة القفل ولا تلمس أي مفتاح.
   * أي فشل (مساحة بلا معرّف، أو مخزن غير متاح) = «لا مفتاح معروف»: النص يرشد
   * المستخدم إلى الإعدادات، ولا يُعرض زر استرداد كاذب.
   */
  useEffect(() => {
    let alive = true;
    void (async () => {
      const scope = getProfileScope();
      if (!alive || !mountedRef.current) return;
      setRecoverySpaceId(scope ?? '');
      if (!scope) {
        setRecoveryKeyAvailable(false);
        return;
      }
      const present = await hasRecoveryKey(scope).catch(() => false);
      if (!alive || !mountedRef.current) return;
      setRecoveryKeyAvailable(present);
    })();
    return () => {
      alive = false;
    };
    // `ready`/`pinSet` تتغيّر بعد الإقلاع، و`getProfileScope` لا يُضبط قبله
  }, [pinSet, ready]);

  // تفعيل القفل (أو إقلاع بارد) = قفل حقيقي جديد — إلا إن كانت الجلسة مفتوحة بالفعل
  React.useLayoutEffect(() => {
    if (!bootChecked || !bootReady) return;
    if (enabled && !wasEnabledRef.current && (!isSessionUnlocked() || !ownerId || ownerId !== getSessionUserId())) {
      backgroundedAtRef.current = null;
      armAutoAttempt(); // تفعيل القفل (أو إقلاع بارد) = محاولة تلقائية واحدة مسموحة
    }
    if (!enabled) {
      // v3.9.1: تعطيل القفل **يدوياً** يُنهي جلسة التحقق في الذاكرة
      if (wasEnabledRef.current) clearUserSession();
      markSessionLocked();
      trace('LOCK_DISABLED');
      void clearPersistedUnlock();
    }
    wasEnabledRef.current = enabled;
  }, [enabled, bootChecked, bootReady, ownerId]);

  /**
   * v4.6.0 / M2 — اهتزاز خطأ الرمز: ≤ 3 دورات ضمن `motion.duration.fast`.
   * يُستدعى فقط بعد أن يرفض `verifyPin` الرمز. Reduce Motion: بلا اهتزاز
   * (يكفي تغيّر اللون/الأيقونة في رسالة الخطأ).
   */
  const triggerShake = useCallback(() => {
    if (reducedMotionRef.current) {
      shakeX.value = 0;
      return;
    }
    // floor: 6 × floor(motion.duration.fast / 6) = 6 × 30ms = 180ms — ثلاث دورات كاملة.
    const step = Math.floor(motion.duration.fast / 6);
    const timing = (toValue: number) => withTiming(toValue, {
      duration: step,
      easing: Easing.out(Easing.cubic),
      reduceMotion: ReduceMotion.System,
    });
    shakeX.value = withSequence(
      timing(-8), timing(8), timing(-6), timing(6), timing(-3), timing(0),
    );
  }, [shakeX]);

  /**
   * v4.6.0 / M2 — ومضة نجاح واحدة: شارة القفل تتلاشى وتتسع بنابض `motion.spring`
   * مع ومضة `motion.emeraldGlow` واحدة ≤ `motion.duration.slow`، ثم يُزال الغطاء
   * ليبدأ دخول المحتوى المتدرّج. تبدأ بعد نجاح التحقق فقط (`handleUnlocked`).
   */
  const startUnlockBurst = useCallback(() => {
    if (reducedMotionRef.current) return;
    if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
    setUnlockBurst(true);
    burstProgress.value = 0;
    burstGlow.value = 0;
    burstProgress.value = withSpring(1, { ...motion.spring, reduceMotion: ReduceMotion.System });
    const half = Math.round(motion.duration.slow / 2);
    burstGlow.value = withSequence(
      withTiming(0.42, { duration: half, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System }),
      withTiming(0, { duration: motion.duration.slow - half, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System }),
    );
    burstTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setUnlockBurst(false);
    }, motion.duration.slow + 60);
  }, [burstGlow, burstProgress]);

  useEffect(() => {
    if (!reducedMotion) return;
    // تقليل الحركة أثناء أي حركة جارية: استقرار فوري بلا انتظار مؤقّت.
    cancelAnimation(shakeX);
    shakeX.value = 0;
    burstProgress.value = 1;
    burstGlow.value = 0;
    if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
    if (unlockBurst) setUnlockBurst(false);
  }, [reducedMotion, shakeX, burstProgress, burstGlow, unlockBurst]);

  useEffect(() => () => {
    if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
    if (stormTimerRef.current) clearTimeout(stormTimerRef.current);
    cancelAnimation(shakeX);
    cancelAnimation(burstProgress);
    cancelAnimation(burstGlow);
  }, [shakeX, burstProgress, burstGlow]);

  // إعادة القفل/تبديل المساحة: يُزال غطاء النجاح فوراً ولا تُستأنف حركة ناقصة.
  useEffect(() => {
    if (!lockRequested) return;
    if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
    cancelAnimation(burstProgress);
    cancelAnimation(burstGlow);
    burstProgress.value = 1;
    burstGlow.value = 0;
    setUnlockBurst(false);
  }, [lockRequested, burstProgress, burstGlow]);

  /**
   * مسار النجاح الموحّد (رمز أو بصمة): جلسة مفتوحة + فتح مستمر + إغلاق الطبقة.
   * يُستدعى دائماً بعد التحقق فقط، فلا يوجد مسار «فتح بلا تحقق».
   *
   * 🔒 v3.9.2: الوسيلة تُمرَّر صراحةً (`pin` أو `biometric`) وتُحفظ مع وقت الفتح،
   * فتُستأنف جلسة البصمة وحدها بعد إعادة تشغيل JS، بينما فتح الرمز يعيد شاشة القفل
   * عند الإقلاع البارد دائماً (`shouldRestoreUnlockOnColdStart`).
   * وتُنظَّف طبقات الواجهة بعد النجاح: لوحة مفاتيح مفتوحة من خلف الغطاء كانت تُبقي
   * قياس تخطيط معلّقاً لحظة رفع الغطاء — أحد أسباب السطح الأسود على أندرويد 14/15.
   */
  const handleUnlocked = useCallback((method: 'pin' | 'biometric' = 'biometric') => {
    // ٣) تصفير الخمول فور النجاح: لا مدة قديمة تُحسب عند إغلاق نافذة البصمة
    backgroundedAtRef.current = null;
    // ٥) حفظ الفتح في التخزين: ينجو من إعادة تشغيل JS بعد إعادة إنشاء النشاط
    markSessionUnlocked(activeUserIdRef.current);
    markUserSessionUnlocked(activeUserIdRef.current);
    trace(method === 'pin' ? 'AUTH_OK_PIN' : 'AUTH_OK');
    hapticAuthSuccess();
    startUnlockBurst();
    void persistUnlock(Date.now(), method, activeUserIdRef.current);
    setManualOnly(false);
    setFailedOnce(false);
    setPinMsg(null);
    setLocked(false);
    // تنظيف السطح: لا لوحة مفاتيح عالقة، ولا قياس مؤجّل يعيد ترتيب الشاشة بعد الكشف
    try {
      Keyboard.dismiss();
    } catch {
      // بيئة بلا لوحة مفاتيح (اختبارات): لا شيء نفعله
    }
    // 🖼️ v3.9.2 — نبضة رسم واحدة بعد رفع الغطاء: تُجبر السطح الأصلي على إعادة
    // الرسم بعد آخر حركة تخطيط، فلا يبقى سطح أسود (`NO_SURFACE`) على أندرويد 14/15.
    try {
      setTimeout(() => {
        if (mountedRef.current) trace('SURFACE_OK');
      }, 0);
    } catch {
      // بيئة بلا مؤقتات (اختبارات): لا شيء نفعله
    }
  }, [startUnlockBurst]);

  /**
   * محاولة الفتح بالبصمة — دالة ثابتة (useCallback بلا اعتماديات) تقرأ كل شيء من refs،
   * فلا تُعاد إنشاؤها عند إعادة التصيير ولا تُعيد إطلاق المصادقة تلقائياً.
   */
  const attemptUnlock = useCallback(async () => {
    if (isAuthenticatingRef.current) return; // لا استدعاء متداخل أبداً
    isAuthenticatingRef.current = true;
    trace('AUTH_START');
    if (mountedRef.current) setChecking(true);
    try {
      const generation = authGeneration.current;
      await new Promise<void>(resolve=>setTimeout(resolve,300));
      const ok = await biometricFirst(tRef.current('lock.unlockWith', { label: labelRef.current }),
        () => mountedRef.current && generation === authGeneration.current && appActiveRef.current && bioReadyRef.current,
        bioLevelRef.current, bioPreferenceRef.current, bioSupportedTypesRef.current);
      if (generation !== authGeneration.current || !appActiveRef.current) return;
      if (!mountedRef.current) return;
      if (ok) {
        handleUnlocked('biometric');
      } else {
        trace('AUTH_FAIL');
        setFailedOnce(true);
      }
    } catch {
      trace('AUTH_FAIL');
      if (mountedRef.current) setFailedOnce(true);
    } finally {
      isAuthenticatingRef.current = false;
      // ٢) فترة السماح تبدأ من **انتهاء** المصادقة (نجحت أو فشلت)، لا من بدايتها
      authEndedAtRef.current = Date.now();
      if (mountedRef.current) setChecking(false);
    }
  }, [handleUnlocked]);

  /**
   * 🔒 فتح **الجهاز** (بصمة/وجه/رمز الشاشة) قبل عرض أسماء المستخدمين.
   * ليس فتحاً للتطبيق: لا جلسة مفتوحة ولا فتح مستمر في التخزين — بعد النجاح يُنزع
   * الغطاء فقط فتُعرض بوابة الاختيار، ثم يأتي قفل المساحة المختارة كالمعتاد.
   * يشارك نفس حراس البصمة العادية: `isAuthenticatingRef` (لا نافذتين)، وفترة السماح
   * `authEndedAtRef` (أحداث AppState الانتقالية لا تُقفل شيئاً)، وقاطع التيار.
   */
  const attemptDeviceUnlock = useCallback(async () => {
    if (isAuthenticatingRef.current) return; // لا استدعاء متداخل أبداً
    isAuthenticatingRef.current = true;
    trace('DEVICE_AUTH_START');
    if (mountedRef.current) setChecking(true);
    try {
      const generation = authGeneration.current;
      const ok = await biometricFirst(tRef.current('lock.deviceFirst'),
        () => generation===authGeneration.current && mountedRef.current && appActiveRef.current && bioReadyRef.current,
        bioLevelRef.current, bioPreferenceRef.current, bioSupportedTypesRef.current);
      if (generation !== authGeneration.current || !appActiveRef.current) return;
      if (!mountedRef.current) return;
      if (ok) {
        backgroundedAtRef.current = null;
        trace('DEVICE_AUTH_OK');
        setFailedOnce(false);
        // النجاح يزيل الغطاء فقط — لا شيء من بيانات أي مستخدم يُفتح هنا
        setDeviceGatePending(false);
      } else {
        trace('DEVICE_AUTH_FAIL');
        setFailedOnce(true);
      }
    } catch {
      trace('DEVICE_AUTH_FAIL');
      if (mountedRef.current) setFailedOnce(true);
    } finally {
      isAuthenticatingRef.current = false;
      authEndedAtRef.current = Date.now();
      if (mountedRef.current) setChecking(false);
    }
  }, []);

  /** محاولة الفتح بالرمز: تحقق ثم عدّاد فشل/قفل ثم نفس مسار النجاح */
  const submitPin = useCallback(async () => {
    if (pinBusyRef.current || isAuthenticatingRef.current) return;
    if (pin.length < PIN_MIN_LENGTH) return;
    pinBusyRef.current = true;
    isAuthenticatingRef.current = true;
    if (mountedRef.current) setPinBusy(true);
    trace('PIN_SUBMIT');
    try {
      const generation = authGeneration.current;
      const scope = getProfileScope();
      const attempts = await getPinAttemptState();
      if (!mountedRef.current || generation !== authGeneration.current || scope !== getProfileScope() || !appActiveRef.current) return;
      if (attempts.lockedUntil > Date.now()) {
        setAttempts(attempts);
        setNowTick(Date.now());
        setPin('');
        setPinMsg({ kind: 'locked', n: Math.ceil((attempts.lockedUntil - Date.now()) / 1000) });
        return;
      }
      const ok = await verifyPin(pin);
      // خصوصية: يُمسح الرمز من حالة React **فوراً** في نفس دورة التحقق، وقبل أي
      // `await` تالٍ (تصفير العدّاد ثم الفتح): لا يبقى أي رقم مُدخل في `useState`
      // بعد النجاح ولا بين التحقق والفتح.
      setPin('');
      if (!mountedRef.current) return;
      if (ok) {
        if (generation !== authGeneration.current || scope !== getProfileScope() || !appActiveRef.current) return;
        const migration = await import('../security/migration/envelopeMigration');
        if (scope && await migration.committedEnvelope(scope)) {
          await migration.unlockEnvelopeSession(migration.getDefaultEnvelopeStateStore(),scope,pin);
        }
        if (generation !== authGeneration.current || scope !== getProfileScope() || !appActiveRef.current) return;
        await resetPinFailures();
        if (!mountedRef.current) return;
        setAttempts(PIN_ATTEMPTS_FALLBACK);
        setPinMsg(null);
        if (generation === authGeneration.current && scope === getProfileScope() && appActiveRef.current) handleUnlocked('pin');
        return;
      }
      // رمز خاطئ: نسجّل الفشل ثم نعرض المحاولات المتبقية أو القفل المؤقت
      const state = await registerPinFailure();
      if (!mountedRef.current) return;
      setAttempts(state);
      setPin('');
      setNowTick(Date.now());
      hapticAuthError();
      triggerShake();
      if (state.lockedUntil > Date.now()) {
        trace('PIN_LOCK');
        setPinMsg({ kind: 'locked', n: Math.ceil((state.lockedUntil - Date.now()) / 1000) });
      } else {
        trace('PIN_FAIL');
        setPinMsg({ kind: 'wrong', n: state.attemptsLeft });
      }
    } catch {
      trace('PIN_FAIL');
      hapticAuthError();
      triggerShake();
      if (mountedRef.current) setPinMsg({ kind: 'wrong', n: Math.max(0, PIN_MAX_ATTEMPTS - 1) });
    } finally {
      pinBusyRef.current = false;
      isAuthenticatingRef.current = false;
      // فترة السماح تبدأ من انتهاء محاولة الرمز كذلك (نافذة البصمة قد تُفتح بعدها)
      authEndedAtRef.current = Date.now();
      if (mountedRef.current) setPinBusy(false);
    }
  }, [handleUnlocked, pin, triggerShake]);

  /* ---------- 🗝️ مسار استرداد «نسيت رمز PIN؟» (WS-H2) ---------- */

  /**
   * فتح شاشة الاسترداد: ضغطة صريحة فقط، ولا تُفتح بلا معرّف مساحة (فلا مفتاح
   * طوارئ يُقرأ ولا `KeyRing` يُفكّ). القفل يبقى قائماً أثناءها: الشاشة طبقة
   * ملء الشاشة فوق المحتوى المقفول، ولا شيء من بيانات المستخدم يظهر تحتها.
   */
  const openRecovery = useCallback(() => {
    if (pinBusyRef.current || isAuthenticatingRef.current) return;
    if (!recoverySpaceId) return;
    trace('RECOVERY_OPEN');
    setPin('');
    setPinMsg(null);
    setRecoveryOpen(true);
  }, [recoverySpaceId]);

  /**
   * تعيين رمز PIN الجديد بعد نجاح استرداد مفتاح الورق.
   *
   * هذا هو الباب الوحيد للكتابة: `applyRecoveredSpaceKeyAndPin` يقارن الـ`KeyRing`
   * المستعاد بمفاتيح هذا الجهاز **قبل** أي كتابة، فمفتاح ورقي من مساحة أخرى
   * يُرفض بلا مساس بأي سجل. وبعد النجاح: عدّاد محاولات نظيف + جلسة مفتوحة +
   * `setLocked(false)` — فيبقى المستخدم داخل الشاشة (ليرا مفتاحه الجديد) ثم
   * يخرج منها إلى المحفظة مفتوحة بلا خطوة إضافية.
   */
  const applyRecoveredPin = useCallback(
    async (keyRing: Uint8Array, newPin: string) => {
      if (!recoverySpaceId) throw new Error('recovery-space-missing');
      const generation = authGeneration.current;
      await applyRecoveredSpaceKeyAndPin(recoverySpaceId, keyRing, newPin);
      if (generation !== authGeneration.current || !appActiveRef.current) return;
      if (!mountedRef.current) return;
      pinBusyRef.current = false;
      isAuthenticatingRef.current = false;
      backgroundedAtRef.current = null;
      authEndedAtRef.current = Date.now();
      setPin('');
      setPinMsg(null);
      setAttempts(PIN_ATTEMPTS_FALLBACK);
      refreshPin();
      trace('RECOVERY_PIN_APPLIED');
      handleUnlocked('pin');
    },
    [handleUnlocked, recoverySpaceId]
  );

  /** إغلاق شاشة الاسترداد: المحتوى يظهر فقط إن كان القفل قد فُكّ فعلاً */
  const closeRecovery = useCallback(() => {
    setRecoveryOpen(false);
  }, []);

  /**
   * اختيار مستخدم من البوابة:
   *  ١) `signInUser` يفعّل أول مساحة له ويُعيد معرّفها.
   *  ٢) `clearUserGate` يمسح علم البوابة (لا حذف بيانات).
   *  ٣) مزامنة المتجر مع المساحة الجديدة بقراءة فقط (لا نكتب فوق بيانات أحد).
   *  ٤) مسار الفتح العادي: القفل يُقرأ من مخزون المساحة الهدف (فشل القراءة = مقفلة)،
   *     فإن كان مطفأً دخل مباشرة، وإلا فالرمز/البصمة كما هما.
   */
  const pickUser = useCallback(
    async (userId: string) => {
      if (gateBusyRef.current) return;
      gateBusyRef.current = true;
      if (mountedRef.current) setGateBusy(true);
      try {
        // v3.9.1: اختيار مستخدم آخر يُبطل أي جلسة تحقق سابقة قبل أي قراءة لمساحته
        clearUserSession();
        const profileId = await signInUser(userId);
        // الهوية معلومة هنا بالضبط: نُثبّتها فوراً كي تُنسب جلسة الفتح القادمة للمستخدم
        // الجديد لا للسابق (الأثر التالي لقراءة المخزون يصله متأخراً)
        activeUserIdRef.current = userId;
        if (!profileId) throw Error('profile-unavailable');
        await reloadActiveProfile();
        if (!mountedRef.current) return;
        if (getProfileScope() !== profileId) throw Error('profile-mismatch');
        await clearUserGate();
        const profileLocked = await getProfileLockEnabled(profileId);
        if (!mountedRef.current) return;
        setGateProbe({ status: 'resolved', required: false });
        if (!profileLocked) {
          // المساحة غير محمية: دخول مباشر بلا نافذة تحقق
          setLocked(false);
          return;
        }
        // مسار الفتح العادي (رمز/بصمة) — كل الحراس تُعاد إلى حالتها الأولى
        backgroundedAtRef.current = null;
        autoTriggeredRef.current = false;
        armAutoAttempt();
        markSessionLocked();
        void clearPersistedUnlock();
        setPin('');
        setPinMsg(null);
        setFailedOnce(false);
        setLocked(true);
        setBootChecked(true);
        const [hasPin, attemptState] = await Promise.all([
          hasPinSet().catch(() => null),
          getPinAttemptState().catch(() => PIN_ATTEMPTS_FALLBACK),
        ]);
        if (!mountedRef.current) return;
        refreshPin();
        setAttempts(attemptState);
        setNowTick(Date.now());
        // بصمة واحدة بعد الاختيار إن لم يكن هناك رمز — لا نوافذ متداخلة أبداً
        if (hasPin === false) setDeviceGatePending(false);
      } catch {
        if (mountedRef.current) {
          trace('USER_GATE_RETRY');
          clearUserSession();
          setLocked(true);
          setGateProbe({ status: 'resolved', required: true });
        }
        throw Error('profile-unavailable');
      } finally {
        gateBusyRef.current = false;
        if (mountedRef.current) setGateBusy(false);
      }
    },
    [reloadActiveProfile]
  );

  // ملاحظة تصميمية: لا يوجد أي زر «متابعة بالمستخدم الحالي» (تخطٍّ للبوابة) — البوابة
  // اختيار مستخدم فقط. مسار الفشل الوحيد هو إعادة المحاولة داخل `UserGate` نفسها.

  // مؤقّت القفل المؤقت: يحدّث العد التنازلي ثم يُعيد قراءة الحالة عند الانتهاء
  useEffect(() => {
    const until = attempts?.lockedUntil ?? 0;
    if (until <= 0 || until <= Date.now()) return;
    const id = setInterval(() => {
      const tick = Date.now();
      if (!mountedRef.current) return;
      setNowTick(tick);
      if (tick >= until) {
        clearInterval(id);
        getPinAttemptState()
          .then((state) => {
            if (!mountedRef.current) return;
            setAttempts(state);
            setPinMsg(null);
          })
          .catch(() => {
            // تعذّرت القراءة: يبقى العد التنازلي صفراً وتعود المحاولة عند أول إدخال
          });
      }
    }, 1000);
    return () => clearInterval(id);
  }, [attempts]);

  // القفل التلقائي بعد الغياب — القرار كله من وحدة الحارس النقية (مُختبَرة)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      appActiveRef.current = state === 'active';
      if (state === 'background') {
        notifyAppLocked();
        clearUserSession();
        void clearPersistedUnlock();
        authGeneration.current++;
        if (enabled && immediateLock && !gateNeededRef.current) {
          setLocked(true);
          setPinMsg(null);
        }
      }
      // خصوصية: أي خروج من الواجهة (ولو كان نافذة البصمة النظامية أو تبديل تطبيق)
      // يمسح الأرقام المُدخلة فوراً — يحدث هذا قبل قرار القفل، وفي كل الحالات،
      // فلا يبقى رمز جزئي في الذاكرة أثناء غياب المستخدم.
      if (state !== 'active') setPin('');
      if (state === 'active') {
        // إعادة فحص توفر البصمة عند العودة للواجهة (Redmi Pad 2 / أجهزة بصمة ضعيفة)
        void checkBiometric().then((status) => {
          if (mountedRef.current) {
            applyBiometricStatus(status);
          }
        }).catch(() => undefined);
      }
      const decision = decideAppStateEvent({
        state,
        now: Date.now(),
        enabled,
        // 🔒 v3.9.2: المهلة من الإعدادات (الغياب = فوري عند الخلفية)
        autoLockMs,
        immediateRelock: immediateLock,
        authenticating: isAuthenticatingRef.current,
        authEndedAt: authEndedAtRef.current,
        backgroundedAt: backgroundedAtRef.current,
      });
      /**
       * أثناء المصادقة: لا إعادة قفل ولا تسجيل خمول إطلاقاً.
       *
       * 🔒 v3.9.3 — لكن حدثاً مُهمَلاً يحمل `transient` هو **خروج حقيقي** وقع داخل
       * فترة السماح (زر «الرئيسية» مباشرة بعد الفتح): نُسجّل وقته بلا أي قفل الآن،
       * فإذا رجع المستخدم بعد انتهاء الفترة يجد القرار غياباً فعلياً فيقفل فوراً.
       * كان الرجوع هنا مبكراً يُلغي تسجيل الخروج، فيُرجع التطبيق مفتوحاً بلا رمز
       * عند العودة — وهو عطل v3.9.2 الميداني (لقطات 21، 32، 128، 218).
       */
      if (decision.ignored) {
        if (decision.transient) {
          backgroundedAtRef.current = decision.backgroundedAt;
          if (decision.backgroundedAt != null) trace('EXIT_IN_GRACE');
        }
        return;
      }
      // تتبّع الواجهة: تُستعمل لمنع أي نافذة بصمة تُطلق والتطبيق في الخلفية
      appActiveRef.current = state === 'active';
      // v3.9.1: خروج حقيقي من الواجهة (خارج نافذة البصمة/فترة السماح) يُصفّر جلسة
      // التحقق على مستوى المستخدم فوراً — فلا تبقى جلسة صالحة من قبل الغياب.
      if (state !== 'active') clearUserSession();
      /**
       * 🔒 v3.9.2 — نافذة الاستئناف القصيرة (١٥ ثانية) تُبطَل فوراً عند أي خروج
       * حقيقي من الواجهة: التطبيق لا يُفتح أبداً بلا بصمة/رمز بعد إخراجه للخلفية
       * أو إغلاقه، وتبقى النافذة للمسار الوحيد المبرَّر: إعادة إنشاء النشاط داخل
       * الواجهة أثناء نافذة البصمة (حيث `decision.ignored` تحجب التصفير).
       */
      if (shouldDropPersistedUnlock(state, decision.ignored, enabled)) {
        trace('PERSIST_DROPPED');
        void clearPersistedUnlock();
      }
      backgroundedAtRef.current = decision.backgroundedAt;
      /**
       * 🔒 v3.9.2 — الوضع «فوري عند الخلفية»: يُقفل الغطاء **لحظة** الخروج لا لحظة
       * العودة، فلا تظهر ولو إطاراً واحداً من المحتوى المالي عند تبديل التطبيقات.
       * لا يُفكّك شيء ولا يُعاد تركيب الشجرة — يظهر غطاء القفل فقط (طبقة مطلقة).
       */
      if (
        state !== 'active' &&
        enabled &&
        immediateLock &&
        !gateNeededRef.current &&
        !isAuthenticatingRef.current
      ) {
        markSessionLocked();
        void clearPersistedUnlock();
        setPin('');
        setPinMsg(null);
        setLocked(true);
      }
      if (decision.relock) {
        // قفل حقيقي بعد خمول فعلي: يُصفَّر قاطع التيار ويُعاد تسليح محاولة واحدة
        autoTriggeredRef.current = false;
        armAutoAttempt();
        markSessionLocked();
        // v3.9.1: انتهاء مهلة الخمول يُنهي جلسة التحقق للمستخدم فوراً
        clearUserSession();
        trace('RELOCK');
        setFailedOnce(false);
        void clearPersistedUnlock();
        setPin('');
        setPinMsg(null);
        // خمول فعلي: تُغلق شاشة الاسترداد أيضاً حتى لا تبقى مفتوحة فوق قفل جديد
        setRecoveryOpen(false);
        setLocked(true);
        // لو كانت بوابة المستخدمين هي الظاهرة: أعد قفل الجهاز قبل إعادة كشف الأسماء
        // (هذه ليست حلقة: لا تدخل هنا إلا بعد خمول فعلي تجاوز ربع ساعة)
        if (gateNeededRef.current) {
          void readDeviceLock().then((deviceLock) => {
            if (!deviceLock || !mountedRef.current || !bioReadyRef.current) return;
            trace('DEVICE_GATE');
            setDeviceGatePending(true);
          });
        } else if (
          /**
           * 🔒 جهاز عليه رمز PIN وبصمة مسجّلة (وليس الوضع اليدوي ولا عاصفة محاولات):
           * إعادة القفل بعد خمول فعلي تُطلق محاولة بصمة تلقائية واحدة بنفس قاطع التيار.
           * بدون رمز PIN أو بدون بصمة جاهزة تبقى اللوحة ظاهرة بلا نافذة تلقائية.
           */
          pinSetRef.current === true &&
          bioReadyRef.current &&
          !manualOnlyRef.current &&
          !stormRef.current
        ) {
          const at = Date.now();
          if (canAutoPromptNow(autoTriggeredRef.current, at)) {
            autoTriggeredRef.current = true;
            noteAutoTrigger(at);
            void attemptUnlock();
          }
        }
      }
    });
    return () => sub.remove();
  }, [enabled, autoLockMs, immediateLock, attemptUnlock, applyBiometricStatus]);

  // المصادقة التلقائية: مرة واحدة فقط في هذه العملية (حتى لو أُعيد تركيب المكوّن)
  useEffect(() => {
    if (!bootChecked || !gateChecked) return;
    // 🔒 v3.9.2: لا نافذة بصمة نظامية والتطبيق خارج الواجهة (بعد قفل الخلفية الفوري)
    if (!appActiveRef.current) return;
    // 🔒 قفل الجهاز قبل البوابة: نافذة واحدة تلقائية فقط، والزر اليدوي بديل دائم
    if (gateNeeded && deviceGatePending) {
      if (manualOnly || stormTripped) return; // حالة طوارئ: الزر اليدوي فقط
      const nowDevice = Date.now();
      if (!canAutoPromptNow(autoTriggeredRef.current, nowDevice)) return;
      autoTriggeredRef.current = true;
      noteAutoTrigger(nowDevice);
      void attemptDeviceUnlock();
      return;
    }
    // بوابة المستخدمين ظاهرة: لا نافذة بصمة تحتها إطلاقاً (نوافذ متداخلة = حلقة MIUI)
    if (gateNeeded) return;
    if (!locked) return;
    // الرمز أولاً: متى كان هناك رمز (أو لم تُقرأ حالته بعد) لا نافذة بصمة تلقائية
    if (pinSet !== true || !lockAvailability.biometricOffered || !bioReady || checking) return;
    if (manualOnly || stormTripped) {
      // حالة طوارئ: الزر اليدوي فقط، بلا أي نافذة بصمة تلقائية
      return;
    }
    const now = Date.now();
    if (!canAutoPromptNow(autoTriggeredRef.current, now)) return; // قاطع التيار + حارس العملية
    autoTriggeredRef.current = true;
    noteAutoTrigger(now);
    void attemptUnlock();
  }, [
    locked,
    bootChecked,
    gateChecked,
    gateNeeded,
    deviceGatePending,
    manualOnly,
    stormTripped,
    pinSet,
    lockAvailability.biometricOffered, bioReady, checking, failedOnce,
    attemptUnlock,
    attemptDeviceUnlock,
  ]);

  // A legacy lock with no method remains covered through setup and PIN verification.
  const [repairOpen, setRepairOpen] = useState(false);

  const deviceGate = gateChecked && gateNeeded && deviceGatePending;
  // قراءة قفل الجهاز جارية (بعد تسجيل خروج): الغطاء المعتم فقط، بلا أسماء
  const gateCounterCover = deviceGateChecking && !deviceGatePending;
  const showGate = gateChecked && gateNeeded && !deviceGatePending && !gateCounterCover;
  // قفل الجهاز يظهر حتى لو كان قفل المساحة مطفأً (أسماء المستخدمين محمية بقفل النظام)
  // 🗝️ وأثناء شاشة الاسترداد تُخفى بطاقة القفل: الشاشة نفسها هي الواجهة الظاهرة.
  const lockCardVisible = deviceGate || (enabled && locked && !showGate && !gateCounterCover);
  const showLock = !recoveryOpen && lockCardVisible;
  /** قبل معرفة شرط البوابة (أو أثناء قراءة قفل الجهاز): غطاء معتم قصير فلا يظهر محتوى أحد */
  const showBootCover = !ready || !bootReady || !bootChecked || shouldKeepUserGateBootCover(gateProbe) || gateCounterCover;
  /** هل يغطي أي غطاء ملء الشاشة محتوى التطبيق الآن؟ (يُخفي شريط التراجع بلا تفكيكه) */
  // A stalled critical read must never become an implicit unlock. Allow a
  // deliberate restart instead of starting concurrent ledger/key migrations.
  const firstBoot = useRef(true);
  const [bootDelayed, setBootDelayed] = useState(false);
  useEffect(() => {
    if (!showBootCover) {
      firstBoot.current = false;
      setBootDelayed(false);
    }
    if (!firstBoot.current) return;
    const timer = setTimeout(() => setBootDelayed(true), 2500);
    return () => clearTimeout(timer);
  }, [showBootCover]);
  const appCovered = showGate || showBootCover || lockCardVisible || recoveryOpen;

  /* ---------- اختصارات المشغّل: استئناف الوجهة بعد الفتح فقط ---------- */

  /**
   * المسار الحالي في مرجع: يُستعمل لكشف أن راوتر إكسبو سبقنا إلى وجهة الاختصار
   * (رابط دافئ وصل تحت غطاء القفل) فلا ندفع شاشة ثانية مطابقة للمكدّس.
   */
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  /**
   * سياق الإقلاع لـ`resumePendingShortcutRoute`: قرار `bootTarget` يحتاج قاعدة
   * البيانات وعدد المستخدمين والجاهزية، ويعيش في المتجر — لا في وحدة المسار —
   * لذلك يُسجَّل هنا كمرجع حيّ (يُحدَّث مع كل تغيّر) بدل تمريره في العقد.
   */
  useEffect(() => {
    registerShortcutBootContext(() => ({ db, profileCount, ready }));
  }, [db, profileCount, ready]);

  /**
   * بوابة اختصارات المشغّل — الترتيب هنا هو الضمانة:
   *  ١) ما دام أي غطاء ملء الشاشة معروضاً (قفل/بوابة مستخدمين/غطاء إقلاع) فالتطبيق
   *     **مقفل** بحسب هذه الوحدة: تُصفَّر الحالة ولا يُستأنف أي شيء.
   *  ٢) عندما يصير `appCovered === false` فالفتح **صار مثبَّتاً في الـcommit**
   *     (التأثير يعمل بعد التثبيت لا قبله) — وعندها فقط `markAppUnlocked` ثم
   *     `resumePendingShortcutRoute` (push مرة واحدة، فيعمل زر الرجوع).
   *  ٣) قبل الاستئناف: إن كان المسار الحالي هو وجهة الاختصار نفسها فالراوتر وصل
   *     إليها بنفسه أثناء الغطاء — تُسقط الوجهة المعلّقة ولا تُدفع مرّتين.
   *  ٤) الاشتراك يغطّي التقاطاً جديداً بينما التطبيق مفتوح، وكذلك إعلان استقرار
   *     توجيه الإقلاع — فلا تضيع وجهة بسبب ترتيب التزامن.
   * لا يُلمس منطق القفل نفسه: هذه طبقة استئناف فقط.
   */
  useEffect(() => {
    if (appCovered) {
      markAppLocked();
      return;
    }
    const pending = getPendingShortcutRoute();
    const currentPath = pathnameRef.current;
    if (pending && currentPath && currentPath !== '/' && pending.href.startsWith(`${currentPath}?`)) {
      // راوتر إكسبو سبقنا إلى الوجهة (رابط دافئ تحت الغطاء): لا تكرار في المكدّس
      clearPendingShortcutRoute();
    }
    markAppUnlocked();
    void resumePendingShortcutRoute();
    return subscribePendingShortcutRoute(() => {
      void resumePendingShortcutRoute();
    });
    // الاعتماد على `appCovered` وحده مقصود: تغيّر المسار ليس حدث فتح
  }, [appCovered]);

  /* ---------- حالة لوحة الرمز ---------- */

  const lockedLeftMs = Math.max(0, (attempts?.lockedUntil ?? 0) - nowTick);
  const lockSeconds = lockedLeftMs > 0 ? Math.ceil(lockedLeftMs / 1000) : 0;
  const padDisabled = pinBusy || lockSeconds > 0;

  const pinHintText =
    lockSeconds > 0
      ? lockSeconds < 60
        ? // أقل من دقيقة: نبقى بالثواني (المفتاح القائم)
          t('lock.pinLocked', { n: lockSeconds })
        : // دقيقة فأكثر (سلالم القفل التصاعدي: ٢ دقيقة ثم ١٠ دقائق): دقائق مُقرَّبة للأعلى
          t('lock.pinLockedMinutes', { n: Math.ceil(lockSeconds / 60) })
      : pinMsg?.kind === 'wrong'
        ? t('lock.pinWrong', { n: pinMsg.n })
        : pin.length > 0 && pin.length < PIN_MIN_LENGTH
          ? t('lock.pinNeedMore', { n: PIN_MIN_LENGTH - pin.length })
          : t('lock.pinHint');

  const backspaceLabelRaw = t('lock.pinBackspace');
  // احتياط: لو لم تُضف الترجمة بعد، نعرض رمز المسح نفسه بدل مفتاح خام
  const backspaceLabel = backspaceLabelRaw === 'lock.pinBackspace' ? BACKSPACE : backspaceLabelRaw;

  const pressDigit = (digit: string) => {
    if (padDisabled || digit === '') return;
    // تعديل وظيفي: نقرتان سريعتان لا تفقدان رقماً بسبب حالة قديمة
    setPin((prev) => (prev.length >= PIN_MAX_LENGTH ? prev : prev + digit));
    if (pinMsg?.kind === 'wrong') setPinMsg(null);
  };

  const pressBackspace = () => {
    if (padDisabled) return;
    setPin((prev) => prev.slice(0, -1));
  };

  const lockFromRail = () => {
    if (!enabled || locked || appCovered || isAuthenticatingRef.current) return;
    autoTriggeredRef.current = true;
    markSessionLocked();
    clearUserSession();
    void clearPersistedUnlock();
    setPin('');
    setPinMsg(null);
    setRecoveryOpen(false);
    setLocked(true);
  };

  const revealSessionKey = `${ownerId ?? 'local'}:${getProfileScope()}`;
  const revealActive = !appCovered && !unlockBurst;
  return (
    <View style={{ flex: 1 }}>
      <LockAction.Provider value={enabled ? lockFromRail : null}>
        <StaggerSessionProvider sessionKey={revealSessionKey} active={revealActive}>
          <NavCapsuleProvider sessionKey={revealActive ? `open:${revealSessionKey}` : 'covered'}>
            <ProtectedContent covered={appCovered}>{children}</ProtectedContent>
          </NavCapsuleProvider>
        </StaggerSessionProvider>
      </LockAction.Provider>

      {/* Signal a new native layout only when a safe screen (or its retry cover) is committed. */}
      {onBootSurfaceLayout && (!showBootCover || bootDelayed || gateProbe.status === 'unavailable') ? (
        <View collapsable={false} pointerEvents="none" onLayout={onBootSurfaceLayout}
          style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }} />
      ) : null}

      {/* 👥 بوابة المستخدمين: طبقة مطلقة معتمة فوق المحتوى المركّب — لا تفكيك */}
      {showGate ? (
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: theme.bg,
            zIndex: 60,
            elevation: 60,
          }}
        >
          <UserGate
            onPicked={(userId) => {
              if (gateBusy) return;
              return pickUser(userId);
            }}
          />
        </View>
      ) : null}

      {/* طبقة الإقلاع القصيرة: لا محتوى قبل معرفة هل البوابة مطلوبة */}
      {showBootCover ? (
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: theme.bg,
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 70,
            elevation: 70,
          }}
        >
          {bootDelayed && gateProbe.status !== 'unavailable' ? (
            <View style={{ padding: 24, gap: 12, maxWidth: 440 }}>
              <Text accessibilityRole="alert" style={[layout.textStyle, { color: theme.text, textAlign: 'center' }]}>
                {t('lock.bootDelayed')}
              </Text>
              <Btn label={t('errors.retry')} onPress={() => {
                if (Platform.OS === 'web') window.location.reload();
                else void import('expo').then(mod => mod.reloadAppAsync('startup-retry')).catch(() => undefined);
              }} />
            </View>
          ) : <BrandLogo size={64} />}
          {gateProbe.status === 'unavailable' ? (
            <View style={{ padding: 24, gap: 12, maxWidth: 440 }}>
              <Text accessibilityRole="alert" style={[layout.textStyle, { color: theme.text, textAlign: 'center' }]}>
                {t('lock.gateReadFailed')}
              </Text>
              <Btn label={t('lock.gateRetry')} onPress={() => {
                setGateProbe({ status: 'pending' });
                gateRetryRef.current?.();
              }} />
            </View>
          ) : null}
        </View>
      ) : null}

      {showLock ? (
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: theme.bg,
            zIndex: 40,
            elevation: 40,
          }}
        >
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20, gap: 12 }}>
          <View style={{ width: '100%', maxWidth: 440, alignItems: 'center', gap: 12 }}>
          <BrandLogo size={64} />
          <Text
            style={[
              layout.textStyle,
              { color: theme.text, fontSize: 20, fontWeight: '900', textAlign: 'center' },
            ]}
          >
            {/* 🔒 قفل الجهاز: عنوان القفل العام — رمز المستخدم لا معنى له قبل اختياره */}
            {deviceGate ? t('lock.title') : pinSet === true ? t('lock.pinTitle') : t('lock.title')}
          </Text>

          {deviceGate ? (
            /* 🔒 فتح الجهاز قبل كشف أي اسم: بصمة/وجه/رمز شاشة فقط، بلا لوحة رمز
               (رمز التطبيق يخصّ مستخدماً لم يُختر بعد). لا يوجد زر تخطٍّ إطلاقاً. */
            <>
              <Text
                style={[
                  layout.textStyle,
                  { color: theme.muted, fontSize: 13, textAlign: 'center' },
                ]}
              >
                {checking
                  ? t('lock.waiting', { label })
                  : failedOnce
                    ? t('lock.failed', { label })
                    : t('lock.deviceFirst')}
              </Text>
              <Btn
                label={t('lock.unlockBtn', { label })}
                icon={biometricIcon}
                onPress={() => void attemptDeviceUnlock()}
                disabled={checking}
              />
            </>
          ) : noMethod ? (
            <>
              <Text style={[layout.textStyle,{color:theme.text,textAlign:'center'}]}>{t('lock.repair')}</Text>
              <Btn label={t('lock.repairAction')} onPress={() => {
                trace('PIN_REPAIR_CONFIRMED');
                setRepairOpen(true);
              }} />
              <PINSetupModal visible={repairOpen} mode="set"
                onClose={() => setRepairOpen(false)}
                onDone={() => {
                  trace('PIN_REPAIR_SAVED');
                  setRepairOpen(false);
                  refreshPin();
                }} />
            </>
          ) : pinSet === null && !lockAvailability.biometricOffered ? (
            <Btn label={t('lock.readRetry')} onPress={() => refreshPin()} />
          ) : pinSet === true ? (
            <Animated.View style={[{ alignItems: 'center', gap: 12, alignSelf: 'stretch' }, shakeStyle]}>
              {/* نقاط الرمز: ستّ نقاط، الممتلئ منها = عدد الأرقام المُدخلة.
                  ترتيب النقاط ثابت LTR فيزيائياً مثل صفوف الأرقام أدناه. */}
              <View
                style={{
                  direction: 'ltr',
                  flexDirection: 'row',
                  gap: 15,
                  alignItems: 'center',
                }}
              >
                {Array.from({ length: PIN_MAX_LENGTH }).map((_, index) => (
                  <View
                    key={`dot-${index}`}
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: 999,
                      borderWidth: 1.5,
                      borderColor: index < pin.length ? theme.primary : theme.muted,
                      backgroundColor: index < pin.length ? theme.primary : 'transparent',
                    }}
                  />
                ))}
              </View>

              <Text
                style={[
                  layout.textStyle,
                  {
                    color: lockSeconds > 0 || pinMsg?.kind === 'wrong' ? theme.expense : theme.muted,
                    fontSize: 13,
                    textAlign: 'center',
                  },
                ]}
              >
                {pinHintText}
              </Text>

              {/* لوحة الأرقام: ١–٩ ثم ٠ ثم المسح.
                  ⚠️ الصفوف تبقى LTR **فيزيائياً** (`direction: 'ltr'`) مهما كانت لغة
                  التطبيق: لا يجوز أن يصير ترتيب الأرقام ٣-٢-١ لأن مستخدم العربية يقرأ
                  لوحة الأرقام من اليسار كما في كل لوحة مفاتيح. `rowStyle` تخصّ صفوف
                  النصوص والأزرار، لا لوحة الأرقام. */}
              <View style={{ gap: 10, alignItems: 'center' }}>
                {PAD_ROWS.map((row) => (
                  <View
                    key={`pad-${row.join('')}`}
                    style={{ direction: 'ltr', flexDirection: 'row', gap: 16 }}
                  >
                    {row.map((key) => {
                      const blank = key === '';
                      const isBackspace = key === BACKSPACE;
                      return (
                        <Pressable
                          key={isBackspace ? 'key-backspace' : `key-${key}`}
                          onPress={() => {
                            if (isBackspace) pressBackspace();
                            else pressDigit(key);
                          }}
                          disabled={blank || padDisabled}
                          accessibilityRole={blank ? undefined : 'button'}
                          accessibilityLabel={isBackspace ? backspaceLabel : key}
                          style={{
                            width: 76,
                            height: 60,
                            borderRadius: 19,
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor: blank ? 'transparent' : theme.card,
                            borderWidth: blank ? 0 : 1,
                            // مفاتيح اللوحة بإطار مرئي في الوضعين (الفاتح بخاصة)
                            borderColor: theme.cardBorder ?? theme.border,
                            opacity: blank ? 0 : padDisabled ? 0.45 : 1,
                          }}
                        >
                          {isBackspace ? <AppIcon name="delete" size={22} color={theme.text} /> : (
                            <Text style={{ color: theme.text, fontSize: 26, fontWeight: '500',
                              fontVariant: ['tabular-nums'], textAlign: 'center' }}>{key}</Text>
                          )}
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </View>

              <Btn
                label={t('lock.pinUnlock')}
                icon="lock-keyhole"
                onPress={() => void submitPin()}
                disabled={padDisabled || pin.length < PIN_MIN_LENGTH}
                small
                style={{ alignSelf: 'stretch' }}
              />

              {lockAvailability.biometricOffered ? (
                    <Btn label={t('lock.pinUseBiometric', { label })}
                  icon={biometricIcon}
                  variant="soft"
                  onPress={() => void attemptUnlock()}
                  disabled={checking || pinBusy}
                  small
                  style={{ alignSelf: 'stretch' }}
                />
              ) : null}
              {/* 🗝️ «نسيت رمز PIN؟» (WS-H2): يظهر دائماً مع لوحة الرمز، فالمستخدم
                  المقفل لا يعرف مسبقاً إن كان له مفتاح طوارئ أم لا. النص وحده يوضّح:
                  مفتاح موجود ⇒ استرداد مباشر، وإلا ⇒ إرشاد لإنشائه من الإعدادات
                  (بعد الدخول برمز PIN الذي يتذكّره). لا يُفتح شيء تلقائياً. */}
              <Btn
                label={t('lock.recoveryForgot')}
                icon="key-round"
                variant="ghost"
                onPress={openRecovery}
                disabled={pinBusy || checking}
                small
                style={{ alignSelf: 'stretch' }}
              />
              <Text
                style={[
                  layout.textStyle,
                  { color: theme.muted, fontSize: 10.5, textAlign: 'center' },
                ]}
              >
                {recoveryKeyAvailable ? t('lock.recoveryHint') : t('lock.recoveryNone')}
              </Text>
              {/* 👥 مع أكثر من مستخدم على الجهاز: مخرج فوري من شاشة الرمز إلى بوابة
                  اختيار المستخدمين. `logoutToUserGate` ترفع علم البوابة فيظهر
                  `UserGate` فوراً — بلا أي حذف لبيانات أي مستخدم وبلا خروج من البيانات. */}
              {profileCount > 1 ? (
                <Btn
                  label={t('profiles.switch')}
                  icon="users"
                  variant="ghost"
                  onPress={() => {
                    // فشل رفع العلم لا يحبس المستخدم: تبقى شاشة الرمز قائمة كما هي
                    void logoutToUserGate().catch(() => undefined);
                  }}
                  disabled={pinBusy || checking}
                  small
                  style={{ alignSelf: 'stretch' }}
                />
              ) : null}
            </Animated.View>
          ) : (
            <>
              <Text
                style={[
                  layout.textStyle,
                  { color: theme.muted, fontSize: 13, textAlign: 'center' },
                ]}
              >
                {checking
                  ? t('lock.waiting', { label })
                  : manualOnly
                    ? t('lock.hint', { label })
                    : failedOnce
                      ? t('lock.failed', { label })
                      : t('lock.hint', { label })}
              </Text>
              {/* زر الفتح اليدوي متاح دائماً — معطّل فقط أثناء نافذة قائمة (منع النوافذ المتداخلة) */}
              <Btn
                label={t('lock.unlockBtn', { label })}
                icon={biometricIcon}
                onPress={() => void attemptUnlock()}
                disabled={checking}
              />
            </>
          )}

          <Text
            style={[
              layout.textStyle,
              { color: theme.muted, fontSize: 10.5, textAlign: 'center' },
            ]}
          >
            {t('lock.note')}
          </Text>
          </View>
          </ScrollView>
        </View>
      ) : null}

      {/*
        🗝️ طبقة استرداد «نسيت رمز PIN؟» (WS-H2) — ملء الشاشة فوق المحتوى المقفول:
         - تُركّب فقط بعد ضغطة صريحة على الزر، وبمعرّف مساحة معروف.
         - `onApplyNewPin` هو الباب الوحيد للكتابة، وهو يمرّ بـ`applyRecoveredSpaceKeyAndPin`
           الذي يرفض أي `KeyRing` لا يطابق مفاتيح هذا الجهاز قبل أي حفظ.
         - النجاح يفتح الجلسة (`handleUnlocked`) ويُبقي الشاشة ظاهرة كي يرى المستخدم
           مفتاح الورق الجديد، ثم يخرج بـ`onComplete` إلى المحفظة مفتوحة بلا خطوة زائدة.
      */}
      {recoveryOpen && recoverySpaceId ? (
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: theme.bg,
            zIndex: 80,
            elevation: 80,
          }}
        >
          <ForgotPinRecoveryScreen
            spaceId={recoverySpaceId}
            onApplyNewPin={applyRecoveredPin}
            onCancel={closeRecovery}
            onComplete={closeRecovery}
          />
        </View>
      ) : null}

      {/*
        ✨ v4.6.0 / M2 — ومضة نجاح الفتح: تظهر فقط بعد `handleUnlocked` (تحقق فعلي).
        شارة القفل تتلاشى وتتسع بنابض `motion.spring`، مع ومضة `motion.emeraldGlow`
        واحدة ≤ `motion.duration.slow`. بعدها يُزال الغطاء فيبدأ التدرّج 35ms للمحتوى.
        Reduce Motion: لا تُعرض إطلاقاً (كشف فوري).
      */}
      {unlockBurst ? (
        <Animated.View
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={[
            StyleSheet.absoluteFill,
            {
              zIndex: 75, elevation: 75, backgroundColor: theme.bg,
              alignItems: 'center', justifyContent: 'center',
            },
            burstFadeStyle,
          ]}
        >
          <Animated.View
            style={[
              {
                position: 'absolute', width: 168, height: 168, borderRadius: 999,
                backgroundColor: motion.emeraldGlow,
              },
              burstGlowStyle,
            ]}
          />
          <Animated.View
            style={[
              {
                width: 88, height: 88, borderRadius: 999, alignItems: 'center', justifyContent: 'center',
                backgroundColor: theme.card, borderWidth: 1.5, borderColor: motion.emeraldGlow,
              },
              burstScaleStyle,
            ]}
          >
            <AppIcon name="lock-keyhole" color={motion.emeraldGlow} size={36} />
          </Animated.View>
        </Animated.View>
      ) : null}

      {/*
        ↩️ شريط التراجع العالمي داخل البوابة (نُقل من جذر `_layout.tsx`):
         - يختفي فور القفل: أي غطاء ملء الشاشة (`appCovered`) يخفيه بـ`display: none`،
           فلا يظهر اسم عنصر محذوف فوق شاشة القفل.
         - ويبقى **مركّباً مرة واحدة** طوال عمر البوابة (لا يُفكَّك عند القفل/الفتح)،
           فلا تُصفَّر نافذة الخمس ثوانٍ ولا تُعاد حركة شريط التقدّم.
         - الحاوية مطلقة الشاشة بلا خلفية: هي فقط مرجع التموضع المطلق لشريط التراجع
           (left/right/bottom) وتبقى شفافة للمس حوله (`box-none`).
         - `zIndex/elevation` ٢٠ أدنى من طبقات البوابة (40/60/70) وشاشة البداية (100).
      */}
      <View
        pointerEvents="box-none"
        style={[
          StyleSheet.absoluteFill,
          { zIndex: 20, elevation: 20, display: appCovered ? 'none' : 'flex' },
        ]}
      >
        <UndoSnackbar />
      </View>
    </View>
  );
}
