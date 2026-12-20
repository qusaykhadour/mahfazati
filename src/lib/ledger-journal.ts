// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import AsyncStorage from '@react-native-async-storage/async-storage';

// The header is published before any chunks and removed last. A single-key
// transition decides whether restart replays the originals or only cleans up.
export const JOURNAL = 'mahfazati.ledger.journal.v1';
const CHUNK = 256 * 1024;
const MAX_CHUNKS = 1024;
type Phase = 'preparing' | 'undo' | 'done';
type Original = [string, string | null];

async function setChecked(key: string, value: string | null) {
  if (value === null) await AsyncStorage.removeItem(key);
  else await AsyncStorage.setItem(key, value);
  if (await AsyncStorage.getItem(key) !== value) throw Error('journal-write-failed');
}

function part(i: number) { return JOURNAL + '.' + i; }

async function header(phase: Phase, count: number) {
  const { encryptText, isEncryptedPayload } = await import('./guarded-crypt');
  const sealed = await encryptText(JSON.stringify({ kind: JOURNAL, phase, count }));
  if (!isEncryptedPayload(sealed)) throw Error('journal-unsealed');
  await setChecked(JOURNAL, sealed);
}

async function discard(count: number) {
  for (let i = 0; i < count; i++) await setChecked(part(i), null);
  await setChecked(JOURNAL, null);
}

export async function prepareUndo(before: Map<string, string | null>) {
  if (!before.size || [...before.keys()].some(key => !allowedKey(key))) throw Error('journal-invalid');
  const { encryptText, isEncryptedPayload } = await import('./guarded-crypt');
  const sealed = await encryptText(JSON.stringify({ kind: JOURNAL, originals: [...before] }));
  if (!isEncryptedPayload(sealed)) throw Error('journal-unsealed');
  const count = Math.ceil(sealed.length / CHUNK);
  if (!count || count > MAX_CHUNKS) throw Error('journal-limit');
  await header('preparing', count);
  for (let i = 0; i < count; i++) {
    await setChecked(part(i), sealed.slice(i * CHUNK, (i + 1) * CHUNK));
  }
  await header('undo', count);
  return count;
}

export async function finishJournal(count: number) {
  await header('done', count);
  // A cleanup error after this decision must never undo a confirmed payment.
  await discard(count).catch(() => undefined);
}

function allowedKey(key: string) {
  return ['mahfazati.profiles.v1', 'mahfazati.users.v1', 'mahfazati.profile.active.v1'].includes(key) ||
    /^mahfazati\.profile\.[\w.:-]{1,64}\.(?:db\.v2|recovery\.v1|db\.(?:backups|rescue|pre-restore)\.v1)$/.test(key);
}

export async function recoverJournal(): Promise<Phase | null> {
  const raw = await AsyncStorage.getItem(JOURNAL);
  if (raw === null) return null;
  const { decryptText, isEncryptedPayload } = await import('./guarded-crypt');
  if (!isEncryptedPayload(raw)) throw Error('journal-invalid');
  const { kind, phase, count } = JSON.parse(await decryptText(raw));
  if (kind !== JOURNAL || !['preparing', 'undo', 'done'].includes(phase) ||
      !Number.isSafeInteger(count) || count < 1 || count > MAX_CHUNKS) throw Error('journal-invalid');
  if (phase === 'undo') {
    const parts: string[] = [];
    for (let i = 0; i < count; i++) {
      const chunk = await AsyncStorage.getItem(part(i));
      if (!chunk || chunk.length > CHUNK) throw Error('journal-incomplete');
      parts.push(chunk);
    }
    const payload = parts.join('');
    if (!isEncryptedPayload(payload)) throw Error('journal-unsealed');
    const data = JSON.parse(await decryptText(payload));
    const originals: Original[] = data.originals;
    if (data.kind !== JOURNAL || !Array.isArray(originals) || !originals.length ||
        originals.some(pair => !Array.isArray(pair) || pair.length !== 2 ||
          typeof pair[0] !== 'string' || !allowedKey(pair[0]) ||
          (pair[1] !== null && typeof pair[1] !== 'string'))) throw Error('journal-invalid');
    for (const [key, value] of originals) {
      if (await AsyncStorage.getItem(key) !== value) await setChecked(key, value);
    }
    // A second interruption during cleanup must not require already erased chunks.
    await header('done', count);
  }
  await discard(count);
  return phase;
}
