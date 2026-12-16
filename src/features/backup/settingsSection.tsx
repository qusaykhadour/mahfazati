/**
 * قسم إعدادات النسخ الاحتياطي — WS-B (هيكلي) ⇒ WS-C (مرتبط بالعلم)
 *
 * مرتبط بالعلم `backupNudgeV1` (مطفي افتراضيًا في `src/core/flags.ts`):
 *  - العلم مطفأ ⇒ النص الهيكلي القديم كما هو (لا تغيير في تجربة المستخدم).
 *  - العلم مفعّل ⇒ زر «تصدير الآن» يمر حصراً عبر
 *    `getAtomicSnapshotWriter().createVerifiedSnapshot` (الكتابة الذرّية WS-C)،
 *    مع حالة آخر نسخة متحقَّق منها (`hasVerifiedBackupForAllSpaces`)
 *    وحالة التذكير (`getSafAtomicWriter().getNudgeState`).
 *
 * المنطق الثقيل (القرار/الجدولة/التقليم) يقع في `nudgePolicy` و`safAtomicWriter`
 * المختبَرين مباشرة — هذا المكوّن عرض رقيق بلا منطق قرار.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { View, Pressable, ActivityIndicator } from 'react-native';
import { Text } from '../../components/AppText';

import { flags } from '../../core/flags';
import { getAtomicSnapshotWriter } from '../../core/seams/atomicSnapshotWriter';
import { getSafAtomicWriter } from '../../backup/saf/safAtomicWriter';
import type { NudgeState } from '../../core/contracts';
import { backup } from '../../i18n/ns/backup';

interface BackupSettingsSectionProps {
  spaceId: string;
}

/** تنسيق طابع زمني للعرض — التاريخ محلي والوقت HH:mm */
function formatStamp(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(
    d.getMinutes()
  )}`;
}

export const BackupSettingsSection: React.FC<BackupSettingsSectionProps> = ({
  spaceId,
}) => {
  const [exporting, setExporting] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastExportOk, setLastExportOk] = useState(false);
  const [allVerified, setAllVerified] = useState<boolean | null>(null);
  const [nudgeState, setNudgeState] = useState<NudgeState | null>(null);

  /** يحدّث حالة «هل كل المساحات لديها نسخة متحقَّق منها؟» */
  const refreshVerified = useCallback(async (): Promise<void> => {
    try {
      setAllVerified(
        await getAtomicSnapshotWriter().hasVerifiedBackupForAllSpaces([spaceId])
      );
    } catch {
      setAllVerified(false);
    }
  }, [spaceId]);

  /** يقرأ حالة التذكير المخزنة (آخر إظهار/تجاهلات/تأجيل) */
  const refreshNudge = useCallback(async (): Promise<void> => {
    try {
      setNudgeState(await getSafAtomicWriter().getNudgeState(spaceId));
    } catch {
      setNudgeState(null);
    }
  }, [spaceId]);

  useEffect(() => {
    void refreshVerified();
    void refreshNudge();
  }, [refreshVerified, refreshNudge]);

  /** التصدير الآن — عبر درزة الكاتب الذرّي حصراً (لا مسار آخر) */
  const onExportNow = useCallback(async (): Promise<void> => {
    if (exporting) return;
    setExporting(true);
    setLastError(null);
    try {
      const result = await getAtomicSnapshotWriter().createVerifiedSnapshot(
        'user-request',
        [spaceId]
      );
      setLastExportOk(result.ok);
      if (!result.ok && result.error) setLastError(result.error);
      await refreshVerified();
    } finally {
      setExporting(false);
    }
  }, [exporting, spaceId, refreshVerified]);

  // العلم مطفأ (الافتراضي): نفس النص الهيكلي القديم حرفياً
  if (!flags.backupNudgeV1) {
    return (
      <View style={{ padding: 16 }}>
        <Text style={{ color: '#666' }}>{backup.disabledNote}</Text>
        <Text style={{ color: '#999', fontSize: 12 }}>spaceId: {spaceId}</Text>
      </View>
    );
  }

  return (
    <View style={{ padding: 16, gap: 8 }}>
      <Text style={{ fontSize: 16, fontWeight: '700' }}>{backup.title}</Text>

      {/* حالة آخر نسخة متحقَّق منها */}
      <Text style={{ color: allVerified ? '#0D9488' : '#8A5A00' }}>
        {allVerified === null
          ? backup.noBackup
          : allVerified
            ? backup.verified
            : backup.neverVerified}
      </Text>

      {/* زر التصدير الآن */}
      <Pressable
        onPress={() => void onExportNow()}
        disabled={exporting}
        accessibilityRole="button"
        style={{
          backgroundColor: '#0D9488',
          borderRadius: 10,
          paddingVertical: 12,
          paddingHorizontal: 16,
          alignItems: 'center',
          opacity: exporting ? 0.6 : 1,
        }}
      >
        {exporting ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>{backup.exportButton}</Text>
        )}
      </Pressable>

      {lastExportOk ? (
        <Text style={{ color: '#0D9488' }}>{backup.exportSuccess}</Text>
      ) : null}
      {lastError ? (
        <Text style={{ color: '#B42318', fontSize: 12 }}>
          {backup.exportFailed} — {lastError}
        </Text>
      ) : null}

      {/* حالة التذكير */}
      <Text style={{ color: '#666', fontSize: 12 }}>{backup.nudgeTitle}</Text>
      {nudgeState?.snoozedUntil ? (
        <Text style={{ color: '#666', fontSize: 12 }}>
          {backup.nudgeSnoozedUntil.replace('{{date}}', formatStamp(Number(nudgeState.snoozedUntil)))}
        </Text>
      ) : nudgeState?.lastShownAt ? (
        <Text style={{ color: '#666', fontSize: 12 }}>
          {backup.nudgeShownAt.replace('{{date}}', formatStamp(Number(nudgeState.lastShownAt)))}
          {' · '}
          {backup.nudgeDismissCount.replace('{{count}}', String(nudgeState.dismissCount))}
        </Text>
      ) : (
        <Text style={{ color: '#666', fontSize: 12 }}>{backup.nudgeNone}</Text>
      )}
    </View>
  );
};

export default BackupSettingsSection;
