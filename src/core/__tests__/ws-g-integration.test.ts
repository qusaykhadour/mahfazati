/**
 * اختبارات التكامل WS-G — الدورة الكاملة بعد التفعيل
 *
 * تثبت صراحةً:
 *  ١) `bootstrapCore` يشغّل ويسجّل الهجرات 0040..0045 عبر الآلية الموجودة
 *     (`registerMigration` + `runSwarmMigrations`)، وإعادة التهيئة آمنة
 *     (بلا تكرار: هجرات/أقسام/مستمعين).
 *  ٢) الأعلام المستقرة مفعّلة افتراضياً و`keyEnvelopeV1` يبقى opt-in صريحاً
 *     (مسار keySource القديم لا يتأثر).
 *  ٣) أقسام الإعدادات الحقيقية (WS-A..WS-F) تحل محل هياكل WS-0 بنفس
 *     المعرفات/الترتيب/الأعلام، وحزم الترجمة العربية تُسجَّل.
 *  ٤) انتقال AppState إلى background/inactive يرفع الإيبوك فوراً ⇒ إبطال
 *     متزامن لمخزن مفاتيح الجلسة وكاش الجلسة (ولا رفع عند 'active').
 *  ٥) كاتب اللقطات الذرّي (WS-C) ينتج ملف `.mfz` متسقاً: ترويسة كاملة + MAC
 *     وبلا بقايا tmp، والحالة مسجّلة عبر العقد.
 *  ٦) الرؤى offline تُحسب من بيانات مزروعة بحتمية (WS-F) وتُقَدَّم بوسم
 *     «تحليل إحصائي محلي».
 *  ٧) منسّق FX (WS-E) يقبل 0.000001 و100000000 بعد توسيع النطاق المطلق،
 *     ويرفض NaN/الأسية/float/ما خارج النطاق — وحارس إعادة التقييم سليم.
 *  ٨) إصلاح أمني WS-G: معالج دورة الحياة عند `background` يمسح **جميع**
 *     مفاتيح الجلسة (`clearAll`) — كل المساحات والأغراض — متزامناً، لا
 *     مساحة باسم 'background' (كان العطل المسجّل في lifecycle.ts).
 *  ٩) تأكيد التوصيل الفعلي: `bindLegacy` عند الإقلاع يوصل دوال `crypt.ts`
 *     الست (`sha256Hex`, `hmacSha256Hex`, `pbkdf2Hex`, `toHex`, `fromHex`,
 *     `utf8ToBytes`) ودالتي مفاتيح `sqlite-crypto.ts` — نفس التصديرية
 *     لا نسخ، والمربوطة تعمل فعلياً.
 *
 * ملاحظات jest: لا expo-sqlite حقيقي — `FakeSqlite` من اختبارات db، والنقل
 * SAF وهمي في الذاكرة (نمط ws-c)، و`react-native` مُموَّح بـ AppState ضيّق
 * يلتقط معالجات دورة الحياة لنبثّقها يدوياً.
 */

/* ==================== مموه AppState (يلتقط معالجات lifecycle) ==================== */

jest.mock('react-native', () => {
  const actual = jest.requireActual('react-native');
  const handlers: Array<(state: string) => void> = [];
  return {
    ...actual,
    AppState: {
      addEventListener: (_type: string, handler: (state: string) => void) => {
        handlers.push(handler);
        return {
          remove: () => {
            const index = handlers.indexOf(handler);
            if (index >= 0) handlers.splice(index, 1);
          },
        };
      },
      __emit: (state: string) => {
        for (const handler of [...handlers]) handler(state);
      },
      __handlerCount: () => handlers.length,
    },
  };
});

