// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import aesjs from 'aes-js';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import { getPbkdf2Engine } from '../core/seams/pbkdf2Engine';
import {
  bytesToUtf8,
  fromHex,
  hmacSha256Hex,
  sha256Hex,
  timingSafeEqualHex,
  toHex,
  utf8ToBytes,
} from './crypt';
import {
  MAX_KDF_ITERATIONS,
  MFZ_FORMAT_VERSION,
  MFZ_KDF_ITERATIONS,
  MFZ_V2_INVALID,
  MfzFormatError,
  validateBackupPassphrase,
  validatePinFormat,
  type MfzHeader,
  type MfzMeta,
  type PassphraseKind,
} from './pin-crypto';
import { boundedPinTask } from './pin-timeout';
import { boundedBackupText, MAX_BACKUP_BYTES } from './backup-bounds';

/**
 * نسخة سريعة من تشفير/فك `.mfz` — نفس البنية بايت-ببايت (formatVersion 2،
 * 150,000 دورة PBKDF2-HMAC-SHA256، فصل `:enc`/`:mac`، ونفس صياغة HMAC)
 * لكنها تستعمل المحرك الأصلي أو محرك PBKDF2 المحسّن بدل الحلقة البطيئة في
 * `pin-crypto.ts` المجمّد. الترويسة والتحليل الصارم يطابقان المجمّد حرفياً.
 */

const MFZ_FORMAT = 'mfz1' as const;
const MFZ_VERSION = 1;
const MFZ_KDF = 'PBKDF2-HMAC-SHA256' as const;
/** A full 150,000-round derivation can exceed 15s on slower Android devices. */
export const DEFAULT_TIMEOUT_MS = 45_000;

export interface FastMfzOptions {
  /** كسر التقدّم بين 0 و1 (ينتهي بـ1 عند نجاح الاشتقاق) */
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
  timeoutMs?: number;
  yieldInterval?: number;
}

export interface FastMfzEncryptOptions extends FastMfzOptions {
  /** عدد دورات PBKDF2 بديل — للاختبارات فقط */
  iterations?: number;
  /** نوع العبارة: قوية أو رمز تطبيق (يُستنتج تلقائياً إن غاب) */
  kind?: PassphraseKind;
}

export type FastMfzDecryptOptions = FastMfzOptions;

interface ParsedMfz {
  header: MfzHeader;
  data: string;
}

function isHex(value: unknown, len: number): value is string {
  return typeof value === 'string' && value.length === len && /^[0-9a-fA-F]+$/.test(value);
}

function abortError(): Error {
  const error = new Error('backup-aborted');
  error.name = 'AbortError';
  return error;
}

function assertNotAborted(signal: AbortSignal): void {
  if (signal.aborted) throw abortError();
}

function normalizeMfzText(text: unknown): string | null {
  if (!boundedBackupText(text)) return null;
  const clean = text.replace(/^\uFEFF/, '').trim();
  if (!clean || clean.charAt(0) !== '{') return null;
  return clean;
}

function throwMfzCorrupt(detail: string): never {
  throw new MfzFormatError('mfz-corrupt', detail);
}

function throwMfzV2Invalid(detail: string): never {
  throw new MfzFormatError(MFZ_V2_INVALID, detail);
}

function throwMfzBad(detail: string, isV2: boolean): never {
  if (isV2) throwMfzV2Invalid(detail);
  throwMfzCorrupt(detail);
}

function readMfzIterations(
  obj: Record<string, unknown>,
  key: 'rounds' | 'kdfIterations',
  isV2: boolean
): number | null {
  const value = obj[key];
  if (value === undefined) return null;
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > MAX_KDF_ITERATIONS
  ) {
    throwMfzBad(key === 'rounds' ? 'bad-rounds' : 'bad-kdf-iterations', isV2);
  }
  return value;
}

