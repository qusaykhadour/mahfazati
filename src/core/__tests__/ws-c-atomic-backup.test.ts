/**
 * اختبارات WS-C — الكتابة الذرّية عبر SAF + التذكير الذكي
 *
 * تغطي صراحةً:
 *  - حقن أعطال في كل خطوة من الخطوات السبع (تسلسل/كتابة tmp/إعادة قراءة وتحقق/
 *    إعادة تسمية/تحديث حالة/تقليم) — وفي كل حالة: الـ tmp حُذف، النسخ السابقة
 *    سليمة، والنتيجة ok:false مع error.
 *  - فشل HMAC عند التحقق (ملف tmp تالف/معبوث) ⇒ لا إعادة تسمية.
 *  - سحب صلاحية SAF (canWrite=false / exists=false) ⇒ تعامل آمن بلا انهيار.
 *  - mutex التصدير المتزامن لنفس المساحة ⇒ تسلسل كامل بلا corruption.
 *  - جدول قرارات التذكير الكامل (حركات ≥15، أيام ≥7، لا نسخ + سجلات،
 *    backoff 3←7←14، مرة واحدة في الجلسة، snooze).
 *  - hasVerifiedBackupForAllSpaces: true عند اكتمال النسخ المتحقَّق منها للجميع.
 *  - sessionKeyVault: مفتاح النسخ يُمسح عند bump epoch الحقيقي.
 *  - هجرة 0043 (up/down/idempotent) ومخزن الحالة فوق SQLite.
 *  - درزة atomicSnapshotWriter (حقن/افتراضي تفاؤلي-للأسفل).
 *
 * ملاحظة jest الحاسمة: لا استيراد لـ expo-file-system/expo-document-picker في
 * أي ملف يُحمَّل هنا — لذلك كل النقل عبر fake في الذاكرة يحقن في `SafTransport`.
 */

import { KeyMaterial, MigrationContext, UnixMs } from '../../core/contracts';
import { bump, current, __resetForTests } from '../../core/epoch';
import {
  __getVaultSizeForTests,
  __resetVaultForTests,
  sessionKeyVault,
} from '../../core/seams/sessionKeyVault';
import { __resetFlagsForTests, __setFlagsForTests, flags } from '../../core/flags';
import {
  __resetAtomicSnapshotWriterForTests,
  getAtomicSnapshotWriter,
  setAtomicSnapshotWriterForTests,
} from '../../core/seams/atomicSnapshotWriter';
import {
  SafTransport,
  __resetSafAtomicWriterForTests,
  __setSnapshotKdfIterationsForTests,
  createInMemoryBackupStateStore,
  createSafAtomicWriter,
  createSqliteBackupStateStore,
  type BackupStateStore,
} from '../../backup/saf/safAtomicWriter';
import {
  MS_PER_DAY,
  NUDGE_DAYS_THRESHOLD,
  NUDGE_MOVES_THRESHOLD,
  backoffDaysFor,
  decideNudge,
  emptyNudgeState,
  nextNudgeStateAfterDismissed,
  nextNudgeStateAfterShown,
  type NudgeInput,
} from '../../backup/nudge/nudgePolicy';
import { migration_0043_backup_nudges } from '../../db/migrations/0043_backup_nudges';
import { createFakeSqlite } from '../../db/__tests__/fake-sqlite';

/* ==================== ثوابت الاختبار ==================== */

const SPACE = 'space-ar-1';
const DIR = 'content://tree/primary%3AMahfazati';
/** ختم ثابت: 2026-12-10T14:37Z ⇒ الاسم mahfazati-space-ar-1-20261210-1437-XXX.mfz */
const NOW_MS = Date.UTC(2026, 11, 10, 14, 37, 0);
const STAMP = '20261210-1437';

/* ==================== النقل الوهمي في الذاكرة ==================== */

type ReadCorruption = 'none' | 'garbage' | 'tampered-mac';

/**
 * SAF transport وهمي في الذاكرة — يتتبع العمليات والاصطفاف الزمني،
 * ويحقن الأعطال في كل نقطة (كتابة/قراءة/إعادة تسمية/حذف/صلاحية).
 */
class FakeTransport implements SafTransport {
  readonly files = new Map<string, string>();
  readonly ops: string[] = [];
  removedUris: string[] = [];

  canWriteResult = true;
  failWrite = false;
  failRename = false;
  writeDelayMs = 0;
  renameDelayMs = 0;
  readCorruption: ReadCorruption = 'none';
  /** true ⇒ remove ترمي (لفشل التقليم المحقون) */
  removeGuard: ((uri: string) => boolean) | null = null;

  /** عدد العمليات المتزامنة لحظياً — إثبات الـ mutex */
  inFlight = 0;
  maxConcurrent = 0;

  private async track<T>(label: string, fn: () => Promise<T>, delayMs = 0): Promise<T> {
    this.ops.push(label);
    this.inFlight += 1;
    this.maxConcurrent = Math.max(this.maxConcurrent, this.inFlight);
    try {
      if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
      return await fn();
    } finally {
      this.inFlight -= 1;
    }
  }

  async exists(uri: string): Promise<boolean> {
    return this.track(`exists`, async () => this.files.has(uri));
  }

  async canWrite(): Promise<boolean> {
    return this.track('canWrite', async () => this.canWriteResult);
  }

  async write(uri: string, content: string): Promise<void> {
    return this.track('write', async () => {
      if (this.failWrite) throw new Error('disk-full');
      this.files.set(uri, content);
    }, this.writeDelayMs);
  }

  async read(uri: string): Promise<string | null> {
    return this.track('read', async () => {
      const raw = this.files.get(uri) ?? null;
      if (raw === null) return null;
      if (this.readCorruption === 'garbage') return '{{{ taa*f json';
      if (this.readCorruption === 'tampered-mac') {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        // عبث بحرف واحد في التوقيع: الترويسة سليمة لكن HMAC يفشل
        const mac = String(parsed.mac);
        const flipped = (mac[0] === 'a' ? 'b' : 'a') + mac.slice(1);
        parsed.mac = flipped;
        return JSON.stringify(parsed);
      }
      return raw;
    });
  }