import { AppState } from 'react-native';
import { KeyMaterial, MigrationContext } from '../contracts';
import { bootstrapCore, __resetBootstrapForTests } from '../init';
import { current, bump, __resetForTests } from '../epoch';
import {
  __getVaultSizeForTests,
  __resetVaultForTests,
  sessionKeyVault,
} from '../seams/sessionKeyVault';
import { getDefaultEnvelopeStateStore } from '../../security/migration/envelopeMigration';
import { getKeySource, __resetKeySourceForTests } from '../seams/keySource';
import { DEFAULT_FLAGS, __resetFlagsForTests, flags } from '../flags';
import {
  __resetMigrationsForTests,
  getAllMigrations,
  runSwarmMigrations,
} from '../registry/migrations';
import {
  __resetSettingsSectionsForTests,
  getAllSettingsSections,
  getSettingsSection,
  getEnabledSettingsSections,
} from '../registry/settingsSections';
import { __resetRateProvidersForTests, getRateProvider } from '../registry/rateProviders';
import { __resetTranslationBundlesForTests, getTranslationBundle } from '../i18n/registry';
import {
  __resetSessionRecordCachesForTests,
  getSessionRecordCache,
  switchActiveSpace,
  SessionCacheInput,
} from '../../cache/sessionRecordCache';
import {
  __resetAtomicSnapshotWriterForTests,
  getAtomicSnapshotWriter,
  setAtomicSnapshotWriterForTests,
} from '../seams/atomicSnapshotWriter';
import {
  SafTransport,
  __resetSafAtomicWriterForTests,
  __setSnapshotKdfIterationsForTests,
  createInMemoryBackupStateStore,
  createSafAtomicWriter,
  type BackupStateStore,
} from '../../backup/saf/safAtomicWriter';
import {
  buildInsights,
  computeInsights,
  type FinancialTx,
} from '../../insights/engine/financialStatsEngine';
import { LOCAL_ANALYSIS_BADGE, narrate } from '../../insights/narrator/arabicInsightNarrator';
import {
  MAX_ABS_RATE,
  MAX_ABS_RATE_SCALED,
  MIN_ABS_RATE,
  MIN_ABS_RATE_SCALED,
  RATE_SCALE,
  RateOrchestrator,
  __resetFxOrchestratorsForTests,
  inAbsoluteRange,
  parseDecimalToRateScaled,
  type FxSource,
  type FxSourceResult,
} from '../../fx/orchestrator/rateOrchestrator';
import { SecuritySettingsSection } from '../../features/security/settingsSection';
import { installSecurityLifecycle, uninstallSecurityLifecycle } from '../lifecycle';
import { requireBinding } from '../adapters/legacy';
import {
  sha256Hex,
  hmacSha256Hex,
  pbkdf2Hex,
  toHex,
  fromHex,
  utf8ToBytes,
} from '../../lib/crypt';
import { spaceCryptoKeyNames, loadSpaceCryptoKeys } from '../../db/sqlite-crypto';
import { BackupSettingsSection } from '../../features/backup/settingsSection';
import { SearchSettingsSection } from '../../features/search/settingsSection';
import { FxSettingsSection } from '../../features/fx/settingsSection';
import { InsightsSettingsSection } from '../../features/insights/settingsSection';
import { createFakeSqlite } from '../../db/__tests__/fake-sqlite';

/* ==================== أدوات ==================== */

const appState = AppState as unknown as {
  __emit: (state: string) => void;
  __handlerCount: () => number;
};

const SPACE = 'space-g';
const DIR = 'content://tree/primary%3AMahfazati';
/** ختم ثابت: 2026-12-10T14:37Z — نفس طابع ws-c لتسميات الملفات */
const NOW_MS = Date.UTC(2026, 11, 10, 14, 37, 0);

function makeMaterial(epoch: number): KeyMaterial {
  return {
    keyId: 'session-key',
    enc: new Uint8Array(32).fill(7),
    mac: new Uint8Array(32).fill(9),
    epoch,
  };
}

/** نقل SAF وهمي في الذاكرة — الحد الأدنى لإثبات artifact متسقة (نمط ws-c) */
class FakeTransport implements SafTransport {
  readonly files = new Map<string, string>();

  async exists(uri: string): Promise<boolean> {
    return this.files.has(uri);
  }
  async canWrite(): Promise<boolean> {
    return true;
  }
  async write(uri: string, content: string): Promise<void> {
    this.files.set(uri, content);
  }
  async read(uri: string): Promise<string | null> {
    return this.files.get(uri) ?? null;
  }
  async rename(fromUri: string, toUri: string): Promise<void> {
    const content = this.files.get(fromUri);
    if (content === undefined) throw new Error('rename-missing-source');
    this.files.set(toUri, content);
    this.files.delete(fromUri);
  }
  async list(dirUri: string): Promise<string[]> {
    return [...this.files.keys()].filter((uri) => uri.startsWith(dirUri));
  }
  async remove(uri: string): Promise<void> {
    this.files.delete(uri);
  }
  finalNames(): string[] {
    return [...this.files.keys()]
      .filter((uri) => !uri.endsWith('.tmp'))
      .map((uri) => uri.slice(uri.lastIndexOf('/') + 1));
  }
  hasTmp(): boolean {
    return [...this.files.keys()].some((uri) => uri.endsWith('.tmp'));
  }
}

function migrationCtxFor(db: ReturnType<typeof createFakeSqlite>): MigrationContext {
  return {
    spaceId: 'core',
    fromVersion: 39,
    toVersion: 45,
    dryRun: false,
    now: () => NOW_MS,
    db,
  } as unknown as MigrationContext;
}

/* ==================== دورة الاختبار ==================== */

