// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

/**
 * مصدر الدفتر الحي — v4.6.0 / M3 (§5.4).
 *
 * علم الميزة يُخزَّن في AsyncStorage (ليس داخل حمولة الدفتر نفسها) لكل مساحة
 * على حدة: غياب المفتاح أو مدخل المساحة من خريطة سليمة يعني `async`.
 * تعذّر القراءة أو تلف أي مدخل يمنع التوجيه. التبديل يتطلّب نسخة متحقّقة.
 *
 * الويب لا يدعم هذا المسار إطلاقاً: القراءة تُعيد `async` دائماً، والتفعيل يرمي.
 */
export type LedgerSource = 'async' | 'sqlite';

export const LEDGER_SOURCE_KEY = 'mahfazati.ledger.source.v1';
export const LEDGER_SOURCE_DEFAULT: LedgerSource = 'async';

/** معرّف المساحة القديمة (بلا ملف شخصية) — نفس اصطلاح طبقة الهجرة */
export const LEGACY_LEDGER_SPACE = 'legacy-space';

type SourceMap = Map<string, LedgerSource>;
let sourceOperations: Promise<void> = Promise.resolve();
let unverifiedWrite: { before: string | null; after: string } | null = null;

function withSourceMap<T>(operation: () => Promise<T>): Promise<T> {
  const result = sourceOperations.then(operation);
  sourceOperations = result.then(() => undefined, () => undefined);
  return result;
}

export function ledgerStorageId(spaceId: string | null | undefined): string {
  return spaceId && spaceId.length > 0 ? spaceId : LEGACY_LEDGER_SPACE;
}

function parseMap(raw: string | null): SourceMap {
  if (raw === null) return new Map();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw Error('ledger-source-map-invalid');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw Error('ledger-source-map-invalid');
  }
  const map: SourceMap = new Map();
  for (const [key, value] of Object.entries(parsed)) {
    if (!key || (value !== 'sqlite' && value !== 'async')) throw Error('ledger-source-map-invalid');
    map.set(key, value);
  }
  return map;
}

async function readRawMap(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(LEDGER_SOURCE_KEY);
  } catch {
    throw Error('ledger-source-read-failed');
  }
}

async function readVerifiedMap(): Promise<{ raw: string | null; map: SourceMap }> {
  const raw = await readRawMap();
  const map = parseMap(raw);
  // An interrupted write must resolve to one of the two known complete maps.
  if (unverifiedWrite && raw !== unverifiedWrite.before && raw !== unverifiedWrite.after) {
    throw Error('ledger-source-write-unverified');
  }
  unverifiedWrite = null;
  return { raw, map };
}

/** هل يمكن تشغيل الدفتر الصفّي على هذه المنصة؟ (الويب يبقى على المحوّل الحالي) */
export function isLiveLedgerSupported(): boolean {
  return Platform.OS !== 'web';
}

/** المصدر الفعّال لمساحة. على الأجهزة الأصلية يُرفض التلف عوض التخمين. */
export async function getLedgerSource(spaceId: string | null | undefined): Promise<LedgerSource> {
  if (!isLiveLedgerSupported()) return 'async';
  return withSourceMap(async () => {
    const { map } = await readVerifiedMap();
    return map.get(ledgerStorageId(spaceId)) ?? LEDGER_SOURCE_DEFAULT;
  });
}

/**
 * يقلب علم الميزة لمساحة وإلا يعيدها إلى `async`.
 * يتحقق من القراءة بعد الكتابة ويرمي إن لم يُثبَّت العلم (لا نجاح صامت).
 */
export async function setLedgerSource(
  spaceId: string | null | undefined,
  source: LedgerSource,
  expectedSource?: LedgerSource
): Promise<void> {
  if (source === 'sqlite' && !isLiveLedgerSupported()) {
    throw Error('sqlite-ledger-web-unsupported');
  }
  if (!isLiveLedgerSupported()) return;
  const id = ledgerStorageId(spaceId);
  await withSourceMap(async () => {
    const { raw, map } = await readVerifiedMap();
    if (expectedSource && (map.get(id) ?? LEDGER_SOURCE_DEFAULT) !== expectedSource) {
      throw Error('ledger-source-changed');
    }
    if (source === 'sqlite') map.set(id, 'sqlite');
    else if (!map.delete(id)) return;
    const next = JSON.stringify(Object.fromEntries(map));
    unverifiedWrite = { before: raw, after: next };
    await AsyncStorage.setItem(LEDGER_SOURCE_KEY, next);
    if ((await readRawMap()) !== next) throw Error('ledger-source-write-unverified');
    unverifiedWrite = null;
  });
}

/** كل الأعلام المخزَّنة — للاختبار والتشخيص فقط */
export async function readLedgerSourceMap(): Promise<Record<string, LedgerSource>> {
  return withSourceMap(async () => {
    const { map } = await readVerifiedMap();
    return Object.fromEntries(map);
  });
}