  async rename(fromUri: string, toUri: string): Promise<void> {
    return this.track('rename', async () => {
      if (this.failRename) throw new Error('rename-denied');
      const content = this.files.get(fromUri);
      if (content === undefined) throw new Error('rename-missing-source');
      this.files.set(toUri, content);
      this.files.delete(fromUri);
    }, this.renameDelayMs);
  }

  async list(dirUri: string): Promise<string[]> {
    return this.track('list', async () =>
      [...this.files.keys()].filter((uri) => uri.startsWith(dirUri))
    );
  }

  async remove(uri: string): Promise<void> {
    return this.track('remove', async () => {
      if (this.removeGuard?.(uri)) throw new Error('remove-denied');
      this.files.delete(uri);
      this.removedUris.push(uri);
    });
  }

  /** أسماء الملفات النهائية (بلا tmp) — للقراءة في الاختبارات */
  finalNames(): string[] {
    return [...this.files.keys()]
      .filter((uri) => !uri.endsWith('.tmp'))
      .map((uri) => uri.slice(uri.lastIndexOf('/') + 1));
  }

  hasTmp(): boolean {
    return [...this.files.keys()].some((uri) => uri.endsWith('.tmp'));
  }
}

/* ==================== أدوات مساعدة ==================== */

function makeMaterial(epoch: number): KeyMaterial {
  return {
    keyId: 'backup-key',
    enc: new Uint8Array(32).fill(7),
    mac: new Uint8Array(32).fill(9),
    epoch,
  };
}

/** يزرع مفتاح نسخة في sessionKeyVault بالإيبوك الحالي */
function seedVaultKey(spaceId: string = SPACE): void {
  sessionKeyVault.set(spaceId, 'encrypt', makeMaterial(current()));
}

interface WriterBundle {
  writer: ReturnType<typeof createSafAtomicWriter>;
  transport: FakeTransport;
  stateStore: BackupStateStore;
}

function makeWriter(
  overrides: Partial<Parameters<typeof createSafAtomicWriter>[0]> = {}
): WriterBundle {
  const transport = new FakeTransport();
  const stateStore = createInMemoryBackupStateStore();
  const writer = createSafAtomicWriter({
    transport,
    stateStore,
    dirUri: DIR,
    payloadProvider: async () => JSON.stringify({ version: 1, txs: [], accounts: [] }),
    now: () => NOW_MS,
    ...overrides,
  });
  return { writer, transport, stateStore };
}

/** يزرع نسخة قديمة سليمة الشكل في النقل (لإثبات بقاء النسخ السابقة) */
function seedOldSnapshot(transport: FakeTransport, stamp: string, seq: string): string {
  const uri = `${DIR}/mahfazati-space-ar-1-${stamp}-${seq}.mfz`;
  transport.files.set(uri, '{"format":"mfz1","old":true}');
  return uri;
}

function nudgeInput(partial: Partial<NudgeInput> = {}): NudgeInput {
  return {
    ...emptyNudgeState(),
    newMovesSinceLastNudge: 0,
    daysSinceLastVerifiedExport: null,
    hasAnyVerifiedExport: false,
    hasRecords: false,
    safHealthy: true,
    shownThisSession: false,
    ...partial,
  };
}

const NOW = NOW_MS as UnixMs;

/* ==================== دورة الاختبار ==================== */

beforeEach(() => {
  __resetForTests(); // epoch حقيقي → 0
  __resetVaultForTests();
  __resetFlagsForTests();
  __resetSafAtomicWriterForTests();
  __resetAtomicSnapshotWriterForTests();
  __setSnapshotKdfIterationsForTests(8); // بعد إعادة الضبط (تمسح التجاوز)
});

/* ==================== A) المسار السعيد والخطوات السبع ==================== */

describe('A) المسار السعيد — الخطوات السبع', () => {
  test('تصدير ناجح: ok:true ومسار .mfz وحالة مسجّلة وبلا بقايا tmp', async () => {
    seedVaultKey();
    const { writer, transport, stateStore } = makeWriter();

    const res = await writer.createVerifiedSnapshot('user-request', [SPACE]);

    expect(res.ok).toBe(true);
    expect(res.error).toBeUndefined();
    expect(res.spaceId).toBe(SPACE);
    expect(res.reason).toBe('user-request');
    expect(res.createdAt).toBe(NOW);
    expect(res.sizeBytes).toBeGreaterThan(0);
    expect(res.path).toBe(`${DIR}/mahfazati-space-ar-1-${STAMP}-000.mfz`);

    // لا tmp متبقياً — الخطوة ٥ نقلت كل شيء
    expect(transport.hasTmp()).toBe(false);
    expect(transport.files.has(res.path as string)).toBe(true);

    // الخطوة ٦: lastVerifiedExportAt مسجّل للمساحة
    const rec = await stateStore.getLastVerifiedExport(SPACE);
    expect(rec).toEqual({ atMs: NOW_MS, path: res.path });

    // المحتوى بصيغة .mfz القائمة: formatVersion 2 وترويسة مطابقة
    const parsed = JSON.parse(transport.files.get(res.path as string) as string);
    expect(parsed.format).toBe('mfz1');
    expect(parsed.version).toBe(1);
    expect(parsed.kdf).toBe('PBKDF2-HMAC-SHA256');
    expect(parsed.formatVersion).toBe(2);
    expect(parsed.kdfIterations).toBe(8); // تجاوز الاختبار
    expect(parsed.rounds).toBe(8);
    expect(parsed.profileId).toBe(SPACE);
    expect(typeof parsed.mac).toBe('string');
    expect(parsed.mac).toHaveLength(64);
  });

  test('تصديران في نفس الدقيقة يأخذان seq مختلفاً (لا تعارض أسماء)', async () => {
    seedVaultKey();
    const { writer, transport } = makeWriter();

    const r1 = await writer.createVerifiedSnapshot('user-request', [SPACE]);
    const r2 = await writer.createVerifiedSnapshot('auto-daily', [SPACE]);

    expect(r1.ok && r2.ok).toBe(true);
    expect(r1.path).not.toBe(r2.path);
    expect(r1.path).toContain('-000.mfz');
    expect(r2.path).toContain('-001.mfz');
    expect(transport.finalNames()).toHaveLength(2);
  });

  test('تصدير متعدد المساحات يسجّل الحالة لكل مساحة مشمولة', async () => {
    seedVaultKey(SPACE);
    const { writer, stateStore } = makeWriter();

    const res = await writer.createVerifiedSnapshot('user-request', [SPACE, 'space-b']);

    expect(res.ok).toBe(true);
    expect(res.spaceId).toBe(`${SPACE},space-b`);
    const recA = await stateStore.getLastVerifiedExport(SPACE);
    const recB = await stateStore.getLastVerifiedExport('space-b');
    expect(recA?.path).toBe(res.path);
    expect(recB?.path).toBe(res.path);
    expect(recA?.atMs).toBe(NOW_MS);
  });
});

