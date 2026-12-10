/**
 * قسم إعدادات النسخ الاحتياطي — WS-B (هيكلي)
 * المكون الحقيقي يُضاف عند تفعيل `backupNudgeV1`
 */

import React from 'react';
import { View, Text } from 'react-native';

interface BackupSettingsSectionProps {
  spaceId: string;
}

export const BackupSettingsSection: React.FC<BackupSettingsSectionProps> = ({
  spaceId,
}) => {
  return (
    <View style={{ padding: 16 }}>
      <Text style={{ color: '#666' }}>قسم النسخ الاحتياطي — غير مفعّل (يتطلب backupNudgeV1)</Text>
      <Text style={{ color: '#999', fontSize: 12 }}>spaceId: {spaceId}</Text>
    </View>
  );
};

export default BackupSettingsSection;