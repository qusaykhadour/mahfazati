import { bindEnvelopeStateStore, setEnvelopeStateStoreForTests } from '../security/migration/envelopeMigration';
import { clearUnlockedKeyCache } from '../security/envelope/keyEnvelope';
/**
 * تهيئة النواة (Core Bootstrap) — WS-0 ⇒ WS-G
 *
 * نقطة الدخول الوحيدة لتهيئة كل أنظمة النواة:
 * - تثبيت دورة حياة الأمان (AppState → UnlockEpoch + sessionKeyVault)
 * - إبطال فوري متزامن لمخزن مفاتيح الجلسة وكاش الجلسة عند أي رفع للحقبة
 * - ربط الواجهة القديمة
 * - تسجيل مزوّد الأسعار القديم
 * - تسجيل وتشغيل هجرات السرب 0040..0045 عبر السجل الموجود
 * - تسجيل أقسام الإعدادات الحقيقية لـ WS-A..WS-F (بدل هياكل WS-0)
 * - تسجيل حزم ترجمة أقسام الميزات في سجل i18n
 */

import { installSecurityLifecycle } from './lifecycle';
import { bindLegacy } from './adapters/legacy';
import { SqliteHandle } from '../db/schema';
import { subscribe as subscribeEpoch } from './epoch';
import { sessionKeyVault } from './seams/sessionKeyVault';
import { getActiveSpaceId, invalidateSpaceCache } from '../cache/sessionRecordCache';
import { registerSettingsSection } from './registry/settingsSections';
import { registerRateProvider } from './registry/rateProviders';
import { registerMigration, runSwarmMigrations } from './registry/migrations';
import { registerTranslationBundle } from './i18n/registry';
import { getLegacyRateProvider } from './seams/legacyRateProvider';
import { SettingsSectionDescriptor, MigrationContext } from './contracts';
import { migration_0040_swarm_meta } from '../db/migrations/0040_swarm_meta';
import { migration_0041_key_envelope } from '../db/migrations/0041_key_envelope';
import { migration_0042_session_cache } from '../db/migrations/0042_session_cache';
import { migration_0043_backup_nudges } from '../db/migrations/0043_backup_nudges';
import { migration_0044_fx_multi_source } from '../db/migrations/0044_fx_multi_source';
import { migration_0045_insights } from '../db/migrations/0045_insights';
import { SecuritySettingsSection } from '../features/security/settingsSection';
import { BackupSettingsSection } from '../features/backup/settingsSection';
import { SearchSettingsSection } from '../features/search/settingsSection';
import { FxSettingsSection } from '../features/fx/settingsSection';
import { InsightsSettingsSection } from '../features/insights/settingsSection';
import { security as securityNs } from '../i18n/ns/security';
import { backup as backupNs } from '../i18n/ns/backup';
import { search as searchNs } from '../i18n/ns/search';
import { fx as fxNs } from '../i18n/ns/fx';
import { insights as insightsNs } from '../i18n/ns/insights';

import en from '../lib/i18n/en.json';
import { configureSafAtomicWriter } from '../backup/saf/safAtomicWriter';
import { snapshotPayload } from '../lib/wallet-runtime';
let runtimeReady = false;
export function prepareFeatureRuntime(): void {
  if (runtimeReady) return;
  installSecurityLifecycle();
  installEpochInvalidation();
  registerFeatureSettingsSections();
  registerFeatureTranslationBundles();
  configureSafAtomicWriter({ payloadProvider:snapshotPayload });
  try { registerRateProvider(getLegacyRateProvider()); } catch { /* preserved injected provider */ }
  runtimeReady = true;
}

let isBootstrapped = false;
/** إلغاء اشتراك إبطال الحقبة (يُدار مع دورة حياة bootstrap نفسها) */
let epochUnsubscribe: (() => void) | null = null;

/**
 * يهيئ النواة بالكامل.
 * يجب استدعاؤها مرة واحدة عند بدء التطبيق (مثلاً في `_layout.tsx` أو `App.tsx`).
 */
export async function bootstrapCore(db: SqliteHandle): Promise<void> {
  if (isBootstrapped) return;
  prepareFeatureRuntime();
  bindLegacy(db);
  registerSwarmMigrations();
  await runSwarmMigrations(db, createSwarmMigrationContext(db));
  bindEnvelopeStateStore(db);
  isBootstrapped = true;
}

/**
 * اشتراك في إبطال الحقبة: `installSecurityLifecycle` يرفع الإيبوك
 * (`bump('background')`) عند أي انتقال من `active`، وهذا الاشتراك يضمن
 * الإبطال **الفوري المتزامن** عند كل رفع:
 * - مسح `sessionKeyVault` كاملاً (لا انتظار لقراءة كسولاً).
 * - إبطال كاش الجلسة للمساحة النشطة؛ وبقية المساحات تُبطَّل كسولاً عند أول
 *    عملية عبر `guardEpoch()` (آلية WS-D المعلنة — لا مسح شامل لكل النسخ
 *    لأن السجل لا يصدّر قائمة المساحات).
 */