/* ==================== B) حقن الأعطال في كل خطوة ==================== */

describe('B) حقن الأعطال — كل خطوة تعيد ok:false بلا نصف كتابة', () => {
  test('فشل تسلسل الحمولة (خطوة ١): لا ملفات إطلاقاً', async () => {
    seedVaultKey();
    const { writer, transport } = makeWriter({
      payloadProvider: async () => {
        throw new Error('payload-broken PIN=123456 content://private');
      },
    });

    const res = await writer.createVerifiedSnapshot('user-request', [SPACE]);

    expect(res.ok).toBe(false);
    expect(res.error).toContain('serialize-failed');
    expect(res.error).toBe('serialize-failed:operation-failed');
    expect(transport.files.size).toBe(0);
    expect(transport.hasTmp()).toBe(false);
  });

  test('مفتاح نسخة غير متوفر (مفصول عن الخطوات): backup-key-unavailable', async () => {
    // لا مفتاح في sessionKeyVault
    const { writer, transport } = makeWriter();

    const res = await writer.createVerifiedSnapshot('user-request', [SPACE]);

    expect(res.ok).toBe(false);
    expect(res.error).toBe('backup-key-unavailable');
    expect(transport.ops).not.toContain('write');
  });

  test('فشل كتابة tmp (خطوة ٣): يُنظَّف المؤقت والنتيجة ok:false', async () => {
    seedVaultKey();
    const { writer, transport } = makeWriter();
    transport.failWrite = true;

    const res = await writer.createVerifiedSnapshot('user-request', [SPACE]);

    expect(res.ok).toBe(false);
    expect(res.error).toContain('write-failed');
    expect(res.error).not.toContain('disk-full');
    expect(transport.hasTmp()).toBe(false);
    // النسخ السابقة (إن وجدت) لم تلمس
    expect(transport.finalNames()).toHaveLength(0);
  });

  test('فشل إعادة القراءة/التحقق (خطوة ٤): tmp حُذف ولا إعادة تسمية', async () => {
    seedVaultKey();
    const { writer, transport } = makeWriter();
    transport.readCorruption = 'garbage';

    const res = await writer.createVerifiedSnapshot('user-request', [SPACE]);

    expect(res.ok).toBe(false);
    expect(res.error).toContain('verify-failed');
    expect(res.error).toContain('invalid-json');
    expect(transport.ops).not.toContain('rename'); // لم يصل الاستبدال أبداً
    expect(transport.hasTmp()).toBe(false);
  });

  test('فشل HMAC عند التحقق (tmp معبوث): hmac-mismatch ولا إعادة تسمية', async () => {
    seedVaultKey();
    const { writer, transport } = makeWriter();
    transport.readCorruption = 'tampered-mac';

    const res = await writer.createVerifiedSnapshot('user-request', [SPACE]);

    expect(res.ok).toBe(false);
    expect(res.error).toContain('hmac-mismatch');
    expect(transport.ops).not.toContain('rename');
    expect(transport.hasTmp()).toBe(false);
    expect(transport.finalNames()).toHaveLength(0);
  });

  test('فشل إعادة التسمية (خطوة ٥): tmp حُذف والنسخ السابقة سليمة', async () => {
    seedVaultKey();
    const { writer, transport } = makeWriter();
    const previous = seedOldSnapshot(transport, '20261209-1437', '000');
    transport.failRename = true;

    const res = await writer.createVerifiedSnapshot('user-request', [SPACE]);

    expect(res.ok).toBe(false);
    expect(res.error).toContain('rename-failed');
    expect(res.error).not.toContain('rename-denied');
    expect(transport.hasTmp()).toBe(false);
    expect(transport.files.get(previous)).toBe('{"format":"mfz1","old":true}');
  });

  test('فشل تحديث الحالة (خطوة ٦): ok:false والنسخ السابقة سليمة وبلا tmp', async () => {
    seedVaultKey();
    const transport = new FakeTransport();
    const previous = seedOldSnapshot(transport, '20261209-1437', '000');
    // مخزن حالة يرمي عند التسجيل — يعادل تعطل جداول هجرة 0043
    const failingStore: BackupStateStore = {
      ...createInMemoryBackupStateStore(),
      async setLastVerifiedExport(): Promise<void> {
        throw new Error('state-db-unavailable');
      },
    };
    const writer = createSafAtomicWriter({
      transport,
      stateStore: failingStore,
      dirUri: DIR,
      payloadProvider: async () => '{"version":1}',
      now: () => NOW_MS,
    });

    const res = await writer.createVerifiedSnapshot('user-request', [SPACE]);

    expect(res.ok).toBe(false);
    expect(res.error).toContain('state-failed');
    expect(transport.hasTmp()).toBe(false);
    expect(transport.files.get(previous)).toBe('{"format":"mfz1","old":true}');
  });

  test('فشل التقليم (خطوة ٧): ok:false لكن النسخة المتحقَّق منها باقية والمسجّلة', async () => {
    seedVaultKey();
    const { writer, transport, stateStore } = makeWriter();
    // ٨ نسخ قديمة من 2025 — كلها خارج مجموعة الإبقاء ⇒ كلها سيُحذفها التقليم
    for (let month = 1; month <= 8; month++) {
      seedOldSnapshot(transport, `2025${String(month).padStart(2, '0')}01-0000`, '000');
    }
    transport.removeGuard = (uri) => uri.includes('-2025');

    const res = await writer.createVerifiedSnapshot('user-request', [SPACE]);

    expect(res.ok).toBe(false);
    expect(res.error).toContain('prune-failed');
    expect(res.error).not.toContain('remove-denied');
    // الخطوة ٦ نجحت قبل التقليم: الحالة مسجّلة والملف الجديد موجود
    // (res.path غير معرَّف عند ok:false — المسار الصحيح في السجل)
    const rec = await stateStore.getLastVerifiedExport(SPACE);
    expect(rec).not.toBeNull();
    expect(rec?.path).toContain(`mahfazati-space-ar-1-${STAMP}-`);
    expect(transport.files.has(rec?.path as string)).toBe(true);
  });

  test('تقليم ناجح: آخر ٥ نسخ + أحدث نسخة شهرية لآخر ٦ أشهر', async () => {
    seedVaultKey();
    const { writer, transport } = makeWriter();
    // نسخ قديمة: حزيران (٢)، آب (١)، تشرين الأول (١)، تشرين الثاني (٢)، كانتون الأول 2025 (١)
    seedOldSnapshot(transport, '20260601-0000', '000');
    seedOldSnapshot(transport, '20260615-0000', '000');
    seedOldSnapshot(transport, '20260801-0000', '000');
    seedOldSnapshot(transport, '20261001-0000', '000');
    seedOldSnapshot(transport, '20261101-0000', '000');
    seedOldSnapshot(transport, '20261120-0000', '000');
    seedOldSnapshot(transport, '20251201-0000', '000');

    const res = await writer.createVerifiedSnapshot('user-request', [SPACE]);
    expect(res.ok).toBe(true);

    const finals = new Set(transport.finalNames());
    const newName = (res.path as string).slice((res.path as string).lastIndexOf('/') + 1);

    // النسخة الجديدة محفوظة دائماً (الأحدث)
    expect(finals.has(newName)).toBe(true);
    // النسخ الشهرية: نافذة 2026-07..2026-12 ⇒ أبوت/تشرين الأول/تشرين الثاني باقية
    expect(finals.has('mahfazati-space-ar-1-20260801-0000-000.mfz')).toBe(true);
    expect(finals.has('mahfazati-space-ar-1-20261001-0000-000.mfz')).toBe(true);
    expect(finals.has('mahfazati-space-ar-1-20261120-0000-000.mfz')).toBe(true);
    // آخر ٥: الجديدة + 20261120 + 20261101 + 20261001 + 20260801
    expect(finals.has('mahfazati-space-ar-1-20261101-0000-000.mfz')).toBe(true);
    // خارج سقف الخمسة وخارج النافذة الشهرية ⇒ حُذفت
    expect(finals.has('mahfazati-space-ar-1-20260615-0000-000.mfz')).toBe(false);
    expect(finals.has('mahfazati-space-ar-1-20260601-0000-000.mfz')).toBe(false);
    expect(finals.has('mahfazati-space-ar-1-20251201-0000-000.mfz')).toBe(false);
    expect(finals.size).toBe(5);
  });
});

