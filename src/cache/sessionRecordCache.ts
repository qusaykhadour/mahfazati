/**
 * كاش الجلسات المقيد بالحقبة (UnlockEpoch) — WS-D
 *
 * تخزين **في الذاكرة فقط**: singleton مع LRU بسقف 5000 سجل أو ~8MB (أيهما أدنى)
 * وتحميل كسول (lazy) لكل `spaceId`. ممنوع منعاً باتاً لمس `AsyncStorage` أو
 * `SQLite` أو أي تخزين دائم — لا استيراد لهما في هذا الملف إطلاقاً.
 *
 * حارس سباق Epoch:
 *  - عند بدء القراءة/فك التشفير يلتقط المستدعي تذكرة عبر `beginRead()`.
 *  - قبل الكتابة في الكاش (`commit`) يُتحقق أن الحقبة لم تتغيّر؛ إن تغيّرت
 *    (قفل/خلفية) تُرفض الكتابة — منعاً لتسرب بيانات مفكوكة التشفير بعد القفل.
 *  - مصدر الحقبة: حقن دالة `getEpoch` (خيار الإنشاء)، والافتراضي يستورد
 *    `current` من `src/core/epoch` (ملف موجود — لا تعديل فيه).
 *
 * إبطال متزامن (Synchronous Invalidation) بلا `await`:
 *  - تغيّر `UnlockEpoch`: `guardEpoch()` يُفرغ الكاش مزامنةً عند أول عملية
 *    تكتشف التغيّر، أو يستدعيه معالج القفل/الخلفية مباشرة.
 *  - تبديل المساحة: `switchActiveSpace()` يمسح نسخة المساحة السابقة مزامنةً.
 *  - الكتابة (write-through): المستدعي يكتب في SQLite أولاً بنجاح، ثم
 *    `commit()` يحدّث/يبطل الكاش مزامنةً — الكاش لا يكتب DB بنفسه أبداً.
 */

import { CachedRecord, UnixMs } from '../core/contracts';
import { current as currentEpochDefault } from '../core/epoch';
import { InvertedIndex } from '../search/invertedIndex';
import { buildSearchBlob } from '../search/arabicNormalizer';

/** السقف الافتراضي لعدد السجلات في نسخة المساحة الواحدة */
export const SESSION_CACHE_MAX_ENTRIES = 5000;
/** السقف الافتراضي للحجم التقريبي بالبايت (~8MB) — أيهما أدنى يُطبَّق */
export const SESSION_CACHE_MAX_BYTES = 8 * 1024 * 1024;

/** إعدادات اختيارية للاختبار أو التخصيص */
export interface SessionRecordCacheOptions {
  /** مصدر حقبة القفل — الافتراضي `current()` من core/epoch */
  getEpoch?: () => number;
  maxEntries?: number;
  maxBytes?: number;
  /** ساعة الحقن (للاختبارات) — الافتراضي Date.now */
  now?: () => number;
}

/** سجل كاش مع blob البحث المطبّع مسبقاً + الحقبة التي بُني عندها */
export interface SessionCacheEntry extends CachedRecord {
  searchBlob: string;
  epoch: number;
}

/** نوع الإدخال المقبول في `commit`/الدرز: CachedRecord مع blob اختياري */
export type SessionCacheInput = CachedRecord & { searchBlob?: string };

/**
 * تقدير حجم المدخل بالبايت (تقريبي ثابت التكلفة، UCS-2 = بايتان/char).
 * الغلاف 96 بايتاً يغطي Map/Set/رؤوس الكائنات تقريباً.
 */
export function estimateEntryBytes(entry: SessionCacheInput): number {
  let size = 96;
  size += entry.id.length * 2;
  size += entry.spaceId.length * 2;
  size += entry.table.length * 2;
  size += (entry.searchBlob ?? '').length * 2;
  size += entry.data?.byteLength ?? 0;
  try {
    const serialized = JSON.stringify(entry.decrypted);
    size += serialized === undefined ? 0 : serialized.length * 2;
  } catch {
    // كائن دائري/غير قابل للتسلسل — تقدير تحفظي
    size += 512;
  }
  return size;
}

export class SessionRecordCache {
  readonly spaceId: string;

