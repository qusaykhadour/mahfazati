import React from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { TabBar } from '../components/TabBar';
import { ResponsiveNavigation } from '../components/ResponsiveNavigation';
import { AddButton, Header, Screen } from '../components/ui';
import { SavingsSection } from '../components/SavingsSection';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { getContentMaxWidth } from '../theme/design-tokens';

/**
 * 💰 «المدخرات» — **مسار احتياطي فقط** منذ Phase 4A-2.
 *
 * القسم الرسمي صار داخل شاشة «الحسابات» (`src/app/accounts.tsx`) لأن المدخرات
 * جزء من الثروة لا تبويب مستقل. يبقى هذا المسار عاملاً حتى لا ينكسر أي رابط
 * داخلي قديم أو اختصار لانشر أو Deep Link — ويعرض **نفس المكوّن** بالكامل
 * (`SavingsSection`)، فلا يتفرّع منطق الأهداف بين نسختين.
 *
 * زر «إضافة هدف» هنا في الهيدر وحده (`showAddButton={false}` أسفله) — لا تكرار.
 */
export default function SavingsScreen() {
  const { t } = useI18n();
  const { theme } = useStore();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const contentMaxWidth = getContentMaxWidth(width);

  return (
    <ResponsiveNavigation>
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <Screen>
          <View
            style={{
              width: '100%',
              maxWidth: contentMaxWidth > 0 ? contentMaxWidth : undefined,
              alignSelf: 'center',
              gap: 14,
            }}
          >
            <Header
              title={t('savings.title')}
              subtitle={t('savings.subtitle')}
              right={<AddButton onPress={() => router.push('/goal-form')} label={t('savings.add')} />}
            />
            <SavingsSection showAddButton={false} />
          </View>
        </Screen>
        <TabBar />
      </View>
    </ResponsiveNavigation>
  );
}