/* ==================== C) سحب صلاحية SAF ==================== */

describe('C) سحب صلاحية SAF — تعامل آمن بلا انهيار', () => {
  test('canWrite=false ⇒ saf-not-writable ولا كتابة', async () => {
    seedVaultKey();
    const { writer, transport } = makeWriter();
    transport.canWriteResult = false;

    const res = await writer.createVerifiedSnapshot('user-request', [SPACE]);

    expect(res.ok).toBe(false);
    expect(res.error).toBe('saf-not-writable');
    expect(transport.ops).not.toContain('write');
  });

  test('سحب الصلاحية بعد تصدير ناجح: التصدير التالي يفشل بأمان والنسخة السابقة سليمة', async () => {
    seedVaultKey();
    const { writer, transport } = makeWriter();

    const first = await writer.createVerifiedSnapshot('user-request', [SPACE]);
    expect(first.ok).toBe(true);

    // المستخدم سحب التصريح من إعدادات النظام
    transport.canWriteResult = false;

    const second = await writer.createVerifiedSnapshot('auto-daily', [SPACE]);
    expect(second.ok).toBe(false);
    expect(second.error).toBe('saf-not-writable');
    expect(transport.files.has(first.path as string)).toBe(true);
  });

  test('مجلد بلا تصريح ⇒ saf-dir-unavailable', async () => {
    seedVaultKey();
    const { writer } = makeWriter({ dirUri: null });

    const res = await writer.createVerifiedSnapshot('user-request', [SPACE]);

    expect(res.ok).toBe(false);
    expect(res.error).toBe('saf-dir-unavailable');
  });

  test('exists=false بعد حذف الملف ⇒ لا تحقق متوفّر', async () => {
    seedVaultKey();
    const { writer, transport, stateStore } = makeWriter();

    const res = await writer.createVerifiedSnapshot('user-request', [SPACE]);
    expect(res.ok).toBe(true);
    expect(await writer.hasVerifiedBackupForAllSpaces([SPACE])).toBe(true);

    // حُذف الملف من القرص (exists ستكذب على السجل)
    transport.files.delete(res.path as string);

    expect(await writer.hasVerifiedBackupForAllSpaces([SPACE])).toBe(false);
    void stateStore;
  });
});

