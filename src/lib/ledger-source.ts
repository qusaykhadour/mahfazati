// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

/**
 * مصدر الدفتر الحي — v4.6.0 / M3 (§5.4).
 *
 * علم الميزة يُخزَّن في AsyncStorage (ليس داخل حمولة الدفتر نفسها) لكل مساحة
 * على حدة: القيمة الغائبة تعني `async` (السلوك الموروث). لا تُكتب `sqlite`
 * إلا بعد ترحيل ناجح مع مطابقة مالية كاملة، والرجوع مجرّد قلب العلم إلى `async`
 * لأن حمولة المصدر المشفّرة تبقى سليمة ولم تُلمس.
 *
 * الويب لا يدعم هذا المسار إطلاقاً: القراءة تُعيد `async` دائماً، والتفعيل يرمي.
 */
export type LedgerSource = 'async' | 'sqlite';

export const LEDGER_SOURCE_KEY = 'mahfazati.ledger.source.v1';
export const LEDGER_SOURCE_DEFAULT: LedgerSource = 'async';

/** معرّف المساحة القديمة (بلا ملف شخصية) — نفس اصطلاح طبقة الهجرة */
export const LEGACY_LEDGER_SPACE = 'legacy-space';

type SourceMap = Record<string, LedgerSource>;

export function ledgerStorageId(spaceId: string | null | undefined): string {
  return spaceId && spaceId.length > 0 ? spaceId : LEGACY_LEDGER_SPACE;
}

function parseMap(raw: string | null): SourceMap {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: SourceMap = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (value === 'sqlite' || value === 'async') out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

/** هل يمكن تشغيل الدفتر الصفّي على هذه المنصة؟ (الويب يبقى على المحوّل الحالي) */
export function isLiveLedgerSupported(): boolean {
  return Platform.OS !== 'web';
}

/** المصدر الفعّال لمساحة — الافتراضي `async` دائماً عند الغياب أو التلف أو الويب */
export async function getLedgerSource(spaceId: string | null | undefined): Promise<LedgerSource> {
  if (!isLiveLedgerSupported()) return 'async';
  const id = ledgerStorageId(spaceId);
  try {
    const map = parseMap(await AsyncStorage.getItem(LEDGER_SOURCE_KEY));
    return map[id] === 'sqlite' ? 'sqlite' : 'async';
  } catch {
    return 'async';
  }
}

/**
 * يقلب علم الميزة لمساحة وإلا يعيدها إلى `async`.
 * يتحقق من القراءة بعد الكتابة ويرمي إن لم يُثبَّت العلم (لا نجاح صامت).
 */
export async function setLedgerSource(
  spaceId: string | null | undefined,
  source: LedgerSource
): Promise<void> {
  if (source === 'sqlite' && !isLiveLedgerSupported()) {
    throw Error('sqlite-ledger-web-unsupported');
  }
  if (!isLiveLedgerSupported()) return;
  const id = ledgerStorageId(spaceId);
  const map = parseMap(await AsyncStorage.getItem(LEDGER_SOURCE_KEY));
  if (source === 'sqlite') map[id] = 'sqlite';
  else delete map[id];
  const next = JSON.stringify(map);
  await AsyncStorage.setItem(LEDGER_SOURCE_KEY, next);
  const verify = parseMap(await AsyncStorage.getItem(LEDGER_SOURCE_KEY));
  if ((verify[id] ?? 'async') !== source) throw Error('ledger-source-write-unverified');
}

/** كل الأعلام المخزَّنة — للاختبار والتشخيص فقط */
export async function readLedgerSourceMap(): Promise<SourceMap> {
  return parseMap(await AsyncStorage.getItem(LEDGER_SOURCE_KEY));
}
