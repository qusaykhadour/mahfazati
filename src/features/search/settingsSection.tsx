/**
 * قسم إعدادات البحث — WS-B (هيكلي)
 * المكون الحقيقي يُضاف عند تفعيل `sessionCacheV1`
 */

import React from 'react';
import { View, Text } from 'react-native';

interface SearchSettingsSectionProps {
  spaceId: string;
}

export const SearchSettingsSection: React.FC<SearchSettingsSectionProps> = ({
  spaceId,
}) => {
  return (
    <View style={{ padding: 16 }}>
      <Text style={{ color: '#666' }}>قسم البحث — غير مفعّل (يتطلب sessionCacheV1)</Text>
      <Text style={{ color: '#999', fontSize: 12 }}>spaceId: {spaceId}</Text>
    </View>
  );
};

export default SearchSettingsSection;