/* ==================== D) Mutex التصدير المتزامن ==================== */

describe('D) Mutex — تصديران متوازيان لنفس المساحة يتسلسلان', () => {
  test('أمران متوازيان: تسلسل كامل، ملفان نهائيان سليمَان، maxConcurrent=1', async () => {
    seedVaultKey();
    const { writer, transport } = makeWriter();
    transport.writeDelayMs = 15;
    transport.renameDelayMs = 5;

    const [r1, r2] = await Promise.all([
      writer.createVerifiedSnapshot('user-request', [SPACE]),
      writer.createVerifiedSnapshot('auto-daily', [SPACE]),
    ]);

    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    // اسمان نهائيان مختلفان (seq متتالٍ في نفس الدقيقة)
    expect(r1.path).not.toBe(r2.path);

    // لا تزامن إطلاقاً على عمليات النقل
    expect(transport.maxConcurrent).toBe(1);

    // الترتيب: كتابة١ ← تحقق١ ← إعادة تسمية١ ← كتابة٢ …
    const ops = transport.ops;
    const firstWrite = ops.indexOf('write');
    const firstRename = ops.indexOf('rename');
    const secondWrite = ops.indexOf('write', firstWrite + 1);
    expect(firstWrite).toBeGreaterThanOrEqual(0);
    expect(firstRename).toBeGreaterThan(firstWrite);
    expect(secondWrite).toBeGreaterThan(firstRename);

    // الملفان النهائيان سليمَان شكلاً (لا corruption/تداخل)
    for (const path of [r1.path as string, r2.path as string]) {
      const text = transport.files.get(path);
      expect(text).toBeTruthy();
      const parsed = JSON.parse(text as string);
      expect(parsed.formatVersion).toBe(2);
      expect(parsed.mac).toHaveLength(64);
    }
  });

  test('مساحتان مختلفتان متوازيتان: لا deadlock وكلتاهما تنجحان', async () => {
    seedVaultKey(SPACE);
    seedVaultKey('space-b');
    const { writer, transport } = makeWriter();
    transport.writeDelayMs = 5;

    const [r1, r2] = await Promise.all([
      writer.createVerifiedSnapshot('user-request', [SPACE]),
      writer.createVerifiedSnapshot('user-request', ['space-b']),
    ]);

    expect(r1.ok && r2.ok).toBe(true);
    expect(r1.path).not.toBe(r2.path);
  });
});

/* ==================== E) جدول قرارات التذكير (دالة نقية) ==================== */