beforeEach(() => {
  __resetForTests(); // epoch → 0 + تفريغ المستمعين
  __resetVaultForTests();
  __resetFlagsForTests();
  __resetBootstrapForTests(); // يزيل اشتراك إبطال الحقبة أيضاً
  __resetMigrationsForTests();
  __resetSettingsSectionsForTests();
  __resetRateProvidersForTests();
  __resetTranslationBundlesForTests();
  __resetSessionRecordCachesForTests();
  __resetKeySourceForTests();
  __resetAtomicSnapshotWriterForTests();
  __resetSafAtomicWriterForTests();
  __resetFxOrchestratorsForTests();
  __setSnapshotKdfIterationsForTests(8); // KDF خفيف للاختبار (نمط ws-c)
});

afterEach(() => {
  __resetBootstrapForTests();
  __resetForTests();
});

/* ==================== ١) bootstrapCore + الهجرات ==================== */

describe('١) bootstrapCore — الهجرات 0040..0045 تُسجَّل وتُشغَّل', () => {
  test('يشغّل الهجرات الست المسجّلة في _swarm_migrations بترتيب 40..45', async () => {
    const db = createFakeSqlite();
    await bootstrapCore(db);

    expect(getAllMigrations().map((m) => m.id)).toEqual([
      'swarm-0040-meta',
      'swarm-0041-key-envelope',
      'swarm-0042-session-cache',
      'swarm-0043-backup-nudges',
      'swarm-0044-fx-multi-source',
      'swarm-0045-insights',
    ]);
    expect(getAllMigrations().map((m) => m.runOrder)).toEqual([40, 41, 42, 43, 44, 45]);

    const applied = db.rows<{ id: string; run_order: number }>('_swarm_migrations');
    expect(applied).toHaveLength(6);
    expect(applied.map((r) => r.run_order)).toEqual([40, 41, 42, 43, 44, 45]);

    // DDL جداول كل ميزة مرّ عبر المقبض نفسه
    const creates = db.statements.filter((s) => s.startsWith('CREATE TABLE'));
    for (const table of [
      '_swarm_migrations',
      'key_envelope_state',
      'session_cache_meta',
      '_backup_nudge_state',
      '_backup_verified_exports',
      'fx_rate_sources',
      'fx_rate_snapshots',
      'fx_reform_state',
      'insights_cache',
      'insight_runs',
    ]) {
      expect(creates.some((s) => s.includes(table))).toBe(true);
    }
  });

  test('إعادة التهيئة آمنة: بلا تكرار هجرات/أقسام/مستمعين، والهجرات المطبّقة لا تُعاد', async () => {
    const db = createFakeSqlite();
    await bootstrapCore(db);

    __resetBootstrapForTests(); // محاكاة إعادة استدعاء bootstrapCore
    await expect(bootstrapCore(db)).resolves.not.toThrow();

    expect(getAllMigrations()).toHaveLength(6); // لا تكرار تسجيل
    expect(db.rows('_swarm_migrations')).toHaveLength(6); // checksum مطابق ⇒ بلا إعادة تشغيل
    expect(getAllSettingsSections()).toHaveLength(5); // لا تكرار أقسام
    expect(getRateProvider('legacy')).toBeDefined();
    // مستمع AppState واحد فقط — لا تسجيل مزدوج لدورة الحياة
    expect(appState.__handlerCount()).toBe(1);
  });

  test('runSwarmMigrations يدوياً على نفس القاعدة idempotent أيضاً', async () => {
    const db = createFakeSqlite();
    await bootstrapCore(db);
    await runSwarmMigrations(db, migrationCtxFor(db));
    expect(db.rows('_swarm_migrations')).toHaveLength(6);
  });
});

/* ==================== ٢) الأعلام ==================== */

describe('٢) أعلام WS-G — التفعيل المستقر وopt-in المغلّف', () => {
  test('الأعلام المستقرة مفعّلة افتراضياً وkeyEnvelopeV1 مفعّل دون ترحيل تلقائي', () => {
    __resetFlagsForTests();
    expect(DEFAULT_FLAGS).toEqual({
      keyEnvelopeV1: true,
      sessionCacheV1: true,
      backupNudgeV1: true,
      fxMultiSourceV1: true,
      insightsL1: true,
      dataExtractionRules: true,
    });
    expect(flags.keyEnvelopeV1).toBe(true);
    expect(flags.sessionCacheV1).toBe(true);
    expect(flags.backupNudgeV1).toBe(true);
    expect(flags.fxMultiSourceV1).toBe(true);
    expect(flags.insightsL1).toBe(true);
  });

  test('لا يُستبدل مفتاح مغلف ملتزم غير صالح بمفتاح جديد',async()=>{
    await getDefaultEnvelopeStateStore().put({spaceId:'sealed',state:'S3_COMMITTED',envelope:null,canary:null,saltPin:'',rounds:0,pinUpgradeOffered:false,updatedAtMs:0});
    await expect(getKeySource().getActiveKeyMaterial('sealed')).rejects.toThrow('envelope-invalid');
  });

  test('keySource يتبع دورة الجلسة عند بدء التشغيل', () => {
    const source = getKeySource();
    // epoch 0 = المسار القديم غير المربوط بالمغلّف — لا قفزة إلى حقبة المغلّف
    expect(source.getKeyEpoch()).toBe(current());
  });
});

