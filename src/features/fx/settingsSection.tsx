import { useSection } from '../useSection';
/**
 * قسم إعدادات أسعار الصرف — WS-E (مرتبط بالعلم fxMultiSourceV1)
 *
 * نمط المكوّن كما في `features/backup/settingsSection.tsx`: عرض رقيق بلا
 * منطق قرار — المنطق الثقيل في `fx/orchestrator` و`fx/guard` المختبَرَين مباشرة:
 *  - العلم مطفأ (الافتراضي) ⇒ النص الهيكلي القديم حرفياً.
 *  - العلم مفعّل ⇒ عرض آخر سعر معتمد (rateScaled → عشرية عبر دالة نقية)
 *    مع المصدر (`sourceId`) والعمر (`fetchedAt`)، حالة قاطع الدائرة لكل مزوّد،
 *    ومعاينة حالة `CurrencyReformDetected` مع تأكيد/رفض صريح
 *    (`confirmReform`/`rejectReform`) — دون أي تطبيق تلقائي.
 *
 * لا يُسجَّل القسم في أي registry (خارج نطاق WS-E).
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Pressable, ActivityIndicator } from 'react-native';
import { Text } from '../../components/AppText';

import { flags } from '../../core/flags';
import {
  getFxOrchestrator,
  rateScaledToDecimal,
  type FxMarket,
  type KeyOutcome,
  type ProviderStatusView,
} from '../../fx/orchestrator/rateOrchestrator';
import type { ReformDetection } from '../../fx/guard/currencyReformGuard';
import { fx as labels } from '../../i18n/ns/fx';

interface FxSettingsSectionProps {
  spaceId: string;
}

/** العملات المعروضة مبدئيًا — التوسعة عبر سجل fx_rate_sources لاحقًا */
const DISPLAY_CURRENCIES: readonly string[] = ['USD', 'EUR', 'TRY', 'CNY'];
const DISPLAY_MARKETS: readonly FxMarket[] = ['parallel', 'official'];

type FxSectionState = {
  results: KeyOutcome[];
  detections: ReformDetection[];
  providers: ProviderStatusView[];
  busy: boolean;
  error: string | null;
  confirmedEpochNote: string | null;
};

