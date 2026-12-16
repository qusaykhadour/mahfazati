/**
 * قسم إعدادات البحث — WS-D (مرتبط بالعلم `sessionCacheV1`)
 *
 *  - العلم مطفأ (الافتراضي) ⇒ رسالة معطّل كما في الوضع الهيكلي السابق.
 *  - العلم مفعّل ⇒ حالة الكاش (عدد المدخلات) + زر «مسح الكاش» الذي يمسح
 *    **مزامنةً** (الكاش في الذاكرة فقط — انظر `src/cache/sessionRecordCache`).
 *
 * لا يُسجَّل القسم في أي registry (خارج نطاق WS-D)؛ التصدير مطابق لنمط
 * أقسام الإعدادات الأخرى (named + default، `React.FC<{ spaceId: string }>`).
 */

import React, { useCallback, useEffect, useState } from 'react';
import { View, Pressable } from 'react-native';
import { Text } from '../../components/AppText';

import { flags } from '../../core/flags';
import { getSessionRecordCache } from '../../cache/sessionRecordCache';
import { search } from '../../i18n/ns/search';

interface SearchSettingsSectionProps {
  spaceId: string;
}

export const SearchSettingsSection: React.FC<SearchSettingsSectionProps> = ({
  spaceId,
}) => {
  const [entryCount, setEntryCount] = useState(0);
  const [cleared, setCleared] = useState(false);

  /** يقرأ عدد المدخلات الحالي من نسخة المساحة (عملية مزامنة بحتة) */
  const refreshCount = useCallback((): void => {
    setEntryCount(getSessionRecordCache(spaceId).size());
  }, [spaceId]);

  useEffect(() => {
    refreshCount();
  }, [refreshCount]);

  /** مسح الكاش — مزامنةً بلا await (الذاكرة فقط، بلا أي تخزين دائم) */
  const onClearCache = useCallback((): void => {
    getSessionRecordCache(spaceId).clear();
    setEntryCount(0);
    setCleared(true);
  }, [spaceId]);

  // العلم مطفأ (الافتراضي): تجربة المستخدم كما هي — بلا كاش
  if (!flags.sessionCacheV1) {
    return (
      <View style={{ padding: 16 }}>
        <Text style={{ color: '#666' }}>{search.cacheDisabled}</Text>
        <Text style={{ color: '#999', fontSize: 12 }}>spaceId: {spaceId}</Text>
      </View>
    );
  }

  return (
    <View style={{ padding: 16, gap: 8 }}>
      <Text style={{ fontSize: 16, fontWeight: '700' }}>{search.cacheTitle}</Text>

      <Text style={{ color: '#0D9488' }}>{search.cacheEnabled}</Text>
      <Text style={{ color: '#666' }}>{search.cacheMemoryNote}</Text>

      <Text style={{ color: '#333' }}>
        {search.cacheEntryCount.replace('{{count}}', String(entryCount))}
      </Text>

      <Pressable
        onPress={onClearCache}
        accessibilityRole="button"
        style={{
          backgroundColor: '#0D9488',
          borderRadius: 10,
          paddingVertical: 12,
          paddingHorizontal: 16,
          alignItems: 'center',
        }}
      >
        <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>
          {search.cacheClearButton}
        </Text>
      </Pressable>

      {cleared ? <Text style={{ color: '#0D9488' }}>{search.cacheCleared}</Text> : null}
    </View>
  );
};

export default SearchSettingsSection;