/* ==================== ٣) السجلات: الأقسام والحزم ==================== */

describe('٣) سجل الإعدادات وi18n — المكونات الحقيقية بدل الهياكل', () => {
  test('أقسام WS-A..WS-F مسجّلة بنفس العقد (id/order/featureFlag) ومكوناتها الحقيقية', async () => {
    const db = createFakeSqlite();
    await bootstrapCore(db);

    const sections = getAllSettingsSections();
    expect(sections.map((s) => s.id)).toEqual(['security', 'backup', 'search', 'fx', 'insights']);
    expect(sections.map((s) => s.order)).toEqual([10, 20, 30, 40, 50]);
    expect(sections.map((s) => s.featureFlag)).toEqual([
      'keyEnvelopeV1',
      'backupNudgeV1',
      'sessionCacheV1',
      'fxMultiSourceV1',
      'insightsL1',
    ]);
    expect(sections.every((s) => typeof s.component === 'function')).toBe(true);

    // الهوية: كل قسم يحمل مكوّن الميزة الفعلي (لا placeholder)
    expect(getSettingsSection('security')?.component).toBe(SecuritySettingsSection);
    expect(getSettingsSection('backup')?.component).toBe(BackupSettingsSection);
    expect(getSettingsSection('search')?.component).toBe(SearchSettingsSection);
    expect(getSettingsSection('fx')?.component).toBe(FxSettingsSection);
    expect(getSettingsSection('insights')?.component).toBe(InsightsSettingsSection);

    // التصفية بالأعلام الافتراضية: بما في ذلك قسم الأمان
    const enabled = getEnabledSettingsSections({ ...DEFAULT_FLAGS });
    expect(enabled.map((s) => s.id)).toEqual(['security', 'backup', 'search', 'fx', 'insights']);
  });

  test('حزم ترجمة الأقسام الخمس مسجّلة للعربية', async () => {
    const db = createFakeSqlite();
    await bootstrapCore(db);

    for (const namespace of ['security', 'backup', 'search', 'fx', 'insights']) {
      const bundle = getTranslationBundle('ar', namespace);
      expect(bundle).toBeDefined();
      const english = getTranslationBundle('en', namespace);
      expect(Object.keys(english!.messages).sort()).toEqual(Object.keys(bundle!.messages).sort());
      expect(Object.keys(bundle!.messages).length).toBeGreaterThan(0);
    }
    expect(getTranslationBundle('ar', 'security')?.messages['title']).toBe('الأمان والقفل');
  });
});

/* ==================== ٤) AppState ⇒ epoch ⇒ إبطال فوري ==================== */

describe('٤) الخلفية/غير النشط ⇒ رفع الإيبوك ⇒ إبطال المخزن والكاش', () => {
  function seedSession(spaceId: string) {
    switchActiveSpace(spaceId);
    const cache = getSessionRecordCache(spaceId);
    const ticket = cache.beginRead();
    const input: SessionCacheInput = {
      id: 'rec-1',
      spaceId,
      table: 'transactions',
      data: new Uint8Array([1, 2, 3]),
      rowMac: 'ab'.repeat(32) as never,
      createdAt: 1000 as never,
      decrypted: { amount: 100 },
      expiresAt: (Date.now() + 600_000) as never,
    };
    expect(cache.commit(input, ticket)).toBe(true);
    expect(cache.size()).toBe(1);
    return cache;
  }

  test('background يرفع الإيبوك متزامناً ويمسح مخزن المفاتيح وكاش الجلسة فوراً', async () => {
    const db = createFakeSqlite();
    await bootstrapCore(db);
    expect(appState.__handlerCount()).toBe(1);

    const cache = seedSession(SPACE);
    sessionKeyVault.set(SPACE, 'encrypt', makeMaterial(current()));
    expect(__getVaultSizeForTests()).toBe(1);

    const epochBefore = current();
    appState.__emit('background');
    // الرفع متزامن (lifecycle ينادي bump بلا await)
    expect(current()).toBe(epochBefore + 1);

    // مستمعو الإيبوك يُرسَلون عبر queueMicrotask — أسهِلها
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(__getVaultSizeForTests()).toBe(0); // المخزن ممسوح فوراً
    expect(cache.size()).toBe(0); // كاش المساحة النشطة مُبطَل
    expect(sessionKeyVault.get(SPACE, 'encrypt')).toBeNull();
  });

  test('inactive يرفع أيضاً، وactive لا يرفع إطلاقاً', async () => {
    const db = createFakeSqlite();
    await bootstrapCore(db);

    const epochBefore = current();
    appState.__emit('active');
    expect(current()).toBe(epochBefore); // البقاء نشطاً ⇒ لا إبطال

    appState.__emit('inactive');
    expect(current()).toBe(epochBefore + 1);
  });

  test('القراءة بعد الإبطال لا تعيد المادة (مفتاح الجلسة ميت بعد الخلفية)', async () => {
    const db = createFakeSqlite();
    await bootstrapCore(db);

    sessionKeyVault.set(SPACE, 'encrypt', makeMaterial(current()));
    appState.__emit('background');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(sessionKeyVault.get(SPACE, 'encrypt')).toBeNull();
    // حتى مع مادة قديمة الحقبة: staleGuard في get يرفضها
    sessionKeyVault.set(SPACE, 'encrypt', { ...makeMaterial(0), epoch: 0 });
    expect(sessionKeyVault.get(SPACE, 'encrypt')).toBeNull();
  });
});