describe('E) decideNudge — الجدول الكامل (نقي وحتمي)', () => {
  test('حركات جديدة ≥ 15 ⇒ show مع moves-threshold', () => {
    const d = decideNudge(
      nudgeInput({
        newMovesSinceLastNudge: NUDGE_MOVES_THRESHOLD,
        hasAnyVerifiedExport: true,
        daysSinceLastVerifiedExport: 1,
        hasRecords: true,
      }),
      NOW
    );
    expect(d.show).toBe(true);
    expect(d.reason).toBe('moves-threshold');
  });

  test('حركات = 14 ⇒ not-due', () => {
    const d = decideNudge(
      nudgeInput({
        newMovesSinceLastNudge: NUDGE_MOVES_THRESHOLD - 1,
        hasAnyVerifiedExport: true,
        daysSinceLastVerifiedExport: 1,
        hasRecords: true,
      }),
      NOW
    );
    expect(d.show).toBe(false);
    expect(d.reason).toBe('not-due');
  });

  test('أيام ≥ 7 منذ آخر تصدير متحقَّق منه ⇒ days-threshold', () => {
    const d = decideNudge(
      nudgeInput({
        daysSinceLastVerifiedExport: NUDGE_DAYS_THRESHOLD,
        hasAnyVerifiedExport: true,
      }),
      NOW
    );
    expect(d.show).toBe(true);
    expect(d.reason).toBe('days-threshold');
  });

  test('أيام = 6 ⇒ not-due', () => {
    const d = decideNudge(
      nudgeInput({
        daysSinceLastVerifiedExport: NUDGE_DAYS_THRESHOLD - 1,
        hasAnyVerifiedExport: true,
      }),
      NOW
    );
    expect(d.show).toBe(false);
    expect(d.reason).toBe('not-due');
  });

  test('لا نسخ + سجلات موجودة ⇒ no-backup-with-records (ولو بلا حركات/أيام)', () => {
    const d = decideNudge(nudgeInput({ hasRecords: true }), NOW);
    expect(d.show).toBe(true);
    expect(d.reason).toBe('no-backup-with-records');
  });

  test('لا نسخ + لا سجلات ⇒ not-due (لا شيء يُحمى)', () => {
    const d = decideNudge(nudgeInput({ hasRecords: false }), NOW);
    expect(d.show).toBe(false);
    expect(d.reason).toBe('not-due');
  });

  test('الأولوية: لا-نسخ-مع-سجلات يتقدم على عتبات الأيام/الحركات', () => {
    const d = decideNudge(
      nudgeInput({
        hasRecords: true,
        daysSinceLastVerifiedExport: 30,
        newMovesSinceLastNudge: 100,
      }),
      NOW
    );
    expect(d.show).toBe(true);
    expect(d.reason).toBe('no-backup-with-records');
  });

  test('snoozedUntil في المستقبل ⇒ snoozed حتى لو انفجرت كل التريغرات', () => {
    const d = decideNudge(
      nudgeInput({
        snoozedUntil: (NOW_MS + MS_PER_DAY) as UnixMs,
        hasRecords: true,
        newMovesSinceLastNudge: 99,
      }),
      NOW
    );
    expect(d.show).toBe(false);
    expect(d.reason).toBe('snoozed');
  });

  test('snoozedUntil منتهٍ ⇒ يعود الفحص للتريغرات', () => {
    const d = decideNudge(
      nudgeInput({
        snoozedUntil: (NOW_MS - 1) as UnixMs,
        hasRecords: true,
      }),
      NOW
    );
    expect(d.show).toBe(true);
    expect(d.reason).toBe('no-backup-with-records');
  });

  test('مرة واحدة في الجلسة: shownThisSession ⇒ لا إظهار ثانٍ', () => {
    const d = decideNudge(
      nudgeInput({ shownThisSession: true, hasRecords: true, newMovesSinceLastNudge: 99 }),
      NOW
    );
    expect(d.show).toBe(false);
    expect(d.reason).toBe('shown-this-session');
  });

  test(' SAF غير سليم ⇒ saf-unavailable (تذكير قابل للتنفيذ لا يُعرض)', () => {
    const d = decideNudge(
      nudgeInput({ safHealthy: false, hasRecords: true, newMovesSinceLastNudge: 99 }),
      NOW
    );
    expect(d.show).toBe(false);
    expect(d.reason).toBe('saf-unavailable');
  });

  test('ترتيب البوابات: snooze يتقدم على الجلسة وSAF', () => {
    const d = decideNudge(
      nudgeInput({
        snoozedUntil: (NOW_MS + MS_PER_DAY) as UnixMs,
        shownThisSession: true,
        safHealthy: false,
      }),
      NOW
    );
    expect(d.reason).toBe('snoozed');
  });

  describe('backoff التصاعدي 3 ← 7 ← 14', () => {
    test('جدول backoffDaysFor: 0→0، 1→3، 2→7، 3→14، وسقف 14', () => {
      expect(backoffDaysFor(0)).toBe(0);
      expect(backoffDaysFor(1)).toBe(3);
      expect(backoffDaysFor(2)).toBe(7);
      expect(backoffDaysFor(3)).toBe(14);
      expect(backoffDaysFor(9)).toBe(14);
    });

    test('تجاهل واحد: آخر إظهار قبل يومين ⇒ backoff، وقبل 3 أيام ⇒ show', () => {
      const suppressed = decideNudge(
        nudgeInput({
          lastShownAt: (NOW_MS - 2 * MS_PER_DAY) as UnixMs,
          dismissCount: 1,
          newMovesSinceLastNudge: 99,
        }),
        NOW
      );
      expect(suppressed.show).toBe(false);
      expect(suppressed.reason).toBe('backoff');

      const shown = decideNudge(
        nudgeInput({
          lastShownAt: (NOW_MS - 3 * MS_PER_DAY) as UnixMs,
          dismissCount: 1,
          newMovesSinceLastNudge: 99,
        }),
        NOW
      );
      expect(shown.show).toBe(true);
    });

    test('تجاهلان: الحاجز 7 أيام', () => {
      const suppressed = decideNudge(
        nudgeInput({
          lastShownAt: (NOW_MS - 6 * MS_PER_DAY) as UnixMs,
          dismissCount: 2,
          newMovesSinceLastNudge: 99,
        }),
        NOW
      );
      expect(suppressed.reason).toBe('backoff');

      const shown = decideNudge(
        nudgeInput({
          lastShownAt: (NOW_MS - 7 * MS_PER_DAY) as UnixMs,
          dismissCount: 2,
          newMovesSinceLastNudge: 99,
        }),
        NOW
      );
      expect(shown.show).toBe(true);
    });

    test('ثلاث تجاهلات فأكثر: الحاجز 14 يوماً (سقف لا يُتجاوز)', () => {
      for (const dismissCount of [3, 8]) {
        const suppressed = decideNudge(
          nudgeInput({
            lastShownAt: (NOW_MS - 13 * MS_PER_DAY) as UnixMs,
            dismissCount,
            newMovesSinceLastNudge: 99,
          }),
          NOW
        );
        expect(suppressed.reason).toBe('backoff');

        const shown = decideNudge(
          nudgeInput({
            lastShownAt: (NOW_MS - 14 * MS_PER_DAY) as UnixMs,
            dismissCount,
            newMovesSinceLastNudge: 99,
          }),
          NOW
        );
        expect(shown.show).toBe(true);
      }
    });

    test('بلا تجاهلات: لا backoff حتى لو ظهر سابقاً', () => {
      const d = decideNudge(
        nudgeInput({
          lastShownAt: (NOW_MS - MS_PER_DAY) as UnixMs,
          dismissCount: 0,
          newMovesSinceLastNudge: 99,
        }),
        NOW
      );
      expect(d.show).toBe(true);
      expect(d.reason).toBe('moves-threshold');
    });

    test('nextBackoffDays المبلَّغ: 3 ثم 7 ثم 14', () => {
      expect(decideNudge(nudgeInput({ hasRecords: true }), NOW).nextBackoffDays).toBe(3);
      expect(
        decideNudge(nudgeInput({ hasRecords: true, dismissCount: 1 }), NOW).nextBackoffDays
      ).toBe(7);
      expect(
        decideNudge(nudgeInput({ hasRecords: true, dismissCount: 2 }), NOW).nextBackoffDays
      ).toBe(14);
    });
  });

  test('حتمية: نفس المدخل ⇒ نفس المخرج حرفياً', () => {
    const input = nudgeInput({ hasRecords: true, newMovesSinceLastNudge: 20 });
    expect(decideNudge(input, NOW)).toEqual(decideNudge(input, NOW));
  });

  test('انتقالات الحالة النقية: shown/dismissed', () => {
    const shown = nextNudgeStateAfterShown(emptyNudgeState(), NOW);
    expect(shown.lastShownAt).toBe(NOW);
    expect(shown.dismissCount).toBe(0);

    const dismissed = nextNudgeStateAfterDismissed(shown, NOW);
    expect(dismissed.dismissCount).toBe(1);
    expect(dismissed.lastShownAt).toBe(NOW);
  });
});