  private readonly getEpoch: () => number;
  private readonly maxEntries: number;
  private readonly maxBytes: number;
  private readonly now: () => number;

  /** Map يحفظ ترتيب الإدخال/اللمس — أول مفتاح هو الأقدم (أساس طرد LRU) */
  private readonly entries = new Map<string, SessionCacheEntry>();
  private readonly index = new InvertedIndex();
  private estimatedBytes = 0;
  /** الحقبة التي ارتبط بها الكاش — أي انحراف ⇒ إبطال متزامن كامل */
  private epochBound: number;

  constructor(spaceId: string, options: SessionRecordCacheOptions = {}) {
    this.spaceId = spaceId;
    this.getEpoch = options.getEpoch ?? currentEpochDefault;
    this.maxEntries = options.maxEntries ?? SESSION_CACHE_MAX_ENTRIES;
    this.maxBytes = options.maxBytes ?? SESSION_CACHE_MAX_BYTES;
    this.now = options.now ?? (() => Date.now());
    this.epochBound = this.getEpoch();
  }

  /** عدد المدخلات الحية (بلا آثار جانبية) */
  size(): number {
    return this.entries.size;
  }

  /**
   * يلتقط تذكرة الحقبة عند **بدء** القراءة/فك التشفير.
   * تُمرر لاحقاً إلى `commit`؛ إن تغيّرت الحقبة بينهما تُرفض الكتابة.
   */
  beginRead(): number {
    this.guardEpoch();
    return this.getEpoch();
  }

  /**
   * إبطال متزامن عند تغيّر الحقبة (قفل/خلفية/تغيير PIN).
   * يُستدعى من كل عملية ومن معالجات القفل مباشرة — بلا `await`.
   * @returns true إذا تغيّرت الحقبة وتم المسح.
   */
  guardEpoch(): boolean {
    const epoch = this.getEpoch();
    if (epoch === this.epochBound) return false;
    this.clear();
    this.epochBound = epoch;
    return true;
  }

