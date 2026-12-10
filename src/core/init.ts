/**
 * تهيئة النواة (Core Bootstrap) — WS-0
 *
 * نقطة الدخول الوحيدة لتهيئة كل أنظمة النواة:
 * - تثبيت دورة حياة الأمان
 * - ربط الواجهة القديمة
 * - تسجيل الدرزات الافتراضية
 * - تسجيل أقسام الإعدادات الفارغة (هياكل)
 */

import { installSecurityLifecycle } from './lifecycle';
import { bindLegacy } from './adapters/legacy';
import { SqliteHandle } from '../db/schema';
import { flags } from './flags';
import { registerSettingsSection } from './registry/settingsSections';
import { registerRateProvider } from './registry/rateProviders';
import { getLegacyRateProvider } from './seams/legacyRateProvider';
import { SettingsSectionDescriptor } from './contracts';

let isBootstrapped = false;

/**
 * يهيئ النواة بالكامل.
 * يجب استدعاؤها مرة واحدة عند بدء التطبيق (مثلاً في `_layout.tsx` أو `App.tsx`).
 */
export async function bootstrapCore(db: SqliteHandle): Promise<void> {
  if (isBootstrapped) return;

  // 1. تثبيت دورة حياة الأمان (AppState -> UnlockEpoch + sessionKeyVault)
  installSecurityLifecycle();

  // 2. ربط الواجهة القديمة بالعقود الجديدة
  bindLegacy(db);

  // 3. تسجيل مزوّد الأسعار القديم (أولوية 0)
  registerRateProvider(getLegacyRateProvider());

  // 4. تسجيل أقسام الإعدادات كهياكل فارغة (سجل فقط، المكونات ستأتي لاحقاً)
  registerPlaceholderSettingsSections();

  isBootstrapped = true;
}

/** يسجل أقسام إعدادات وهمية للميزات القادمة — تُستبدل بالمكونات الحقيقية في WS-A..WS-E */
function registerPlaceholderSettingsSections(): void {
  const placeholders: SettingsSectionDescriptor[] = [
    {
      id: 'security',
      label: 'الأمان والقفل',
      order: 10,
      featureFlag: 'keyEnvelopeV1',
      component: () => null, // placeholder
    },
    {
      id: 'backup',
      label: 'النسخ الاحتياطي',
      order: 20,
      featureFlag: 'backupNudgeV1',
      component: () => null,
    },
    {
      id: 'search',
      label: 'البحث والتصفية',
      order: 30,
      featureFlag: 'sessionCacheV1',
      component: () => null,
    },
    {
      id: 'fx',
      label: 'أسعار الصرف',
      order: 40,
      featureFlag: 'fxMultiSourceV1',
      component: () => null,
    },
    {
      id: 'insights',
      label: 'الرؤى والتحليلات',
      order: 50,
      featureFlag: 'insightsL1',
      component: () => null,
    },
  ];

  for (const section of placeholders) {
    try {
      registerSettingsSection(section);
    } catch {
      // تجاهل التكرار
    }
  }
}

/** للاختبارات فقط */
export function __resetBootstrapForTests(): void {
  isBootstrapped = false;
}