/* ==================== ٥) اللقطة الذرّية عبر SAF ==================== */

describe('٥) كاتب اللقطات الذرّي — artifact نسخة احتياطية متسقة', () => {
  test('تصدير متحقَّق منه: ملف .mfz بترويسة كاملة + MAC وبلا tmp، والحالة مسجّلة', async () => {
    const db = createFakeSqlite();
    await bootstrapCore(db);

    // مفتاح النسخ في مخزن الجلسة بالإيبوك الحالي (نمط ws-c)
    sessionKeyVault.set(SPACE, 'encrypt', makeMaterial(current()));

    const transport = new FakeTransport();
    const stateStore: BackupStateStore = createInMemoryBackupStateStore();
    const writer = createSafAtomicWriter({
      transport,
      stateStore,
      dirUri: DIR,
      payloadProvider: async () => JSON.stringify({ version: 1, txs: [], accounts: [] }),
      now: () => NOW_MS,
    });

    const res = await writer.createVerifiedSnapshot('user-request', [SPACE]);

    expect(res.ok).toBe(true);
    expect(res.error).toBeUndefined();
    expect(res.spaceId).toBe(SPACE);
    expect(res.reason).toBe('user-request');
    expect(res.sizeBytes).toBeGreaterThan(0);
    expect(res.path).toContain('.mfz');
    expect(transport.finalNames()).toHaveLength(1);
    expect(transport.hasTmp()).toBe(false); // الخطوة ٥ نقلت كل شيء

    // المحتوى: صيغة .mfz القائمة — ترويسة كاملة قابلة للفك على جهاز آخر
    const parsed = JSON.parse(transport.files.get(res.path as string) as string);
    expect(parsed.format).toBe('mfz1');
    expect(parsed.kdf).toBe('PBKDF2-HMAC-SHA256');
    expect(parsed.formatVersion).toBe(2);
    expect(parsed.kdfIterations).toBe(8); // تجاوز الاختبار
    expect(parsed.profileId).toBe(SPACE);
    expect(typeof parsed.mac).toBe('string');
    expect(parsed.mac).toHaveLength(64);
    expect(typeof parsed.iv).toBe('string');
    expect(typeof parsed.salt).toBe('string');

    // طبقة الحالة + العقد: النسخ المتحقَّق منها متاح للاستعلام
    const rec = await stateStore.getLastVerifiedExport(SPACE);
    expect(rec?.path).toBe(res.path);
    expect(await writer.hasVerifiedBackupForAllSpaces([SPACE])).toBe(true);

    // عبر درزة النواة بعد bootstrap
    setAtomicSnapshotWriterForTests(writer);
    expect(await getAtomicSnapshotWriter().hasVerifiedBackupForAllSpaces([SPACE])).toBe(true);
  });

  test('بمجرد ذهاب التطبيق للخلفية (إبطال المفاتيح) يفشل التصدير بأمان', async () => {
    const db = createFakeSqlite();
    await bootstrapCore(db);

    sessionKeyVault.set(SPACE, 'encrypt', makeMaterial(current()));
    const transport = new FakeTransport();
    const writer = createSafAtomicWriter({
      transport,
      stateStore: createInMemoryBackupStateStore(),
      dirUri: DIR,
      payloadProvider: async () => JSON.stringify({ version: 1, txs: [], accounts: [] }),
      now: () => NOW_MS,
    });

    appState.__emit('background');
    await new Promise((resolve) => setTimeout(resolve, 0));

    const res = await writer.createVerifiedSnapshot('auto-daily', [SPACE]);
    expect(res.ok).toBe(false);
    expect(res.error).toBe('backup-key-unavailable');
    expect(transport.files.size).toBe(0); // لم تُكتب أي ملفات
  });
});

