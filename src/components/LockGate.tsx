import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Text, View } from 'react-native';
import { Btn, useTheme } from './ui';
import { Logo } from './Logo';
import { AUTO_LOCK_MS, authenticate, checkBiometric } from '../lib/security';
import {
  canAutoPromptNow,
  decideAppStateEvent,
  isSessionUnlocked,
  markSessionLocked,
  markSessionUnlocked,
  noteAutoTrigger,
} from '../lib/lock-guard';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';

/**
 * بوابة القفل: تغمّد التطبيق كاملاً عند التفعيل، وعند العودة بعد غياب ربع ساعة.
 * تُستخدم فقط عندما يكون القفل مفعّلاً بالإعدادات. فشل القفل لا يلمس البيانات أبداً.
 *
 * ⚠️ عطل ميداني متكرر (أندرويد / MIUI / HyperOS) أُصلح هنا نهائياً:
 * نافذة البصمة النظامية تُطلق `AppState` انتقالية (`active → inactive → active`)، وبعض
 * أجهزة MIUI تُوصلها **متأخرة** بعد نجاح التحقق. المستمع كان يحسبها خمولاً فيعيد
 * `locked = true` ويطلب البصمة من جديد → حلقة لا نهائية.
 *
 * الإصلاح بأربع طبقات مستقلة (كل واحدة وحدها تكفي لكسر الحلقة):
 *  ١) `isAuthenticatingRef`: تُهمل كل أحداث `AppState` ما دامت المصادقة جارية.
 *  ٢) `authEndedAtRef`: فترة سماح `AUTH_GRACE_MS` (٤ ثوانٍ) تبدأ من **انتهاء**
 *     `authenticateAsync` (في `finally`) لا من بدايته — فالتأخير المتأخر لـMIUI يقع داخلها.
 *  ٣) تصفير `backgroundedAtRef` إلى `null` فور النجاح: لا مدة خمول قديمة تُحسب لاحقاً.
 *  ٤) قاطع التيار في `lock-guard`: مصادقة تلقائية واحدة كل ١٠ ثوانٍ على الأكثر، وجلسة
 *     على مستوى الوحدة تنجو من إعادة تركيب المكوّن. أي قفل غير متوقع داخل النافذة يعرض
 *     زر «فتح القفل» اليدوي بهدوء فقط. النتيجة: الحلقة مستحيلة بنيوياً.
 */
export function LockGate({ children }: { children: React.ReactNode }) {
  const { db } = useStore();
  const { t } = useI18n();
  const theme = useTheme();
  const enabled = db.settings.lockEnabled === true;

  // القفل يبدأ من الجلسة لا من دورة حياة المكوّن: إعادة التركيب بعد نجاح الفتح
  // لا تُعيد القفل (وإلا صار MIUI قادراً على إنتاج حلقة عبر إعادة التركيب).
  const [locked, setLocked] = useState<boolean>(() => enabled && !isSessionUnlocked());
  const [label, setLabel] = useState(t('lock.fingerprint'));
  const [checking, setChecking] = useState(false);
  const [failedOnce, setFailedOnce] = useState(false);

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

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  useEffect(() => {
    mountedRef.current = true;
    // تشخيص فقط: لو أعاد النظام تركيب البوابة بعد فتح القفل، نسجّل ذلك في وحدة التحكم
    if (isSessionUnlocked()) {
      console.warn('LockGate: أُعيد تركيبه بعد فتح القفل — حارس الجلسة منع إعادة القفل');
    }
    return () => {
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
    if (enabled && !wasEnabledRef.current && !isSessionUnlocked()) {
      backgroundedAtRef.current = null;
      setLocked(true);
    }
    if (!enabled) {
      markSessionLocked();
      setLocked(false);
    }
    wasEnabledRef.current = enabled;
  }, [enabled]);

  /**
   * محاولة الفتح — دالة ثابتة (useCallback بلا اعتماديات) تقرأ كل شيء من refs،
   * فلا تُعاد إنشاؤها عند إعادة التصيير ولا تُعيد إطلاق المصادقة تلقائياً.
   */
  const attemptUnlock = useCallback(async () => {
    if (isAuthenticatingRef.current) return; // لا استدعاء متداخل أبداً
    isAuthenticatingRef.current = true;
    if (mountedRef.current) setChecking(true);
    try {
      const ok = await authenticate(tRef.current('lock.unlockWith', { label: labelRef.current }));
      if (!mountedRef.current) return;
      if (ok) {
        // ٣) تصفير الخمول فور النجاح: لا مدة قديمة تُحسب عند إغلاق نافذة البصمة
        backgroundedAtRef.current = null;
        // ٤) تسجيل الفتح على مستوى الجلسة: إعادة التركيب لا تُعيد القفل
        markSessionUnlocked();
        setFailedOnce(false);
        setLocked(false);
      } else {
        // إلغاء أو فشل: يبقى القفل وزر الفتح اليدوي متاحاً للمحاولة مجدداً
        setFailedOnce(true);
      }
    } catch {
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
        // قفل حقيقي بعد خمول فعلي: يُصفَّر قاطع التيار ويُقفل التطبيق
        autoTriggeredRef.current = false;
        markSessionLocked();
        setLocked(true);
      }
    });
    return () => sub.remove();
  }, [enabled]);

  // المصادقة التلقائية: مرة واحدة لكل قفل، وبفاصل ١٠ ثوانٍ على الأقل — لا حلقة ممكنة
  useEffect(() => {
    if (!locked) return;
    const now = Date.now();
    if (!canAutoPromptNow(autoTriggeredRef.current, now)) return; // قاطع التيار
    autoTriggeredRef.current = true;
    noteAutoTrigger(now);
    void attemptUnlock();
  }, [locked, attemptUnlock]);

  if (!enabled || !locked) return <>{children}</>;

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
    </View>
  );
}
