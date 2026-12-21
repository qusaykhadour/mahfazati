// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { Platform } from 'react-native';

// A DOM shim in a test runner is not an installation of the web app.
export function browserLedger(): boolean {
  // Hermes provides a window alias. Never probe DOM or storage on native.
  if (Platform.OS !== 'web' || process.env.NODE_ENV === 'test') return false;
  return typeof window !== 'undefined' && typeof document !== 'undefined' && window.document === document;
}

// AsyncStorage on web uses window.localStorage. Keep its ciphertext separate from
// the non-exportable browser key and serialize first use across tabs in IndexedDB.
export const WEB_PREFIX = 'mfz-web-v1:';
const STORE = 'keys';
const NAME = 'mahfazati.web-ledger.v1';
const marker = 'mahfazati.web-key-created';

function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
}

async function storedKey(candidate?: CryptoKey, erase = false): Promise<CryptoKey | undefined> {
  if (!browserLedger()) throw Error('browser-storage-unavailable');
  const db = await openStore();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, candidate || erase ? 'readwrite' : 'readonly');
      const store = tx.objectStore(STORE);
      const get = store.get('ledger');
      get.onsuccess = () => {
        if (erase) store.delete('ledger');
        else if (!get.result && candidate) store.add(candidate, 'ledger');
      };
      tx.oncomplete = () => resolve(get.result ?? candidate);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export async function webLedgerReady(): Promise<boolean> {
  try { await browserKey(false); return true; } catch { return false; }
}

export async function eraseWebKey() {
  await storedKey(undefined, true);
}

async function browserKey(create: boolean) {
  if (!browserLedger()) throw Error('browser-storage-unavailable');
  const local = window.localStorage;
  let key = await storedKey();
  if (!key) {
    if (!create || local.getItem(marker) !== null) throw Error('missing-key');
    for (let i = 0; i < local.length; i++) {
      const k = local.key(i);
      if (k?.startsWith('mahfazati.') && local.getItem(k)?.startsWith(WEB_PREFIX)) throw Error('missing-key');
    }
    const fresh = await window.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 },
      false, ['encrypt', 'decrypt']);
    key = await storedKey(fresh);
  }
  if (!key || key.extractable) throw Error('missing-key');
  if (create && !local.getItem(marker)) local.setItem(marker, '1');
  return key;
}

function encode(bytes: Uint8Array) {
  let data = '';
  for (let i = 0; i < bytes.length; i += 8192) data += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(data);
}

export async function sealWeb(text: string, recovery = false) {
  try {
    const key = await browserKey(true);
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const additionalData = new TextEncoder().encode(recovery ? 'recovery' : 'ledger');
    const sealed = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData },
      key, new TextEncoder().encode(text));
    return WEB_PREFIX + encode(iv) + ':' + encode(new Uint8Array(sealed));
  } catch { throw Error('crypto-locked: web storage'); }
}

export async function openWeb(payload: string, recovery = false) {
  const parts = payload.slice(WEB_PREFIX.length).split(':');
  if (parts.length !== 2 || parts[0].length !== 16) throw Error('invalid-web-payload');
  const decode = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const additionalData = new TextEncoder().encode(recovery ? 'recovery' : 'ledger');
  const plain = await window.crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(parts[0]), additionalData },
    await browserKey(false), decode(parts[1]));
  return new TextDecoder('utf-8', { fatal: true }).decode(plain);
}
