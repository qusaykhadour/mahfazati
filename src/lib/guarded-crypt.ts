// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { browserLedger, openWeb, sealWeb, WEB_PREFIX } from './web-ledger';
import * as crypt from './crypt';
import { KeyReadError, readKeyOrThrow } from './key-read-guard';

export {
  clearCryptState, deleteSecureKeyAsync,
  demoteToFallback, getRecoveryStorageKey, RECOVERY_STORAGE_KEY, setCryptProfileScope,
  isFallbackCompatEnabled, setFallbackCompatEnabled, type CryptMode,
} from './crypt';

export function isEncryptedPayload(value: string) {
  return (browserLedger() && value.startsWith(WEB_PREFIX)) || crypt.isEncryptedPayload(value);
}

export function encryptRecovery(text: string) {
  return browserLedger() ? sealWeb(text, true) : crypt.encryptRecovery(text);
}

async function requireSeed() {
  const seed = await AsyncStorage.getItem('mahfazati.crypt.fallback.seed.v1');
  if (!seed || !/^[0-9a-f]{64}$/.test(seed)) throw new KeyReadError();
}

/** Guard every production entry into the frozen module's lazy key resolver. */
async function preflight(opening: boolean) {
  const mode = await AsyncStorage.getItem('mahfazati.crypt.mode.v1');
  if (mode === 'fallback') return requireSeed();
  if (mode !== null && mode !== 'secure') throw new KeyReadError();
  const key = await readKeyOrThrow('mahfazati.db.key.v1');
  if (key !== null) {
    if (!/^[0-9a-f]{64}$/i.test(key)) throw new KeyReadError();
  } else if (opening || mode === 'secure') {
    throw Error('crypto-locked: key missing');
  }
}

export async function encryptText(text: string) {
  if (browserLedger()) return sealWeb(text);
  await preflight(false);
  const sealed = await crypt.encryptText(text);
  if (!crypt.isEncryptedPayload(sealed)) throw new KeyReadError();
  return sealed;
}

export async function decryptText(payload: string) {
  if (browserLedger() && payload.startsWith(WEB_PREFIX)) {
    try { return await openWeb(payload); } catch { throw new KeyReadError(); }
  }
  await preflight(true);
  return crypt.decryptText(payload);
}

export async function decryptRecovery(payload: string) {
  if (browserLedger() && payload.startsWith(WEB_PREFIX)) return openWeb(payload, true);
  await requireSeed();
  return crypt.decryptRecovery(payload);
}

export async function getCryptModeAsync(): Promise<crypt.CryptMode> {
  try {
    await preflight(false);
    return await crypt.getCryptModeAsync();
  } catch {
    return 'locked';
  }
}
