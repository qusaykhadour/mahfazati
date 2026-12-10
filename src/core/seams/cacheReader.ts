/**
 * درزة قارئ الكاش (Cache Reader Seam) — WS-0 ⇒ WS-D
 *
 * الافتراضي (بلا درز محقون) يمرر الطلب دون كاش. مع تفعيل العلم
 * `sessionCacheV1` يعيد `getCacheReader()` تنفيذًا حقيقياً فوق كاش الجلسات
 * في الذاكرة فقط (`src/cache/sessionRecordCache`) — بلا AsyncStorage/SQLite.
 * تبقى `setCacheReaderForTests` للحقن والافتراضي الآمن كما كان.
 */

import { CacheReader, NormalizedQuery, CachedRecord } from '../contracts';
import { flags } from '../flags';
import {
  getSessionRecordCache,
  invalidateSpaceCache,
  SessionCacheInput,
} from '../../cache/sessionRecordCache';

let injectedReader: CacheReader | null = null;

/** يحقن قارئ بديل للاختبارات */
export function setCacheReaderForTests(reader: CacheReader | null): void {
  injectedReader = reader;
}

/** مفتاح ثابت الحتمية من الاستعلام المطبّع (sql + params + tables) */
function queryKey(query: NormalizedQuery): string {
  return `${query.sql}\u0000${JSON.stringify(query.params)}\u0000${query.tables.join(',')}`;
}

/** التنفيذ الحقيقي فوق كاش الجلسات — يُستعمل فقط عند تفعيل sessionCacheV1 */
function sessionCacheReader(): CacheReader {
  return {
    async get(query: NormalizedQuery): Promise<CachedRecord | null> {
      const cache = getSessionRecordCache(query.spaceId);
      cache.guardEpoch(); // إبطال متزامن إن تغيّرت الحقبة منذ التعبئة
      const entry = cache.get(queryKey(query));
      if (!entry) return null;
      const { searchBlob: _blob, epoch: _epoch, ...record } = entry;
      void _blob;
      void _epoch;
      return record;
    },
    async set(query: NormalizedQuery, record: CachedRecord): Promise<void> {
      // تذكرة الحقبة تُلتقط الآن (لا نافذة سباق داخل المسار المتزامن)
      const cache = getSessionRecordCache(query.spaceId);
      const ticket = cache.beginRead();
      const withBlob: SessionCacheInput = record as SessionCacheInput;
      // المفتاح = مفتاح الاستعلام المطبّع ليطابق `get`
      cache.commit(withBlob, ticket, queryKey(query));
    },
    async invalidate(spaceId: string, table?: string): Promise<void> {
      // إبطال مزامنةً داخل execute — الـ await هنا صوري للعقد فقط
      const cache = getSessionRecordCache(spaceId);
      if (table) cache.invalidateTable(table);
      else invalidateSpaceCache(spaceId);
    },
  };
}

/** القارئ الافتراضي الآمن: لا كاش ولا عمليات */
const passthroughReader: CacheReader = {
  async get(_query: NormalizedQuery): Promise<CachedRecord | null> {
    return null; // لا كاش افتراضياً
  },
  async set(_query: NormalizedQuery, _record: CachedRecord): Promise<void> {
    // لا عملية افتراضياً
  },
  async invalidate(_spaceId: string, _table?: string): Promise<void> {
    // لا عملية افتراضياً
  },
};

/** يحصل على قارئ الكاش الحالي */
export function getCacheReader(): CacheReader {
  if (injectedReader) return injectedReader;
  if (flags.sessionCacheV1) return sessionCacheReader();
  return passthroughReader;
}

/** إعادة الضبط للاختبارات */
export function __resetCacheReaderForTests(): void {
  injectedReader = null;
}
