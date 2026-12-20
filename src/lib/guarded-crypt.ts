// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as crypt from './crypt';
import { KeyReadError, readKeyOrThrow } from './key-read-guard';

export {
  clearCryptState, deleteSecureKeyAsync, isEncryptedPayload, encryptRecovery,
  demoteToFallback, getRecoveryStorageKey, RECOVERY_STORAGE_KEY, setCryptProfileScope,
  isFallbackCompatEnabled, setFallbackCompatEnabled, type CryptMode,
} from './crypt';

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
  await preflight(false);
  const sealed = await crypt.encryptText(text);
  if (!crypt.isEncryptedPayload(sealed)) throw new KeyReadError();
  return sealed;
}

export async function decryptText(payload: string) {
  await preflight(true);
  return crypt.decryptText(payload);
}

export async function decryptRecovery(payload: string) {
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