/* ==================== F) لصيق التذكير فوق الحالة/النقل ==================== */

describe('F) evaluateNudge/markNudge* — الربط بالحالة وصحة SAF', () => {
  test('سجل قبل 8 أيام ⇒ days-threshold', async () => {
    const { writer, stateStore } = makeWriter();
    await stateStore.setLastVerifiedExport(SPACE, {
      atMs: NOW_MS - 8 * MS_PER_DAY,
      path: `${DIR}old.mfz`,
    });

    const d = await writer.evaluateNudge({
      spaceId: SPACE,
      newMovesSinceLastNudge: 0,
      hasRecords: true,
      now: NOW_MS,
    });

    expect(d.show).toBe(true);
    expect(d.reason).toBe('days-threshold');
  });

  test('canWrite=false ⇒ saf-unavailable', async () => {
    const { writer, transport } = makeWriter();
    transport.canWriteResult = false;

    const d = await writer.evaluateNudge({
      spaceId: SPACE,
      newMovesSinceLastNudge: 99,
      hasRecords: true,
      now: NOW_MS,
    });

    expect(d.show).toBe(false);
    expect(d.reason).toBe('saf-unavailable');
  });

  test('دورة كاملة: show ← dismiss ← backoff يومين ← show بعد 3', async () => {
    const { writer } = makeWriter();

    const first = await writer.evaluateNudge({
      spaceId: SPACE,
      newMovesSinceLastNudge: 99,
      hasRecords: true,
      now: NOW_MS,
    });
    expect(first.show).toBe(true);

    await writer.markNudgeShown(SPACE, NOW_MS);
    await writer.markNudgeDismissed(SPACE, NOW_MS);

    const state = await writer.getNudgeState(SPACE);
    expect(state?.dismissCount).toBe(1);
    expect(state?.lastShownAt).toBe(NOW_MS);

    const tooSoon = await writer.evaluateNudge({
      spaceId: SPACE,
      newMovesSinceLastNudge: 99,
      hasRecords: true,
      now: NOW_MS + 2 * MS_PER_DAY,
    });
    expect(tooSoon.reason).toBe('backoff');

    const afterBackoff = await writer.evaluateNudge({
      spaceId: SPACE,
      newMovesSinceLastNudge: 99,
      hasRecords: true,
      now: NOW_MS + 3 * MS_PER_DAY,
    });
    expect(afterBackoff.show).toBe(true);
  });

  test('markNudgeSnoozed ⇒ القرار snoozed حتى نهاية السكون', async () => {
    const { writer } = makeWriter();
    await writer.markNudgeSnoozed(SPACE, (NOW_MS + MS_PER_DAY) as UnixMs, NOW_MS);

    const d = await writer.evaluateNudge({
      spaceId: SPACE,
      newMovesSinceLastNudge: 99,
      hasRecords: true,
      now: NOW_MS,
    });
    expect(d.reason).toBe('snoozed');
  });
});

/* ==================== G) hasVerifiedBackupForAllSpaces ==================== */

describe('G) hasVerifiedBackupForAllSpaces', () => {
  test('true عند وجود نسخ متحقَّق منها لكل المساحات', async () => {
    seedVaultKey(SPACE);
    seedVaultKey('space-b');
    const { writer, transport } = makeWriter();

    await writer.createVerifiedSnapshot('user-request', [SPACE]);
    await writer.createVerifiedSnapshot('user-request', ['space-b']);

    expect(await writer.hasVerifiedBackupForAllSpaces([SPACE, 'space-b'])).toBe(true);
    expect(transport.finalNames().length).toBeGreaterThanOrEqual(2);
  });

  test('false عند نقص أي مساحة', async () => {
    seedVaultKey(SPACE);
    const { writer } = makeWriter();

    await writer.createVerifiedSnapshot('user-request', [SPACE]);

    expect(await writer.hasVerifiedBackupForAllSpaces([SPACE, 'space-b'])).toBe(false);
    expect(await writer.hasVerifiedBackupForAllSpaces(['space-b'])).toBe(false);
  });

  test('false عند غياب أي سجل أو حذف الملف', async () => {
    const { writer, transport, stateStore } = makeWriter();

    // بلا أي تصدير
    expect(await writer.hasVerifiedBackupForAllSpaces([SPACE])).toBe(false);

    // سجل موجود والملف محذوف من القرص
    await stateStore.setLastVerifiedExport(SPACE, { atMs: NOW_MS, path: `${DIR}ghost.mfz` });
    expect(await writer.hasVerifiedBackupForAllSpaces([SPACE])).toBe(false);
    expect(transport.files.has(`${DIR}ghost.mfz`)).toBe(false);
  });

  test('قائمة فارغة ⇒ true (تحقق فارغاً صحيح)', async () => {
    const { writer } = makeWriter();
    expect(await writer.hasVerifiedBackupForAllSpaces([])).toBe(true);
  });
});

/* ==================== H) sessionKeyVault + UnlockEpoch ==================== */

describe('H) مفتاح النسخ يُمسح عند bump epoch الحقيقي', () => {
  test('bump ⇒ المادة تبطل فوراً ويُفرَغ المخزن', async () => {
    seedVaultKey();
    expect(sessionKeyVault.get(SPACE, 'encrypt')).not.toBeNull();
    expect(__getVaultSizeForTests()).toBe(1);

    bump('lock');

    // staleGuard يبطلها فوراً (حتى قبل microtask الإشعار)
    expect(sessionKeyVault.get(SPACE, 'encrypt')).toBeNull();

    // الاشتراك يفرغ المخزن بعد الإشعار
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(__getVaultSizeForTests()).toBe(0);
  });

  test('تصدير بعد القفل ⇒ backup-key-unavailable بلا لمس القرص', async () => {
    seedVaultKey();
    const { writer, transport } = makeWriter();

    const before = await writer.createVerifiedSnapshot('user-request', [SPACE]);
    expect(before.ok).toBe(true);

    bump('background'); // التطبيق ذهب للخلفية ⇒ مسحت المفاتيح

    const after = await writer.createVerifiedSnapshot('auto-daily', [SPACE]);
    expect(after.ok).toBe(false);
    expect(after.error).toBe('backup-key-unavailable');
    // لم تُكتب أي ملفات جديدة بعد القفل
    expect(transport.finalNames()).toHaveLength(1);
  });
});

