import { useSection } from '../useSection';
/**
 * قسم إعدادات الرؤى والتحليلات — WS-F (مرتبط بالعلم `insightsL1`)
 *
 * - العلم مطفأ (الافتراضي) ⇒ نص الهيكلي القديم (لا تغيير في تجربة المستخدم).
 * - العلم مفعّل ⇒ حالة التفعيل، آخر تشغيل، زر «إعادة التحليل المحلي» الذي يعمل
 *   حصراً عبر عقد `CacheReader` (درز `getInsightsCacheReader`) ثم محرك الإحصاءات
 *   الحتمي `computeInsights` + `buildInsights` — 100% بلا إنترنت.
 * - وسم الصدق الثابت: «تحليل إحصائي محلي — بدون إنترنت».
 *
 * ملاحظة نطاق: هذا القسم غير مسجَّل في أي registry (خارج نطاق WS-F)؛ ربطه
 * بشاشات الإعدادات يتولى المنسق/WS لاحق.
 */

import React, { useCallback, useState } from 'react';
import { View, Pressable, ActivityIndicator } from 'react-native';
import { Text } from '../../components/AppText';

import { flags } from '../../core/flags';
import type { CacheReader, NormalizedQuery } from '../../core/contracts';
import {
  buildInsights,
  computeInsights,
  getInsightsCacheReader,
  readTransactions,
} from '../../insights/engine/financialStatsEngine';
import { insights as labels } from '../../i18n/ns/insights';

interface InsightsSettingsSectionProps {
  spaceId: string;
}

/** تنسيق طابع زمني للعرض — التاريخ محلي والوقت HH:mm */
function formatStamp(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(
    d.getHours()
  )}:${p(d.getMinutes())}`;
}

export const InsightsSettingsSection: React.FC<InsightsSettingsSectionProps> = ({
  spaceId,
}) => {
  const { messages: insights, theme, tokens } = useSection('insights',labels);

  const [running, setRunning] = useState(false);
  const [lastRun, setLastRun] = useState<{ atMs: number; count: number; partial: number } | null>(
    null
  );
  const [lastError, setLastError] = useState<string | null>(null);

  /** إعادة التحليل المحلي — القراءة عبر CacheReader فقط، والحساب دالة نقية */
  const onReanalyze = useCallback(async (): Promise<void> => {
    if (running) return;
    const reader: CacheReader | null = getInsightsCacheReader();
    if (!reader) return;
    setRunning(true);
    setLastError(null);
    try {
      const query: NormalizedQuery = {
        sql:
          'SELECT id, space_id, kind, amount_minor, currency, rate_scaled, at_ms, category, counterparty, description ' +
          'FROM transactions WHERE space_id = ?',
        params: [spaceId],
        tables: ['transactions'],
        spaceId,
      };
      const transactions = await readTransactions(reader, query);
      const nowMs = Date.now();
      const result = computeInsights({ spaceId, transactions, nowMs });
      const { insights: built, insufficient } = buildInsights(result, nowMs);
      setLastRun({ atMs: nowMs, count: built.length, partial: insufficient.length });
    } catch {
      setLastError('analysis');
    } finally {
      setRunning(false);
    }
  }, [running, spaceId]);

  // العلم مطفأ (الافتراضي): نفس النص الهيكلي القديم حرفياً
  if (!flags.insightsL1) {
    return (
      <View style={{ padding: 16 }}>
        <Text style={{ color: theme.muted }}>{insights.disabledNote}</Text>
      </View>
    );
  }

  return (
    <View style={{ padding: 16, gap: 8 }}>
      <Text style={{ color: theme.text, fontSize: 16, fontWeight: '700' }}>{insights.title}</Text>

      {/* وسم الصدق: تحليل إحصائي محلي — ليس ذكاءً اصطناعياً سحابياً ولا تنبؤاً */}
      <Text style={{ color: theme.primary, fontSize: 12, fontWeight: '600' }}>
        {insights.localBadge}
      </Text>

      {/* آخر تشغيل */}
      <Text style={{ color: theme.muted, fontSize: 12 }}>
        {lastRun === null
          ? `${insights.lastRun}: ${insights.lastRunNever}`
          : insights.lastRunWithCount
              .replace('{{date}}', formatStamp(lastRun.atMs))
              .replace('{{count}}', String(lastRun.count))}
      </Text>
      {lastRun !== null && lastRun.partial > 0 ? (
        <Text style={{ color: tokens.warning, fontSize: 12 }}>{insights.insufficientNote}</Text>
      ) : null}

      {/* زر إعادة التحليل المحلي — عبر CacheReader حصراً */}
      <Pressable
        onPress={() => void onReanalyze()}
        disabled={running || getInsightsCacheReader() === null}
        accessibilityRole="button"
        style={{
          backgroundColor: theme.primary,
          borderRadius: 10,
          minHeight: 48, justifyContent: 'center', paddingVertical: 12,
          paddingHorizontal: 16,
          alignItems: 'center',
          opacity: running || getInsightsCacheReader() === null ? 0.6 : 1,
        }}
      >
        {running ? (
          <ActivityIndicator color={theme.onPrimary} />
        ) : (
          <Text style={{ color: theme.onPrimary, fontWeight: '700' }}>{insights.reanalyzeButton}</Text>
        )}
      </Pressable>

      {getInsightsCacheReader() === null ? (
        <Text style={{ color: theme.muted, fontSize: 12 }}>{insights.noReader}</Text>
      ) : null}
      {lastError ? (
        <Text style={{ color: theme.expense, fontSize: 12 }}>
          {insights.reanalyzeFailed}
        </Text>
      ) : null}
    </View>
  );
};

export default InsightsSettingsSection;