/** تنسيق عمر السعر من fetchedAt — بلا أي حساب نقدي (طابع زمني فقط) */
export const FxSettingsSection: React.FC<FxSettingsSectionProps> = ({
  spaceId,
}) => {
  const { messages: fx, theme, tokens } = useSection('fx',labels);
function formatAge(fetchedAt: number, nowMs: number): string {
  const diffMs = Math.max(0, nowMs - fetchedAt);
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return fx.justNow;
  if (minutes < 60) return fx.minutesAgo.replace('{{count}}', String(minutes));
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return fx.hoursAgo.replace('{{count}}', String(hours));
  const days = Math.floor(hours / 24);
  return fx.daysAgo.replace('{{count}}', String(days));
}

function marketLabel(market: FxMarket): string {
  return market === 'parallel' ? fx.parallelMarket : fx.officialMarket;
}

function circuitLabel(view: ProviderStatusView): string {
  switch (view.circuit.state) {
    case 'open':
      return fx.circuitOpen;
    case 'half-open':
      return fx.circuitHalfOpen;
    default:
      return fx.circuitClosed;
  }
}

function keyOutcomeNote(outcome: KeyOutcome): string | null {
  switch (outcome.status) {
    case 'fresh':
      return null;
    case 'last-good':
      return fx.sourcesUnavailableNote;
    case 'no-data':
      return fx.noApprovedYet;
    case 'reform-pending':
      return fx.reformPendingNote;
    case 'reform-detected':
      return null; // تُعرض عبر بانر الحارس أدناه
    default:
      return null;
  }
}


  const orchestrator = useMemo(() => getFxOrchestrator(spaceId), [spaceId]);
  const [nowMs, setNowMs] = useState(Date.now);
  const [state, setState] = useState<FxSectionState>({
    results: [],
    detections: [],
    providers: [],
    busy: false,
    error: null,
    confirmedEpochNote: null,
  });

  /** جلب حديث + تحديث عروض الحالة (أسعار/كاشفات/حارس) */
  const refresh = useCallback(async (): Promise<void> => {
    setState((prev) => ({ ...prev, busy: true, error: null }));
    try {
      const outcome = await orchestrator.refresh(
        [...DISPLAY_CURRENCIES],
        [...DISPLAY_MARKETS]
      );
      setNowMs(Date.now());
      setState((prev) => ({
        ...prev,
        results: outcome.results,
        detections: orchestrator.getReformDetections(),
        providers: orchestrator.getCircuitStates(),
        busy: false,
        error: null,
      }));
    } catch {
      setState((prev) => ({ ...prev, busy: false, error: 'unavailable' }));
    }
  }, [orchestrator]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      void refresh();
    });
    return () => { active = false; };
  }, [refresh]);

  /** تأكيد صريح من المستخدم — يبدأ حقبة تسعير جديدة ثم يعيد الجلب */
  const onConfirmReform = useCallback(
    async (detection: ReformDetection): Promise<void> => {
      const result = orchestrator.confirmReform(detection.currency, detection.market);
      if (result.ok) {
        setState((prev) => ({
          ...prev,
          confirmedEpochNote: fx.reformConfirmedNote.replace(
            '{{epoch}}',
            String(result.transition.epochId)
          ),
        }));
        await refresh();
      }
    },
    [orchestrator, refresh, fx.reformConfirmedNote]
  );

  /** رفض صريح — cooldown لنفس المرشّح وعودة التسعير الطبيعي */
  const onRejectReform = useCallback(
    async (detection: ReformDetection): Promise<void> => {
      const result = orchestrator.rejectReform(detection.currency, detection.market);
      if (result.ok) {
        setState((prev) => ({ ...prev, confirmedEpochNote: fx.reformRejectedNote }));
        await refresh();
      }
    },
    [orchestrator, refresh, fx.reformRejectedNote]
  );

  // العلم مطفأ (الافتراضي): نفس النص الهيكلي القديم حرفياً
  if (!flags.fxMultiSourceV1) {
    return (
      <View style={{ padding: 16 }}>
        <Text style={{ color: theme.muted }}>{fx.disabledNote}</Text>
      </View>
    );
  }



  return (
    <View style={{ padding: 16, gap: 8 }}>
      <Text style={{ color: theme.text, fontSize: 16, fontWeight: '700' }}>{fx.title}</Text>

      {/* زر الجلب */}
      <Pressable
        onPress={() => void refresh()}
        disabled={state.busy}
        accessibilityRole="button"
        style={{
          backgroundColor: theme.primary,
          borderRadius: 10,
          minHeight: 48, justifyContent: 'center', paddingVertical: 12,
          paddingHorizontal: 16,
          alignItems: 'center',
          opacity: state.busy ? 0.6 : 1,
        }}
      >
        {state.busy ? (
          <ActivityIndicator color={theme.onPrimary} />
        ) : (
          <Text style={{ color: theme.onPrimary, fontWeight: '700' }}>{fx.refreshButton}</Text>
        )}
      </Pressable>
      {state.busy ? <Text style={{ color: theme.muted, fontSize: 12 }}>{fx.fetching}</Text> : null}
      {state.error ? (
        <Text style={{ color: theme.expense, fontSize: 12 }}>{fx.sourcesUnavailableNote}</Text>
      ) : null}
      {state.confirmedEpochNote ? (
        <Text style={{ color: theme.primary, fontSize: 12 }}>{state.confirmedEpochNote}</Text>
      ) : null}

      {/* بانر حارس إعادة التقييم — تأكيد/رفض صريح، بلا تطبيق تلقائي */}
      {state.detections.map((detection) => (
        <View
          key={`${detection.currency}|${detection.market}`}
          style={{
            backgroundColor: tokens.warningSoft,
            borderRadius: 10,
            padding: 12,
            gap: 6,
          }}
        >
          <Text style={{ color: tokens.warning, fontWeight: '700' }}>
            {fx.reformDetectedTitle}
          </Text>
          <Text style={{ color: tokens.warning, fontSize: 12 }}>
            {fx.reformDetectedBody
              .replace('{{multiple}}', String(detection.multiple))
              .replace('{{sources}}', String(detection.agreeingSources.length))}
          </Text>
          <Text style={{ color: theme.muted, fontSize: 12 }}>
            {fx.reformEpochLabel.replace('{{epoch}}', String(detection.epochId))}
          </Text>
          <Pressable
            onPress={() => void onConfirmReform(detection)}
            accessibilityRole="button"
            style={{
              backgroundColor: tokens.warning,
              borderRadius: 8,
              paddingVertical: 10,
              alignItems: 'center',
            }}
          >
            <Text style={{ color: theme.onPrimary, fontWeight: '700' }}>
              {fx.confirmReformButton}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => void onRejectReform(detection)}
            accessibilityRole="button"
            style={{
              borderWidth: 1,
              borderColor: tokens.warning,
              borderRadius: 8,
              paddingVertical: 10,
              alignItems: 'center',
            }}
          >
            <Text style={{ color: tokens.warning, fontWeight: '700' }}>
              {fx.rejectReformButton}
            </Text>
          </Pressable>
        </View>
      ))}

      {/* نتائج لكل (عملة، سوق): آخر سعر معتمد + المصدر + العمر */}
      {state.results.map((outcome) => {
        const rate = outcome.rate;
        const note = keyOutcomeNote(outcome);
        return (
          <View key={`${outcome.currency}|${outcome.market}`} style={{ gap: 2 }}>
            <Text style={{ color: theme.text, fontWeight: '700' }}>
              {outcome.currency} — {marketLabel(outcome.market)}
            </Text>
            {rate !== undefined ? (
              <>
                <Text style={{color:theme.text}}>
                  {fx.buy}: {rateScaledToDecimal(BigInt(rate.buyScaled))} · {fx.sell}:{' '}
                  {rateScaledToDecimal(BigInt(rate.sellScaled))}
                </Text>
                <Text style={{ color: theme.muted, fontSize: 12 }}>
                  {fx.sourceLabel.replace('{{source}}', rate.sourceId)} ·{' '}
                  {fx.ageLabel.replace('{{age}}', formatAge(rate.fetchedAt, nowMs))} ·{' '}
                  {fx.reformEpochLabel.replace('{{epoch}}', String(rate.epochId))}
                </Text>
                {outcome.status === 'last-good' ? (
                  <Text style={{ color: tokens.warning, fontSize: 12 }}>
                    {fx.lastApprovedBadge} — {note}
                  </Text>
                ) : null}
                {note !== null && outcome.status !== 'last-good' ? (
                  <Text style={{ color: tokens.warning, fontSize: 12 }}>{note}</Text>
                ) : null}
              </>
            ) : (
              <Text style={{ color: theme.muted, fontSize: 12 }}>{note ?? fx.noApprovedYet}</Text>
            )}
          </View>
        );
      })}

      {/* حالة قاطع الدائرة لكل مزوّد */}
      <Text style={{ color: theme.muted, fontSize: 12 }}>{fx.circuitTitle}</Text>
      {state.providers.length === 0 ? (
        <Text style={{ color: theme.muted, fontSize: 12 }}>{state.results.find(r=>r.rate)?.rate?.sourceId ?? fx.noSourcesRegistered}</Text>
      ) : (
        state.providers.map((view) => (
          <Text key={view.id} style={{ color: theme.muted, fontSize: 12 }}>
            {view.id}: {circuitLabel(view)}
          </Text>
        ))
      )}
    </View>
  );
};

export default FxSettingsSection;