/* ==================== I) هجرة 0043 + مخزن SQLite ==================== */

describe('I) هجرة 0043_backup_nudges', () => {
  function migrationCtx(fake: ReturnType<typeof createFakeSqlite>): MigrationContext {
    return {
      spaceId: 'space-ar-1',
      fromVersion: 42,
      toVersion: 43,
      dryRun: false,
      now: () => NOW_MS,
      db: fake,
    } as unknown as MigrationContext;
  }

  test('up ينشئ جدولي التذكير والتصدير المتحقَّق', async () => {
    const fake = createFakeSqlite();
    await migration_0043_backup_nudges.up(migrationCtx(fake));

    const creates = fake.statements.filter((s) => s.startsWith('CREATE TABLE'));
    expect(creates.some((s) => s.includes('_backup_nudge_state'))).toBe(true);
    expect(creates.some((s) => s.includes('_backup_verified_exports'))).toBe(true);
    expect(creates.every((s) => s.includes('IF NOT EXISTS'))).toBe(true);
  });

  test('up مكررآمن (idempotent)', async () => {
    const fake = createFakeSqlite();
    await migration_0043_backup_nudges.up(migrationCtx(fake));
    await expect(
      migration_0043_backup_nudges.up(migrationCtx(fake))
    ).resolves.not.toThrow();
  });

  test('down يهرم جدولي WS-C فقط', async () => {
    const fake = createFakeSqlite();
    await migration_0043_backup_nudges.up(migrationCtx(fake));
    await migration_0043_backup_nudges.down?.(migrationCtx(fake));

    const drops = fake.statements.filter((s) => s.startsWith('DROP TABLE'));
    expect(drops.some((s) => s.includes('_backup_nudge_state'))).toBe(true);
    expect(drops.some((s) => s.includes('_backup_verified_exports'))).toBe(true);
  });

  test('مخزن الحالة فوق SQLite: ذهاب وعودة لآخر تصدير متحقَّق منه', async () => {
    const fake = createFakeSqlite();
    const store = createSqliteBackupStateStore(fake);

    await store.setLastVerifiedExport(SPACE, { atMs: NOW_MS, path: `${DIR}a.mfz` });
    const rec = await store.getLastVerifiedExport(SPACE);
    expect(rec).toEqual({ atMs: NOW_MS, path: `${DIR}a.mfz` });

    await expect(store.getLastVerifiedExport('space-unknown')).resolves.toBeNull();
  });

  test('مخزن الحالة فوق SQLite: ذهاب وعودة لحالة التذكير', async () => {
    const fake = createFakeSqlite();
    const store = createSqliteBackupStateStore(fake);

    await store.setNudgeState(SPACE, {
      lastShownAt: (NOW_MS - 5 * MS_PER_DAY) as UnixMs,
      dismissCount: 2,
      snoozedUntil: null,
    });
    const state = await store.getNudgeState(SPACE);
    expect(state).toEqual({
      lastShownAt: (NOW_MS - 5 * MS_PER_DAY) as UnixMs,
      dismissCount: 2,
      snoozedUntil: null,
    });
  });
});

/* ==================== J) درزة atomicSnapshotWriter ==================== */

describe('J) درزة getAtomicSnapshotWriter', () => {
  test('الحقن للاختبارات يمر عبره حرفياً', async () => {
    const stub = {
      createVerifiedSnapshot: jest.fn(async () => ({
        ok: true,
        spaceId: SPACE,
        reason: 'test' as const,
        createdAt: NOW,
        sizeBytes: 1,
      })),
      hasVerifiedBackupForAllSpaces: jest.fn(async () => true),
    };
    setAtomicSnapshotWriterForTests(stub);

    const writer = getAtomicSnapshotWriter();
    expect(writer).toBe(stub as unknown as typeof writer);
    await writer.createVerifiedSnapshot('test', [SPACE]);
    expect(stub.createVerifiedSnapshot).toHaveBeenCalledTimes(1);
    expect(await writer.hasVerifiedBackupForAllSpaces([SPACE])).toBe(true);
  });

  test('الافتراضي بعد إعادة الضبط: ok:false نظيفة بلا انهيار (لا نقل في jest)', async () => {
    __resetAtomicSnapshotWriterForTests();

    const writer = getAtomicSnapshotWriter();
    const res = await writer.createVerifiedSnapshot('user-request', [SPACE]);

    expect(res.ok).toBe(false);
    expect(typeof res.error).toBe('string');
    expect(res.error!.length).toBeGreaterThan(0);
  });

  test('الافتراضي: hasVerifiedBackupForAllSpaces ⇒ false (لا نسخ مسجّلة)', async () => {
    __resetAtomicSnapshotWriterForTests();
    expect(await getAtomicSnapshotWriter().hasVerifiedBackupForAllSpaces([SPACE])).toBe(false);
  });
});

/* ==================== K) العلم backupNudgeV1 ==================== */

describe('K) علم backupNudgeV1', () => {
  test('مفعّل افتراضياً (WS-G) وتتجاوزه دالة الاختبار', () => {
    expect(flags.backupNudgeV1).toBe(true);
    __setFlagsForTests({ backupNudgeV1: false });
    expect(flags.backupNudgeV1).toBe(false);
    __resetFlagsForTests();
    expect(flags.backupNudgeV1).toBe(true);
  });
});
