/**
 * قسم إعدادات أسعار الصرف — WS-D (هيكلي)
 * المكون الحقيقي يُضاف عند تفعيل `fxMultiSourceV1`
 */

import React from 'react';
import { View, Text } from 'react-native';

interface FxSettingsSectionProps {
  spaceId: string;
}

export const FxSettingsSection: React.FC<FxSettingsSectionProps> = ({
  spaceId,
}) => {
  return (
    <View style={{ padding: 16 }}>
      <Text style={{ color: '#666' }}>قسم أسعار الصرف — غير مفعّل (يتطلب fxMultiSourceV1)</Text>
      <Text style={{ color: '#999', fontSize: 12 }}>spaceId: {spaceId}</Text>
    </View>
  );
};

export default FxSettingsSection;