function installEpochInvalidation(): void {
  if (epochUnsubscribe) return;
  epochUnsubscribe = subscribeEpoch(() => {
    clearUnlockedKeyCache();
    sessionKeyVault.clearAll('epoch-bump');
    const activeSpaceId = getActiveSpaceId();
    if (activeSpaceId !== null) invalidateSpaceCache(activeSpaceId);
  });
}

/* ==================== هجرات السرب 0040..0045 ==================== */

/** ترتيب التشغيل 40..45 — نفس كائنات `Migration` في src/db/migrations */
const SWARM_MIGRATIONS = [
  migration_0040_swarm_meta,
  migration_0041_key_envelope,
  migration_0042_session_cache,
  migration_0043_backup_nudges,
  migration_0044_fx_multi_source,
  migration_0045_insights,
] as const;

function registerSwarmMigrations(): void {
  for (const migration of SWARM_MIGRATIONS) {
    try {
      registerMigration(migration);
    } catch {
      // تجاهل التكرار (إعادة تهيئة في الاختبارات بلا تصفير السجل)
    }
  }
}

/**
 * سياق الهجرات: الهجرات 0040..0045 تقرأ المقبض من `ctx.db`
 * (نمط `ctx as unknown as { db: SqliteHandle }` داخل كل ملف هجرة)،
 * بينما يستخدمه `runSwarmMigrations` نفسه للتسجيل في `_swarm_migrations`.
 */
function createSwarmMigrationContext(db: SqliteHandle): MigrationContext {
  return {
    spaceId: 'core',
    fromVersion: 39,
    toVersion: 45,
    dryRun: false,
    now: () => Date.now(),
    db,
  } as unknown as MigrationContext;
}

/* ==================== أقسام الإعدادات وحزم الترجمة ==================== */

/**
 * أقسام الإعدادات الحقيقية — نفس معرفات/ترتيب/أعلام هياكل WS-0 لكن
 * `component` صار مكوّن الميزة الفعلي (React.ComponentType<{ spaceId: string }>).
 * التصفية حسب الأعلام تتم في `getEnabledSettingsSections` عند العرض (WS-G2).
 */
function registerFeatureSettingsSections(): void {
  const sections: SettingsSectionDescriptor[] = [
    {
      id: 'security',
      label: 'الأمان والقفل',
      order: 10,
      featureFlag: 'keyEnvelopeV1',
      component: SecuritySettingsSection,
    },
    {
      id: 'backup',
      label: 'النسخ الاحتياطي',
      order: 20,
      featureFlag: 'backupNudgeV1',
      component: BackupSettingsSection,
    },
    {
      id: 'search',
      label: 'البحث والتصفية',
      order: 30,
      featureFlag: 'sessionCacheV1',
      component: SearchSettingsSection,
    },
    {
      id: 'fx',
      label: 'أسعار الصرف',
      order: 40,
      featureFlag: 'fxMultiSourceV1',
      component: FxSettingsSection,
    },
    {
      id: 'insights',
      label: 'الرؤى والتحليلات',
      order: 50,
      featureFlag: 'insightsL1',
      component: InsightsSettingsSection,
    },
  ];

  for (const section of sections) {
    try {
      registerSettingsSection(section);
    } catch {
      // تجاهل التكرار
    }
  }
}

/** حزم ترجمة أقسام الميزات (العربية) — تُستهلك عبر getTranslationBundle */
function registerFeatureTranslationBundles(): void {
  const bundles = [
    { locale: 'ar', namespace: 'security', messages: securityNs },
    { locale: 'ar', namespace: 'backup', messages: backupNs },
    { locale: 'ar', namespace: 'search', messages: searchNs },
    { locale: 'ar', namespace: 'fx', messages: fxNs },
    { locale: 'ar', namespace: 'insights', messages: insightsNs },
  ] as const;

  for (const {namespace} of bundles) {
    const prefix = 'ns.' + namespace + '.';
    const messages = Object.fromEntries(Object.entries(en)
      .filter(([key]) => key.startsWith(prefix)).map(([key,value]) => [key.slice(prefix.length),value]));
    try { registerTranslationBundle({locale:'en',namespace,messages}); } catch { /* registered */ }
  }
  for (const bundle of bundles) {
    try {
      registerTranslationBundle(bundle);
    } catch {
      // تجاهل التكرار
    }
  }
}

/** للاختبارات فقط */
export function __resetBootstrapForTests(): void {
  setEnvelopeStateStoreForTests(null);
  runtimeReady = false;
  isBootstrapped = false;
  if (epochUnsubscribe) {
    epochUnsubscribe();
    epochUnsubscribe = null;
  }
}
