import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Text, View } from 'react-native';
import { Btn, useTheme } from './ui';
import { Logo } from './Logo';
import { AUTO_LOCK_MS, authenticate, checkBiometric } from '../lib/security';
import { decideAppStateEvent } from '../lib/lock-guard';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';

/**
 * بوابة القفل: تغمّد التطبيق كاملاً عند التفعيل، وعند العودة بعد غياب ربع ساعة.
 * تُستخدم فقط عندما يكون القفل مفعّلاً بالإعدادات. فشل القفل لا يلمس البيانات أبداً.
 *
 * ⚠️ عطل ميداني (أندرويد / MIUI / HyperOS) أُصلح هنا:
 * نافذة البصمة النظامية تُطلق أحداث `AppState` انتقالية (`active → inactive → active`)
 * عند فتحها وإغلاقها. المستمع كان يحسبها "غياباً" طويلاً فيعيد `locked = true` بعد
 * نجاح المصادقة ويستدعي البصمة من جديد → حلقة لا نهائية بلا فتح.
 *
 * الحل المُطبّق (ثلاثة حراس، كلهم refs لا state حتى لا يسببوا إعادة تصيير):
 *  ١) `isAuthenticatingRef`: يمنع أي استدعاء متداخل للمصادقة أثناء سير عملية التحقق.
 *  ٢) `lastAuthSuccessAtRef`: وقت آخر نجاح — يفتح فترة سماح `AUTH_GRACE_MS` (~ثانيتان)
 *     تُهمل خلالها أي أحداث `AppState` انتقالية ولا تُسجّل خمولاً ولا تعيد القفل.
 *  ٣) `autoTriggeredRef`: المصادقة التلقائية تُطلق مرة واحدة لكل قفل حقيقي فقط،
 *     ولا تُصفَّر إلا بقفل حقيقي بعد خمول فعلي (أو تفعيل القفل/إقلاع بارد)،
 *     فلا تتكرر النافذة مع كل إعادة تصيير أو تغيّر حالة.
 * زر الفتح اليدوي يبقى متاحاً دائماً (معطّلاً فقط أثناء نافذة قائمة) احتياطاً لإلغاء المستخدم.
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

  /** ١) حارس التزامن: مصادقة واحدة فقط في أي لحظة */
  const isAuthenticatingRef = useRef(false);
  /** ٢) وقت آخر نجاح مصادقة — أساس فترة السماح */
  const lastAuthSuccessAtRef = useRef(0);
  /** ٣) هل صُرفت المحاولة التلقائية لهذا القفل؟ */
  const autoTriggeredRef = useRef(false);
  /** وقت الخروج من التطبيق (يُسجَّل فقط خارج نافذة المصادقة) */
  const lastAway = useRef<number | null>(null);
  const wasEnabled = useRef(false);
  const mountedRef = useRef(true);
  /** اسم طريقة التحقق واسم الترجمة عبر refs: حتى يبقى `attemptUnlock` ثابتاً بلا إعادة إنشاء */
  const labelRef = useRef(t('lock.fingerprint'));
  const tRef = useRef(t);

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  useEffect(() => {
    mountedRef.current = true;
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

  // تفعيل القفل (أو إقلاع بارد والقفل مفعّل) = قفل حقيقي جديد ⇒ محاولة تلقائية واحدة
  useEffect(() => {
    if (enabled && !wasEnabled.current) {
      autoTriggeredRef.current = false;
      lastAway.current = null;
      setLocked(true);
    }
    if (!enabled) {
      autoTriggeredRef.current = false;
      setLocked(false);
    }
    wasEnabled.current = enabled;
  }, [enabled]);

  /**
   * محاولة الفتح — دالة ثابتة (useCallback بلا اعتماديات) تقرأ كل شيء من refs،
   * فلا تُعاد إنشاؤها عند إعادة التصيير ولا تُعيد إطلاق المصادقة تلقائياً.
   */
  const attemptUnlock = useCallback(async () => {
    if (isAuthenticatingRef.current) return; // ١) لا استدعاء متداخل أبداً
    isAuthenticatingRef.current = true;
    if (mountedRef.current) setChecking(true);
    try {
      const ok = await authenticate(tRef.current('lock.unlockWith', { label: labelRef.current }));
      if (!mountedRef.current) return;
      if (ok) {
        // ٢) نجاح: نفتح القفل ونسجّل وقت النجاح ليفتح فترة السماح التي تُهمل
        //    أحداث AppState الناتجة عن إغلاق نافذة البصمة النظامية.
        lastAuthSuccessAtRef.current = Date.now();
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
        lastAuthSuccessAt: lastAuthSuccessAtRef.current,
        lastAwayAt: lastAway.current,
      });
      // داخل نافذة المصادقة أو فترة السماح: لا إعادة قفل ولا تسجيل خمول إطلاقاً
      if (decision.ignored) return;
      lastAway.current = decision.lastAwayAt;
      // قفل حقيقي بعد خمول فعلي: نسمح بمحاولة تلقائية واحدة لهذا القفل
      if (decision.clearAutoTriggered) autoTriggeredRef.current = false;
      if (decision.relock) setLocked(true);
    });
    return () => sub.remove();
  }, [enabled]);

  // المصادقة التلقائية مرة واحدة فقط عند انتقال القفل إلى true — بلا حلقة
  useEffect(() => {
    if (!locked) return;
    if (autoTriggeredRef.current) return; // ٣) محاولة واحدة لكل قفل حقيقي
    autoTriggeredRef.current = true;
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
