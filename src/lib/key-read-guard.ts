// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { deriveSpaceKeys, spaceCryptoKeyNames, SPACE_KEY_ID_DEFAULT } from '../db/sqlite-crypto';
import { toHex } from './crypt';

type KeyRead = { status: 'FOUND'; value: string } | { status: 'CONFIRMED_ABSENT' } | { status: 'READ_ERROR' };

export class KeyReadError extends Error {
  constructor() { super('key-read-error'); }
}

export async function readStoredKey(name: string): Promise<KeyRead> {
  try {
    const value = await SecureStore.getItemAsync(name);
    if (value === null) return { status: 'CONFIRMED_ABSENT' };
    if (typeof value === 'string' && value.length) return { status: 'FOUND', value };
  } catch {
    // A rejected read says nothing about whether the record exists.
  }
  return { status: 'READ_ERROR' };
}

export async function readKeyOrThrow(name: string): Promise<string | null> {
  const result = await readStoredKey(name);
  if (result.status === 'READ_ERROR') throw new KeyReadError();
  return result.status === 'FOUND' ? result.value : null;
}

const pending = new Map<string, Promise<unknown>>();
export async function serializeKeyAccess<T>(name: string, operation: () => Promise<T>): Promise<T> {
  const previous = pending.get(name);
  const current = (previous ?? Promise.resolve()).catch(() => undefined).then(operation);
  pending.set(name, current);
  try { return await current; }
  finally { if (pending.get(name) === current) pending.delete(name); }
}

export async function readSpaceKeyRecords(spaceId: string) {
  const names = spaceCryptoKeyNames(spaceId);
  const enc = await readKeyOrThrow(names.enc);
  const mac = await readKeyOrThrow(names.mac);
  const keyId = await readKeyOrThrow(names.keyId);
  return { names, enc, mac, keyId };
}

/** Never pass an ambiguous read to a compatibility loader that regenerates on error. */
export function ensureSpaceCryptoKeysGuarded(spaceId: string) {
  return serializeKeyAccess(spaceCryptoKeyNames(spaceId).enc, async () => {
    const { names, enc, mac, keyId } = await readSpaceKeyRecords(spaceId);
    if (enc && mac) {
      if (!/^[a-f0-9]{64}$/i.test(enc) || !/^[a-f0-9]{64}$/i.test(mac)) throw new KeyReadError();
      return deriveSpaceKeys(spaceId, enc, mac, keyId ?? SPACE_KEY_ID_DEFAULT);
    }
    if (enc || mac || keyId) throw new KeyReadError();
    const newEnc = toHex(await Crypto.getRandomBytesAsync(32));
    const newMac = toHex(await Crypto.getRandomBytesAsync(32));
    await SecureStore.setItemAsync(names.enc, newEnc);
    await SecureStore.setItemAsync(names.mac, newMac);
    await SecureStore.setItemAsync(names.keyId, SPACE_KEY_ID_DEFAULT);
    const saved = await readSpaceKeyRecords(spaceId);
    if (saved.enc !== newEnc || saved.mac !== newMac || saved.keyId !== SPACE_KEY_ID_DEFAULT) {
      throw new KeyReadError();
    }
    return deriveSpaceKeys(spaceId, newEnc, newMac, SPACE_KEY_ID_DEFAULT);
  });
}