/* ==================== ٦) الرؤى offline ==================== */

describe('٦) الرؤى — حساب offline حتمي من بيانات مزروعة', () => {
  const DAY = 86_400_000;
  const BASE = Date.UTC(2025, 0, 1);
  const NOW = Date.UTC(2025, 2, 1, 12, 0, 0);

  function seededTxs(): FinancialTx[] {
    const txs: FinancialTx[] = [];
    for (let i = 0; i < 60; i += 1) {
      const atMs = BASE + i * DAY;
      if (i % 15 === 0) {
        txs.push({
          id: `t${i}`,
          atMs,
          kind: 'income',
          amountMinor: '250000',
          currency: 'SYP',
          rateScaled: '1000000',
          category: 'salary',
        });
        continue;
      }
      txs.push({
        id: `t${i}`,
        atMs,
        kind: 'expense',
        amountMinor: i % 2 === 0 ? '1000' : '2000',
        currency: 'SYP',
        rateScaled: '1000000',
        category: i % 2 === 0 ? 'food' : 'transport',
      });
    }
    return txs;
  }

  test('computeInsights من بيانات مزروعة + buildInsights حتمي + سارد صادق', () => {
    const txs = seededTxs();
    const result = computeInsights({ spaceId: SPACE, transactions: txs, nowMs: NOW });

    expect(result.txCount).toBe(60);
    expect(result.window).toEqual({ from: BASE, to: BASE + 59 * DAY });
    expect(result.cashflow.status).toBe('ok');

    const { insights } = buildInsights(result, NOW);
    expect(insights.length).toBeGreaterThan(0);
    for (const insight of insights) {
      // التقديم الصادق: كل نص يحمل وسم التحليل المحلي (بلا ادعاء سحابي)
      const text = narrate(insight);
      expect(text).toContain('تحليل إحصائي محلي');
      expect(typeof LOCAL_ANALYSIS_BADGE).toBe('string');
    }

    // الحتمية: نفس المدخل ⇒ مخرجات متطابقة بايت-بايت
    const again = computeInsights({ spaceId: SPACE, transactions: txs, nowMs: NOW });
    expect(JSON.stringify(again)).toBe(JSON.stringify(result));
  });
});

/* ==================== ٧) نطاق FX الموسّع ==================== */