/** تحليل صارم مطابق حرفياً لتحليل `pin-crypto.ts` المجمّد (نفس الرموز والرسائل) */
function parseMfz(text: unknown): ParsedMfz {
  const clean = normalizeMfzText(text);
  if (!clean) throwMfzCorrupt('not-json-text');
  let raw: unknown;
  try {
    raw = JSON.parse(clean);
  } catch {
    throwMfzCorrupt('invalid-json');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throwMfzCorrupt('not-object');
  const obj = raw as Record<string, unknown>;
  if (obj.format !== MFZ_FORMAT) throwMfzCorrupt('bad-format');
  if (obj.kdf !== MFZ_KDF) throwMfzCorrupt('bad-kdf');
  const version = obj.version;
  if (version !== MFZ_VERSION) throwMfzCorrupt('bad-version');
  for (const field of ['profileId', 'profileName', 'exportedAt']) {
    const v = obj[field];
    if (v !== undefined && (typeof v !== 'string' || v.length > 256)) throwMfzCorrupt('bad-metadata');
  }

  if (obj.formatVersion !== undefined && typeof obj.formatVersion !== 'number') throwMfzCorrupt('bad-format-version');
  const rawFormatVersion = obj.formatVersion === undefined ? 1 : Number(obj.formatVersion);
  if (
    !Number.isInteger(rawFormatVersion) ||
    rawFormatVersion < 1 ||
    rawFormatVersion > MFZ_FORMAT_VERSION
  ) {
    throwMfzCorrupt('unsupported-format-version');
  }
  const isV2 = rawFormatVersion === MFZ_FORMAT_VERSION;

  const rawRounds = readMfzIterations(obj, 'rounds', isV2);
  const rawKdfIterations = readMfzIterations(obj, 'kdfIterations', isV2);

  let kdfIterations: number;
  if (rawRounds !== null && rawKdfIterations !== null && rawRounds !== rawKdfIterations) {
    throwMfzBad('rounds-kdf-iterations-mismatch', isV2);
  }
  if (isV2) {
    if (rawKdfIterations === null) throwMfzV2Invalid('missing-kdf-iterations');
    kdfIterations = rawKdfIterations;
  } else {
    const legacyIterations = rawKdfIterations ?? rawRounds;
    if (legacyIterations === null) throwMfzCorrupt('missing-iterations');
    kdfIterations = legacyIterations;
  }

  const kind = obj.passphraseKind;
  if (kind !== undefined && kind !== 'strong' && kind !== 'app-pin') {
    throwMfzBad('bad-passphrase-kind', isV2);
  }

  const salt = obj.salt;
  const iv = obj.iv;
  const mac = obj.mac;
  const data = obj.data;
  if (!isHex(salt, 32)) throwMfzBad('bad-salt', isV2);
  if (!isHex(iv, 32)) throwMfzBad('bad-iv', isV2);
  if (!isHex(mac, 64)) throwMfzBad('bad-mac', isV2);
  if (typeof data !== 'string' || data.length === 0 || data.length > MAX_BACKUP_BYTES * 2 || data.length % 2 !== 0) {
    throwMfzBad('bad-data', isV2);
  }
  if (!/^[0-9a-fA-F]+$/.test(data)) throwMfzBad('bad-data', isV2);

  return {
    header: {
      format: MFZ_FORMAT,
      version,
      kdf: MFZ_KDF,
      rounds: rawRounds ?? kdfIterations,
      formatVersion: rawFormatVersion,
      kdfIterations,
      passphraseKind: kind === 'strong' || kind === 'app-pin' ? kind : undefined,
      salt,
      iv,
      mac,
      profileId: typeof obj.profileId === 'string' ? obj.profileId : '',
      profileName: typeof obj.profileName === 'string' ? obj.profileName : '',
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : '',
    },
    data,
  };
}

interface FastRunContext {
  signal: AbortSignal;
  report: (fraction: number) => void;
  yieldInterval?: number;
}

/** يربط الإشارة الخارجية بمراقب داخلي، يفرض مهلة أمان، ويحوّل التقدّم إلى إلغاء */
async function withFastRun<T>(
  options: FastMfzOptions | undefined,
  task: (ctx: FastRunContext) => Promise<T>
): Promise<T> {
  const controller = new AbortController();
  const external = options?.signal;
  const onExternalAbort = () => controller.abort();
  if (external) {
    if (external.aborted) controller.abort();
    else if (typeof external.addEventListener === 'function') {
      external.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const signal = controller.signal;
  const progress = options?.onProgress;
  const report = (fraction: number): void => {
    if (signal.aborted) throw abortError();
    if (!progress) return;
    try {
      progress(fraction);
    } catch (error) {
      controller.abort();
      throw error;
    }
  };

  const operation = (async () => {
    assertNotAborted(signal);
    return await task({ signal, report, yieldInterval: options?.yieldInterval });
  })();

  const requestedTimeout = options?.timeoutMs;
  const timeoutMs =
    typeof requestedTimeout === 'number' && Number.isFinite(requestedTimeout) && requestedTimeout > 0
      ? requestedTimeout
      : DEFAULT_TIMEOUT_MS;

  try {
    return await boundedPinTask(operation, timeoutMs);
  } catch (error) {
    controller.abort();
    // المهلة قد تسبق انتهاء العملية الخلفية؛ نمنع رفضاً غير معالَج لاحقاً
    void operation.catch(() => undefined);
    if (error instanceof Error && error.name === 'AbortError') throw abortError();
    if (error instanceof Error && ['mfz-wrong-pin','pin-timeout','pin-derive-failed'].includes(error.message)) {
      throw Error(error.message);
    }
    throw Error('mfz-operation-failed');
  } finally {
    if (external && typeof external.removeEventListener === 'function') {
      external.removeEventListener('abort', onExternalAbort);
    }
  }
}

type PinDeriveModule = {
  derive(pin: string, salt: string, rounds: number): Promise<string>;
};

async function deriveKeyFast(
  passphrase: string,
  salt: string,
  rounds: number,
  ctx: FastRunContext
): Promise<string> {
  assertNotAborted(ctx.signal);
  if (
    Platform.OS === 'android' &&
    Number(Platform.Version) >= 26 &&
    validatePinFormat(passphrase) &&
    /^[0-9a-fA-F]{32}$/.test(salt)
  ) {
    const expo = require('expo') as typeof import('expo');
    const lookup = expo.requireOptionalNativeModule;
    if (typeof lookup === 'function') {
      const nativeEngine = lookup<PinDeriveModule>('MahfazatiPin');
      if (nativeEngine && typeof nativeEngine.derive === 'function') {
        ctx.report(0);
        const hash = await nativeEngine.derive(passphrase, salt, rounds);
        assertNotAborted(ctx.signal);
        if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) {
          throw new Error('pin-derive-failed');
        }
        ctx.report(1);
        return hash;
      }
    }
  }

  const engine = getPbkdf2Engine();
  let lastFraction = -1;
  const keyHex = await engine(toHex(utf8ToBytes(passphrase)), salt, rounds, 32, {
    yieldInterval: ctx.yieldInterval,
    onProgress: (fraction) => {
      lastFraction = fraction;
      ctx.report(fraction);
    },
  });
  assertNotAborted(ctx.signal);
  if (lastFraction !== 1) ctx.report(1);
  if (typeof keyHex !== 'string' || !/^[a-f0-9]{64}$/.test(keyHex)) {
    throw new Error('pin-derive-failed');
  }
  return keyHex;
}

/** تشفير `.mfz` سريع — نفس ترتيب حقول التشفير المجمّد ونفس الترويسة */
export async function encryptBackupToMfzFast(
  dbJson: string,
  passphrase: string,
  meta: MfzMeta,
  now: Date = new Date(),
  opts?: FastMfzEncryptOptions
): Promise<string> {
  if (typeof dbJson !== 'string' || dbJson.length === 0) throw new Error('mfz-empty');
  if (!boundedBackupText(dbJson, MAX_BACKUP_BYTES)) throw Error('mfz-size');
  if (String(meta?.profileId ?? '').length > 256 || String(meta?.profileName ?? '').length > 256) throw Error('mfz-metadata');
  if (typeof passphrase !== 'string' || passphrase.length === 0) throw new Error('pin-invalid');
  const at = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();

  const isLegacyPin = validatePinFormat(passphrase);
  const kind: PassphraseKind = opts?.kind ?? (isLegacyPin ? 'app-pin' : 'strong');
  if (kind === 'app-pin') {
    if (!isLegacyPin) throw new Error('pin-invalid');
  } else if (!(isLegacyPin || validateBackupPassphrase(passphrase).ok)) {
    throw new Error('mfz-weak-passphrase');
  }

  const iterations = opts?.iterations === undefined ? MFZ_KDF_ITERATIONS : Number(opts.iterations);
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_KDF_ITERATIONS) {
    throw new Error('mfz-bad-iterations');
  }

  return withFastRun(opts, async (ctx) => {
    assertNotAborted(ctx.signal);
    const salt = toHex(await Crypto.getRandomBytesAsync(16));
    assertNotAborted(ctx.signal);
    const iv = toHex(await Crypto.getRandomBytesAsync(16));
    assertNotAborted(ctx.signal);
    const keyHex = await deriveKeyFast(passphrase, salt, iterations, ctx);
    assertNotAborted(ctx.signal);
    const encKey = fromHex(await sha256Hex(keyHex + ':enc'));
    assertNotAborted(ctx.signal);
    const macKey = fromHex(await sha256Hex(keyHex + ':mac'));
    assertNotAborted(ctx.signal);

    const ctr = new aesjs.ModeOfOperation.ctr(encKey, new aesjs.Counter(fromHex(iv)));
    const cipherHex = toHex(ctr.encrypt(utf8ToBytes(dbJson)));
    assertNotAborted(ctx.signal);
    const mac = await hmacSha256Hex(macKey, `${salt}:${iv}:${cipherHex}`);
    assertNotAborted(ctx.signal);

    const file = {
      format: MFZ_FORMAT,
      version: MFZ_VERSION,
      kdf: MFZ_KDF,
      rounds: iterations,
      formatVersion: MFZ_FORMAT_VERSION,
      kdfIterations: iterations,
      passphraseKind: kind,
      salt,
      iv,
      mac,
      profileId: String(meta?.profileId ?? ''),
      profileName: String(meta?.profileName ?? ''),
      exportedAt: at.toISOString(),
      data: cipherHex,
    };
    return JSON.stringify(file);
  });
}

/** فك `.mfz` سريع — نفس تحقق التوقيع قبل اشتقاق مفتاح التشفير ونفس الأخطاء */
export async function decryptBackupFromMfzFast(
  mfzText: string,
  passphrase: string,
  opts?: FastMfzDecryptOptions
): Promise<{ dbJson: string; header: MfzHeader }> {
  const { header, data } = parseMfz(mfzText);
  if (typeof passphrase !== 'string' || passphrase.length === 0) {
    throw new Error('mfz-wrong-pin');
  }

  return withFastRun(opts, async (ctx) => {
    assertNotAborted(ctx.signal);
    const keyHex = await deriveKeyFast(passphrase, header.salt, header.kdfIterations, ctx);
    assertNotAborted(ctx.signal);
    const macKey = fromHex(await sha256Hex(keyHex + ':mac'));
    assertNotAborted(ctx.signal);
    const expected = await hmacSha256Hex(macKey, `${header.salt}:${header.iv}:${data}`);
    assertNotAborted(ctx.signal);
    if (!timingSafeEqualHex(expected, header.mac)) throw new Error('mfz-wrong-pin');

    const encKey = fromHex(await sha256Hex(keyHex + ':enc'));
    assertNotAborted(ctx.signal);
    const ctr = new aesjs.ModeOfOperation.ctr(encKey, new aesjs.Counter(fromHex(header.iv)));
    const dbJson = bytesToUtf8(ctr.decrypt(fromHex(data)));
    return { dbJson, header };
  });
}
