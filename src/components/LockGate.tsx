import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, Text, View } from 'react-native';
import { Btn, useTheme } from './ui';
import { Logo } from './Logo';
import { AUTO_LOCK_MS, authenticate, checkBiometric } from '../lib/security';
import {
  armAutoAttempt,
  canAutoPromptNow,
  clearPersistedUnlock,
  decideAppStateEvent,
  hasAutoAttempted,
  isSessionUnlocked,
  markSessionLocked,
  markSessionUnlocked,
  noteAutoTrigger,
  persistUnlock,
  registerBoot,
  shouldTripRenderStorm,
} from '../lib/lock-guard';
import { formatTraceTime, getTrace, subscribeTrace, trace, type LockTraceEvent } from '../lib/lock-trace';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';

/**
 * بوابة القفل: تغمّد التطبيق كاملاً عند التفعيل، وعند العودة بعد غياب ربع ساعة.
 * تُستخدم فقط عندما يكون القفل مفعّلاً بالإعدادات. فشل القفل لا يلمس البيانات أبداً.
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
 * ويُعرض في الأسفل صندوق تشخيص صغير قابل للطي بآخر ٦ أحداث لرؤية ما يحدث على الجهاز.
 */
export function LockGate({ children }: { children: React.ReactNode }) {
  const { db } = useStore();
  const { t } = useI18n();
  const theme = useTheme();
  const enabled = db.settings.lockEnabled === true;

  // القفل يبدأ من الجلسة لا من دورة حياة المكوّن (إعادة التركيب لا تُقفل بعد الفتح)
  const [locked, setLocked] = useState<boolean>(() => enabled && !isSessionUnlocked());
  const [label, setLabel] = useState(t('lock.fingerprint'));
  const [checking, setChecking] = useState(false);
  const [failedOnce, setFailedOnce] = useState(false);
  /** هل انتهت قراءة حالة الإقلاع (فتح مستمر / حلقة إقلاع)؟ */
  const [bootChecked, setBootChecked] = useState(false);
  /** حلقة إقلاع: بلا بصمة تلقائية إطلاقاً — الزر اليدوي فقط */
  const [manualOnly, setManualOnly] = useState(false);
  /** عدد الإقلاعات المسجّلة في النافذة (للتشخيص) */
  const [bootCount, setBootCount] = useState(0);
  /** عاصفة إعادة تصيير مرصودة (حلقة تصيير في JS) */
  const [stormTripped, setStormTripped] = useState(false);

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
  /** اسم طريقة التحقق والترجمة عبر refs: حتى يبقى `attemptUnlock` ثابتاً بلا إعادة إنشاء */
  const labelRef = useRef(t('lock.fingerprint'));
  const tRef = useRef(t);

  /** مراقب عاصفة التصيير: أي حلقة تصيير توقف المحاولات التلقائية نهائياً */
  const renderTimesRef = useRef<number[]>([]);
  const stormRef = useRef(false);

  // يعمل في كل تصيير (لا في تأثير): إذا تجاوزت التصييرات الحدّ داخل ثانيتين فهناك
  // حلقة JS — نُوقف التلقائي ونعرض الزر اليدوي فقط. لا setState أثناء التصيير.
  {
    const now = Date.now();
    const times = renderTimesRef.current;
    times.push(now);
    if (times.length > 80) times.splice(0, times.length - 80);
    if (!stormRef.current && shouldTripRenderStorm(times, now)) {
      stormRef.current = true;
      setTimeout(() => {
        if (!mountedRef.current) return;
        setStormTripped(true);
        setManualOnly(true);
        trace('RENDER_STORM');
      }, 0);
    }
  }

  // سجل التشخيص
  const [traceItems, setTraceItems] = useState<LockTraceEvent[]>(() => getTrace());
  const [traceOpen, setTraceOpen] = useState(false);

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  useEffect(() => {
    setTraceItems(getTrace());
    return subscribeTrace(() => setTraceItems(getTrace()));
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    // تشخيص فقط: إعادة تركيب بعد فتح القفل تعني أن النظام أعاد بناء الشجرة
    if (isSessionUnlocked()) trace('REMOUNT');

    // ٥) قراءة حالة الإقلاع: فتح مستمر بعد إعادة تشغيل JS، أو حلقة إقلاع
    let alive = true;
    registerBoot()
      .then((result) => {
        if (!alive || !mountedRef.current) return;
        setBootCount(result.boots.length);
        if (result.unlockedRecently) {
          // بصمة ناجحة قبل لحظات: النظام أعاد إنشاء النشاط فقط — افتح بلا بصمة
          markSessionUnlocked();
          trace('UNLOCK_RESTORED');
          setLocked(false);
          setManualOnly(false);
        } else if (result.bootLoop) {
          // ثلاث إقلاعات خلال ٢٠ ثانية: أوقف التلقائي تماماً واترك الزر اليدوي
          trace('BOOT_LOOP');
          setManualOnly(true);
          setLocked(true);
        }
        setBootChecked(true);
      })
      .catch(() => {
        if (alive && mountedRef.current) setBootChecked(true);
      });

    return () => {
      alive = false;
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    checkBiometric()
      .then((status) => {
        if (!mountedRef.current) return;
        labelRef.current = status.label;
        setLabel(status.label);
      })
      .catch(() => {
        // الاحتفاظ بالاسم الافتراضي — الفشل لا يعطّل البوابة
      });
  }, []);

  // تفعيل القفل (أو إقلاع بارد) = قفل حقيقي جديد — إلا إن كانت الجلسة مفتوحة بالفعل
  useEffect(() => {
    if (!bootChecked) return;
    if (enabled && !wasEnabledRef.current && !isSessionUnlocked()) {
      backgroundedAtRef.current = null;
      armAutoAttempt(); // تفعيل القفل (أو إقلاع بارد) = محاولة تلقائية واحدة مسموحة
      setLocked(true);
    }
    if (!enabled) {
      markSessionLocked();
      trace('LOCK_DISABLED');
      void clearPersistedUnlock();
      setLocked(false);
    }
    wasEnabledRef.current = enabled;
  }, [enabled, bootChecked]);

  /**
   * محاولة الفتح — دالة ثابتة (useCallback بلا اعتماديات) تقرأ كل شيء من refs،
   * فلا تُعاد إنشاؤها عند إعادة التصيير ولا تُعيد إطلاق المصادقة تلقائياً.
   */
  const attemptUnlock = useCallback(async () => {
    if (isAuthenticatingRef.current) return; // لا استدعاء متداخل أبداً
    isAuthenticatingRef.current = true;
    trace('AUTH_START');
    if (mountedRef.current) setChecking(true);
    try {
      const ok = await authenticate(tRef.current('lock.unlockWith', { label: labelRef.current }));
      if (!mountedRef.current) return;
      if (ok) {
        // ٣) تصفير الخمول فور النجاح: لا مدة قديمة تُحسب عند إغلاق نافذة البصمة
        backgroundedAtRef.current = null;
        // ٥) حفظ الفتح في التخزين: ينجو من إعادة تشغيل JS بعد إعادة إنشاء النشاط
        markSessionUnlocked();
        trace('AUTH_OK');
        void persistUnlock();
        setManualOnly(false);
        setFailedOnce(false);
        setLocked(false);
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
  }, []);

  // القفل التلقائي بعد الغياب — القرار كله من وحدة الحارس النقية (مُختبَرة)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      const decision = decideAppStateEvent({
        state,
        now: Date.now(),
        enabled,
        autoLockMs: AUTO_LOCK_MS,
        authenticating: isAuthenticatingRef.current,
        authEndedAt: authEndedAtRef.current,
        backgroundedAt: backgroundedAtRef.current,
      });
      // أثناء المصادقة أو في فترة السماح: لا إعادة قفل ولا تسجيل خمول إطلاقاً
      if (decision.ignored) return;
      backgroundedAtRef.current = decision.backgroundedAt;
      if (decision.relock) {
        // قفل حقيقي بعد خمول فعلي: يُصفَّر قاطع التيار ويُعاد تسليح محاولة واحدة
        autoTriggeredRef.current = false;
        armAutoAttempt();
        markSessionLocked();
        trace('RELOCK');
        void clearPersistedUnlock();
        setLocked(true);
      }
    });
    return () => sub.remove();
  }, [enabled]);

  // المصادقة التلقائية: مرة واحدة فقط في هذه العملية (حتى لو أُعيد تركيب المكوّن)
  useEffect(() => {
    if (!bootChecked) return;
    if (!locked) return;
    if (manualOnly || stormTripped) {
      // حالة طوارئ: الزر اليدوي فقط، بلا أي نافذة بصمة تلقائية
      return;
    }
    const now = Date.now();
    if (!canAutoPromptNow(autoTriggeredRef.current, now)) return; // قاطع التيار + حارس العملية
    autoTriggeredRef.current = true;
    noteAutoTrigger(now);
    void attemptUnlock();
  }, [locked, bootChecked, manualOnly, stormTripped, attemptUnlock]);

  // البوابة لا تُفكّك شجرة التطبيق أبداً: تُركّب المحتوى مرة واحدة وتبقى شاشة القفل
  // طبقةً مطلقة فوقه. السبب: تفكيك المحتوى وإعادة تركيبه عند كل قفل/فتح كان يُعيد
  // تشغيل شاشة البداية والحركات وآثار الإقلاع فتتحول أي حلقة حالة إلى عاصفة تصيير.
  const showLock = enabled && locked;

  return (
    <View style={{ flex: 1 }}>
      {children}
      {showLock ? (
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
            gap: 16,
            padding: 28,
            zIndex: 40,
            elevation: 40,
          }}
        >
          <Logo size={64} />
          <Text style={{ color: theme.text, fontSize: 20, fontWeight: '900', textAlign: 'center' }}>
            {t('lock.title')}
          </Text>
          <Text style={{ color: theme.muted, fontSize: 13, textAlign: 'center' }}>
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
            icon="🔐"
            onPress={() => void attemptUnlock()}
            disabled={checking}
          />
          <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: 'center' }}>
            {t('lock.note')}
          </Text>

          {/* صندوق تشخيص صغير قابل للطي: آخر ٦ أحداث بالوقت — يُقرأ بالعين على الجهاز */}
          <Pressable onPress={() => setTraceOpen((value) => !value)} hitSlop={8}>
            <Text style={{ color: theme.muted, fontSize: 10.5, textAlign: 'center' }}>
              {traceOpen ? '▾' : '▸'} 🩺 {t('diagnostics.title')}
            </Text>
          </Pressable>
          {traceOpen ? (
            <View
              style={{
                alignSelf: 'stretch',
                borderRadius: 10,
                borderWidth: 1,
                borderColor: theme.border,
                paddingHorizontal: 10,
                paddingVertical: 8,
                gap: 3,
              }}
            >
              <Text style={{ color: theme.muted, fontSize: 9.5, textAlign: 'center' }}>
                {`BOOTS: ${bootCount} · AUTO: ${
                  manualOnly || stormTripped ? 'OFF (manual)' : hasAutoAttempted() ? 'SPENT' : 'ON'
                }`}
              </Text>
              {traceItems.length === 0 ? (
                <Text style={{ color: theme.muted, fontSize: 9.5, textAlign: 'center' }}>—</Text>
              ) : (
                traceItems
                  .slice()
                  .reverse()
                  .map((event, index) => (
                    <Text
                      key={`${event.at}-${index}`}
                      style={{ color: theme.muted, fontSize: 9.5, textAlign: 'left' }}
                    >
                      {`${formatTraceTime(event.at)} · ${event.label}`}
                    </Text>
                  ))
              )}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