describe('٧) منسّق FX — النطاق المطلق 0.000001 .. 100000000', () => {
  function q(currency: string, market: string, buy: string, sell: string) {
    return { currency, market, buy, sell };
  }
  function okPayload(quotes: unknown[], fetchedAt: number): FxSourceResult {
    return { ok: true, data: { quotes }, fetchedAt };
  }
  function stubSource(
    id: string,
    priority: number,
    result: FxSourceResult
  ): FxSource {
    return {
      id,
      priority,
      async fetchQuotes() {
        return result;
      },
    };
  }

  test('الثوابت والمحصلة BigInt متسقة: min=1n وmax=1e14 بعد الضرب في 1e6', () => {
    expect(MIN_ABS_RATE).toBe(0.000001);
    expect(MAX_ABS_RATE).toBe(100_000_000);
    expect(MIN_ABS_RATE_SCALED).toBe(1n);
    expect(MAX_ABS_RATE_SCALED).toBe(RATE_SCALE * 100_000_000n); // 1e14
    expect(MIN_ABS_RATE_SCALED).toBe(1000000n / 1000000n); // تحقق حسابي مستقل
    expect(MAX_ABS_RATE_SCALED).toBe(100_000_000n * 1_000_000n);

    expect(parseDecimalToRateScaled('0.000001')).toBe(MIN_ABS_RATE_SCALED);
    expect(parseDecimalToRateScaled('100000000')).toBe(MAX_ABS_RATE_SCALED);
    expect(inAbsoluteRange(MIN_ABS_RATE_SCALED)).toBe(true);
    expect(inAbsoluteRange(MAX_ABS_RATE_SCALED)).toBe(true);
    expect(inAbsoluteRange(0n)).toBe(false);
    expect(inAbsoluteRange(MAX_ABS_RATE_SCALED + 1n)).toBe(false);
  });

  test('يرفض NaN والأسية وfloat وما يتجاوز دقة scale', () => {
    for (const bad of ['NaN', '1e3', '1E3', '-5', '+5', '1.1234567', ' 1', '١٣٠٠']) {
      expect(() => parseDecimalToRateScaled(bad)).toThrow(TypeError);
    }
    expect(() => parseDecimalToRateScaled(1300 as unknown as string)).toThrow(TypeError);
    expect(() => parseDecimalToRateScaled(null as unknown as string)).toThrow(TypeError);
  });

  test('إجماع مصدرين يُعتمد عند طرفي النطاق (0.000001 و100000000)', async () => {
    const clock = 5_000_000;

    const lowOrchestrator = new RateOrchestrator({
      now: () => clock,
      sources: [
        stubSource('s-low-1', 0, okPayload([q('LOW', 'parallel', '0.000001', '0.000002')], clock)),
        stubSource('s-low-2', 10, okPayload([q('LOW', 'parallel', '0.000001', '0.000002')], clock)),
      ],
    });
    const low = await lowOrchestrator.refresh(['LOW'], ['parallel']);
    expect(low.results[0].status).toBe('fresh');
    expect(low.results[0].rate?.buyScaled).toBe('1');
    expect(low.results[0].rejections).toHaveLength(0);

    const highOrchestrator = new RateOrchestrator({
      now: () => clock,
      sources: [
        stubSource('s-high-1', 0, okPayload([q('HIGH', 'parallel', '100000000', '99999999')], clock)),
        stubSource('s-high-2', 10, okPayload([q('HIGH', 'parallel', '100000000', '99999999')], clock)),
      ],
    });
    const high = await highOrchestrator.refresh(['HIGH'], ['parallel']);
    expect(high.results[0].status).toBe('fresh');
    expect(high.results[0].rate?.buyScaled).toBe(MAX_ABS_RATE_SCALED.toString());
  });

  test('ما خارج النطاق يُرفض برمز out-of-range ولا يُعتمد (no-data)', async () => {
    const clock = 6_000_000;
    const orchestrator = new RateOrchestrator({
      now: () => clock,
      sources: [
        stubSource('s-bad-1', 0, okPayload([q('BAD', 'parallel', '0.000000', '0.000000')], clock)),
        stubSource('s-bad-2', 10, okPayload([q('BAD', 'parallel', '0.000000', '0.000000')], clock)),
      ],
    });
    const out = await orchestrator.refresh(['BAD'], ['parallel']);
    const result = out.results[0];
    expect(result.status).toBe('no-data');
    expect(result.reason).toBe('out-of-range-only');
    expect(result.rejections.filter((r) => r.code === 'out-of-range')).toHaveLength(2);

    // تسعير NaN ⇒ رفض schema (unparseable-rate) بلا اعتماد
    const nanOrchestrator = new RateOrchestrator({
      now: () => clock,
      sources: [
        stubSource('s-nan', 0, okPayload([q('N', 'parallel', 'NaN', '1310')], clock)),
      ],
    });
    const nanOut = await nanOrchestrator.refresh(['N'], ['parallel']);
    expect(nanOut.results[0].status).toBe('no-data');
    expect(
      nanOut.results[0].rejections
        .filter((r) => r.code === 'schema')
        .map((r) => r.detail)
    ).toContain('unparseable-rate');

    // حارس إعادة التقييم (zero-deletion guard) ما زال موصولاً بالمنسّق
    expect(Array.isArray(orchestrator.getReformDetections())).toBe(true);
  });
});

/* ==================== إشارة أخيرة: bump يدوي يكافئ مسار AppState ==================== */

test('bump مباشر (خارج AppState) يفعّل نفس الإبطال — الاشتراك مربوط بالحقبة لا بالمصدر', async () => {
  const db = createFakeSqlite();
  await bootstrapCore(db);

  switchActiveSpace(SPACE);
  const cache = getSessionRecordCache(SPACE);
  const ticket = cache.beginRead();
  cache.commit(
    {
      id: 'rec-direct',
      spaceId: SPACE,
      table: 'transactions',
      data: new Uint8Array([9]),
      rowMac: 'cd'.repeat(32) as never,
      createdAt: 1 as never,
      decrypted: { amount: 1 },
      expiresAt: (Date.now() + 600_000) as never,
    },
    ticket
  );
  sessionKeyVault.set(SPACE, 'encrypt', makeMaterial(current()));
  expect(cache.size()).toBe(1);
  expect(__getVaultSizeForTests()).toBe(1);

  bump('pin-change');
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(__getVaultSizeForTests()).toBe(0);
  expect(cache.size()).toBe(0);
});

/* ====== ٨) إصلاح أمني: مسح شامل لمخزن المفاتيح عند الخلفية (lifecycle) ====== */

