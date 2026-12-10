/**
 * قسم إعدادات الرؤى والتحليلات — WS-E (هيكلي)
 * المكون الحقيقي يُضاف عند تفعيل `insightsL1`
 */

import React from 'react';
import { View, Text } from 'react-native';

interface InsightsSettingsSectionProps {
  spaceId: string;
}

export const InsightsSettingsSection: React.FC<InsightsSettingsSectionProps> = ({
  spaceId,
}) => {
  return (
    <View style={{ padding: 16 }}>
      <Text style={{ color: '#666' }}>قسم الرؤى — غير مفعّل (يتطلب insightsL1)</Text>
      <Text style={{ color: '#999', fontSize: 12 }}>spaceId: {spaceId}</Text>
    </View>
  );
};

export default InsightsSettingsSection;