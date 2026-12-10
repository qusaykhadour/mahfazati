/**
 * قارئ الكاش الافتراضي (Default Cache Reader) — WS-0
 *
 * يمرر الطلب دون كاش افتراضياً. يُستبدل بتنفيذ حقيقي في WS-2/WS-3.
 */

import { CacheReader, NormalizedQuery, CachedRecord } from '../contracts';

let injectedReader: CacheReader | null = null;

/** يحقن قارئ بديل للاختبارات */
export function setCacheReaderForTests(reader: CacheReader | null): void {
  injectedReader = reader;
}

/** يحصل على قارئ الكاش الحالي */
export function getCacheReader(): CacheReader {
  if (injectedReader) return injectedReader;

  return {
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
}

/** إعادة الضبط للاختبارات */
export function __resetCacheReaderForTests(): void {
  injectedReader = null;
}