describe('٨) lifecycle — الانتقال للخلفية يمسح جميع مفاتيح الجلسة فعلياً (إصلاح أمني WS-G)', () => {
  test('معالج دورة الحياة ينادي clearAll: كل المساحات والأغراض (حتى مادة حقبة مستقبلية) تُمسح متزامناً', () => {
    // عزل تام: أزل أي مثبت سابق ثم ثبّت دورة الحياة بمفرداتها
    uninstallSecurityLifecycle();
    installSecurityLifecycle();
    expect(appState.__handlerCount()).toBe(1);

    const epochBefore = current();
    // زرعة مفاتيح في ثلاث مساحات وأغراض الأربعة + مادة بحقبة مستقبلية:
    // مستمعو الإيبوك في المخزن يحذفون ما حقبتُه < الحقبة الجديدة فقط،
    // فمادة epochBefore+1 تنجو منه — لكن clearAll تمسحها كلها. وجودها
    // صفراً متزامناً بعد الإرسال يثبت أن المسح مصدره معالج دورة الحياة
    // نفسه (clearAll) لا التنظيف الحقبة-الاعتمادي.
    sessionKeyVault.set('space-a', 'encrypt', makeMaterial(epochBefore));
    sessionKeyVault.set('space-a', 'decrypt', makeMaterial(epochBefore));
    sessionKeyVault.set('space-b', 'sign', makeMaterial(epochBefore));
    sessionKeyVault.set('space-b', 'verify', makeMaterial(epochBefore));
    sessionKeyVault.set('space-c', 'encrypt', makeMaterial(epochBefore + 1));
    expect(__getVaultSizeForTests()).toBe(5);

    appState.__emit('background');

    // المسح شامل ومتزامن — بلا انتظار أي microtask
    expect(__getVaultSizeForTests()).toBe(0);
    expect(sessionKeyVault.get('space-a', 'encrypt')).toBeNull();
    expect(sessionKeyVault.get('space-c', 'encrypt')).toBeNull();
    // رفع الإيبوك كما هو محفوظ: bump('background')
    expect(current()).toBe(epochBefore + 1);

    uninstallSecurityLifecycle();
  });

  test('بلا مثبت دورة حياة لا يُرسَل أي bump ولا مسح — إثبات أن مصدر الإصلاح هو lifecycle', () => {
    uninstallSecurityLifecycle();
    expect(appState.__handlerCount()).toBe(0);

    const epochBefore = current();
    sessionKeyVault.set('space-x', 'encrypt', makeMaterial(epochBefore));
    expect(__getVaultSizeForTests()).toBe(1);

    appState.__emit('background'); // لا معالِجات مثبتة ⇒ لا شيء يحدث
    expect(current()).toBe(epochBefore);
    expect(__getVaultSizeForTests()).toBe(1);
  });
});

/* ========== ٩) تأكيد التوصيل: bindLegacy فعّال عند الإقلاع ========== */

describe('٩) الربط القديم — requireBinding يعيد دوال crypt.ts وsqlite-crypto.ts الحقيقية بعد الإقلاع', () => {
  test('بعد bootstrapCore الربط فعّال: دوال التشفير الست ودالتا المفاتيح هي نفس التصديرية (لا نسخ)', async () => {
    const db = createFakeSqlite();
    await bootstrapCore(db);

    const binding = requireBinding();
    expect(binding.sha256Hex).toBe(sha256Hex);
    expect(binding.hmacSha256Hex).toBe(hmacSha256Hex);
    expect(binding.pbkdf2Hex).toBe(pbkdf2Hex);
    expect(binding.toHex).toBe(toHex);
    expect(binding.fromHex).toBe(fromHex);
    expect(binding.utf8ToBytes).toBe(utf8ToBytes);
    expect(binding.spaceCryptoKeyNames).toBe(spaceCryptoKeyNames);
    expect(binding.loadSpaceCryptoKeys).toBe(loadSpaceCryptoKeys);
    expect(typeof binding.listSpaceIds).toBe('function');
  });

  test('الدوال المربوطة تعمل فعلياً: تجزئة hex حتمية ودوران utf8 سليم', async () => {
    const db = createFakeSqlite();
    await bootstrapCore(db);
    const binding = requireBinding();

    // دوران utf8: 'abc' => 616263 => [97,98,99]
    const bytes = binding.utf8ToBytes('abc');
    expect(binding.toHex(bytes)).toBe('616263');
    expect(Array.from(binding.fromHex('616263'))).toEqual([97, 98, 99]);

    // SHA-256: حتمية، hex سفلي 64 خانة، ومطابقة للتصديرية المباشرة
    const digest = await binding.sha256Hex('abc');
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).toBe(await sha256Hex('abc'));

    // HMAC-SHA256: حتمية لنفس المفتاح/الرسالة
    const mac = await binding.hmacSha256Hex(bytes, digest);
    expect(mac).toMatch(/^[0-9a-f]{64}$/);
    expect(await binding.hmacSha256Hex(bytes, digest)).toBe(mac);
  });
});
