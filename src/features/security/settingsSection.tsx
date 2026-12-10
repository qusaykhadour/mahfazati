/**
 * قسم إعدادات الأمان — WS-A (هيكلي)
 * المكون الحقيقي يُضاف عند تفعيل `keyEnvelopeV1`
 */

import React from 'react';
import { View, Text } from 'react-native';

interface SecuritySettingsSectionProps {
  spaceId: string;
}

export const SecuritySettingsSection: React.FC<SecuritySettingsSectionProps> = ({
  spaceId,
}) => {
  return (
    <View style={{ padding: 16 }}>
      <Text style={{ color: '#666' }}>قسم الأمان — غير مفعّل (يتطلب keyEnvelopeV1)</Text>
      <Text style={{ color: '#999', fontSize: 12 }}>spaceId: {spaceId}</Text>
    </View>
  );
};

export default SecuritySettingsSection;