  /**
   * قراءة مزامنة: تُرجع المدخل إن كان حياً وغير منتهٍ ومطابقاً للحقبة.
   * اللمس ينقل المدخل إلى نهاية ترتيب LRU.
   */
  get(key: string): SessionCacheEntry | null {
    this.guardEpoch();
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= (this.now() as UnixMs)) {
      this.invalidateRecord(key);
      return null;
    }
    // LRU touch: حذف + إعادة إدراج تنقله لآخر الترتيب
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry;
  }

  /**
   * write-through update بعد نجاح الكتابة في SQLite (عبر المستدعي).
   * حارس السباق: إن اختلفت التذكرة عن الحقبة الحالية ⇒ تُرفض الكتابة
   * (لا تُحفظ أي بيانات مفكوكة بعد تغيّر الحقبة) وتُرجع false.
   *
   * `key` مفتاح التخزين/البحث (افتراضياً `input.id`)؛ تستعمله الدرزة
   * بمفتاح الاستعلام المطبّع لربط `NormalizedQuery` بالمدخل.
   */
  commit(input: SessionCacheInput, ticket: number, key: string = input.id): boolean {
    this.guardEpoch();
    if (ticket !== this.getEpoch()) return false; // سباق epoch ⇒ رفض الكتابة
    const searchBlob =
      input.searchBlob ?? buildSearchBlob(JSON.stringify(input.decrypted ?? ''));
    const previous = this.entries.get(key);
    if (previous) this.subtractBytes(previous);
    const entry: SessionCacheEntry = {
      ...input,
      searchBlob,
      epoch: this.getEpoch(),
    };
    // delete ثم set لضمان انتقال المدخل لموقع LRU الأحدث
    this.entries.delete(key);
    this.entries.set(key, entry);
    this.estimatedBytes += estimateEntryBytes(entry);
    this.index.add(key, searchBlob);
    this.enforceLimits();
    return true;
  }

  /** إبطال سجل واحد مزامنةً (مع آثاره في الفهرس) */
  invalidateRecord(key: string): boolean {
    const entry = this.entries.get(key);
    if (!entry) return false;
    this.entries.delete(key);
    this.subtractBytes(entry);
    this.index.remove(key);
    return true;
  }

  /** إبطال كل سجلات جدول معيّن مزامنةً (لإبطال `invalidate(spaceId, table)`) */
  invalidateTable(table: string): number {
    let removed = 0;
    for (const [key, entry] of Array.from(this.entries)) {
      if (entry.table !== table) continue;
      this.entries.delete(key);
      this.subtractBytes(entry);
      this.index.remove(key);
      removed += 1;
    }
    return removed;
  }

  /** بحث بادئة مزامنة: معرفات السجلات المطابقة (مرتّبة حتمياً) */
  searchByPrefix(prefix: string, limit: number = Number.POSITIVE_INFINITY): string[] {
    this.guardEpoch();
    const ids = this.index.searchPrefix(prefix, limit);
    // استبعاد المنتهية صلاحيّتها من نتائج العرض (تُطهير عند القراءة لاحقاً)
    return ids.filter((id) => {
      const entry = this.entries.get(id);
      return entry !== undefined && entry.expiresAt > (this.now() as UnixMs);
    });
  }

  /** مسح كامل مزامنةً — بلا await (يُستخدم عند القفل/تبديل المساحة/زر المسح) */
  clear(): void {
    this.entries.clear();
    this.estimatedBytes = 0;
    this.index.clear();
  }

  /** الحجم التقريبي المجمّع بالبايت (للفحص/التقارير) */
  get estimatedSizeBytes(): number {
    return this.estimatedBytes;
  }

  private subtractBytes(entry: SessionCacheEntry): void {
    this.estimatedBytes = Math.max(0, this.estimatedBytes - estimateEntryBytes(entry));
  }

  /** فرض السقفين (عدد السجلات أو الحجم التقريبي) — طرد الأقدم أولاً */
  private enforceLimits(): void {
    while (
      this.entries.size > this.maxEntries ||
      this.estimatedBytes > this.maxBytes
    ) {
      const oldest = this.entries.keys().next();
      if (oldest.done) break;
      const entry = this.entries.get(oldest.value);
      this.entries.delete(oldest.value);
      if (entry) this.subtractBytes(entry);
      this.index.remove(oldest.value);
    }
  }
}

/* ==================== singleton كسول لكل مساحة ==================== */

const instances = new Map<string, SessionRecordCache>();
let activeSpaceId: string | null = null;

/**
 * يعيد نسخة المساحة كسولاً (lazy) — تُنشأ مرة واحدة لكل `spaceId`.
 * تُمرر `options` فقط عند أول إنشاء (النسخ اللاحقة تعيد الموجود).
 */
export function getSessionRecordCache(
  spaceId: string,
  options?: SessionRecordCacheOptions
): SessionRecordCache {
  const existing = instances.get(spaceId);
  if (existing) return existing;
  const created = new SessionRecordCache(spaceId, options);
  instances.set(spaceId, created);
  return created;
}

/** المساحة النشطة حالياً (للتشخيص/الاختبارات) */
export function getActiveSpaceId(): string | null {
  return activeSpaceId;
}

/**
 * تبديل المساحة: إبطال **متزامن** لنسخة المساحة السابقة (مسح كامل وإزالة
 * النسخة من singleton — لا تسريب ذاكرة) ثم إرجاع نسخة المساحة الجديدة.
 */
export function switchActiveSpace(
  spaceId: string,
  options?: SessionRecordCacheOptions
): SessionRecordCache {
  if (activeSpaceId !== null && activeSpaceId !== spaceId) {
    const previous = instances.get(activeSpaceId);
    if (previous) previous.clear();
    instances.delete(activeSpaceId);
  }
  activeSpaceId = spaceId;
  return getSessionRecordCache(spaceId, options);
}

/** إبطال متزامن لمساحة دون التبديل النشط (مثل invalidate من الطبقة العليا) */
export function invalidateSpaceCache(spaceId: string): void {
  const instance = instances.get(spaceId);
  if (instance) instance.clear();
}

/** إعادة ضبط كاملة للاختبارات — تزيل كل النسخ والمساحة النشطة */
export function __resetSessionRecordCachesForTests(): void {
  instances.clear();
  activeSpaceId = null;
}
