import { useSection } from '../useSection';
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

import React, { useCallback, useState } from 'react';
import { View, Pressable } from 'react-native';
import { Text } from '../../components/AppText';

import { flags } from '../../core/flags';
import { getSessionRecordCache } from '../../cache/sessionRecordCache';
import { search as labels } from '../../i18n/ns/search';

interface SearchSettingsSectionProps {
  spaceId: string;
}

export const SearchSettingsSection: React.FC<SearchSettingsSectionProps> = ({
  spaceId,
}) => {
  const { messages: search, theme } = useSection('search',labels);

  const [entryCount, setEntryCount] = useState(() => getSessionRecordCache(spaceId).size());
  const [cleared, setCleared] = useState(false);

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
        <Text style={{ color: theme.muted }}>{search.cacheDisabled}</Text>
      </View>
    );
  }

  return (
    <View style={{ padding: 16, gap: 8 }}>
      <Text style={{ color: theme.text, fontSize: 16, fontWeight: '700' }}>{search.cacheTitle}</Text>

      <Text style={{ color: theme.primary }}>{search.cacheEnabled}</Text>
      <Text style={{ color: theme.muted }}>{search.cacheMemoryNote}</Text>

      <Text style={{ color: theme.text }}>
        {search.cacheEntryCount.replace('{{count}}', String(entryCount))}
      </Text>

      <Pressable
        onPress={onClearCache}
        accessibilityRole="button"
        style={{
          backgroundColor: theme.primary,
          borderRadius: 10,
          minHeight: 48, justifyContent: 'center', paddingVertical: 12,
          paddingHorizontal: 16,
          alignItems: 'center',
        }}
      >
        <Text style={{ color: theme.onPrimary, fontWeight: '700' }}>
          {search.cacheClearButton}
        </Text>
      </Pressable>

      {cleared ? <Text style={{ color: theme.primary }}>{search.cacheCleared}</Text> : null}
    </View>
  );
};

export default SearchSettingsSection;
