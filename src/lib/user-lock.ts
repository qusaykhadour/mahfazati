import AsyncStorage from '@react-native-async-storage/async-storage';
import { encryptText, decryptText, isEncryptedPayload } from './guarded-crypt';
import { normalizeAutoLockMode } from './lock-guard';
import { listProfiles } from './profiles';
import { readSpaceDBSnapshot } from './storage';
import type { DB, Settings } from './types';

type Policy = Pick<Settings, 'lockEnabled' | 'autoLockMode' | 'pinLockEnabled' | 'biometricEnabled'>;
const key = (owner:string) => 'mahfazati.user-lock.v1.' + owner;
const writes = new Map<string,Promise<void>>();

export async function saveUserLock(owner:string, policy:Policy) {
  const prior = writes.get(owner);
  const write = (async () => {
    if (prior) await prior.catch(() => undefined);
    const sealed = await encryptText(JSON.stringify({owner, lockEnabled:policy.lockEnabled === true,
      pinLockEnabled:policy.pinLockEnabled ?? policy.lockEnabled === true,
      biometricEnabled:policy.biometricEnabled === true,
      autoLockMode:normalizeAutoLockMode(policy.autoLockMode)}));
    if (!isEncryptedPayload(sealed)) throw new Error('lock-write');
    await AsyncStorage.setItem(key(owner),sealed);
  })();
  writes.set(owner,write);
  try { await write; } finally { if (writes.get(owner) === write) writes.delete(owner); }
}

export async function userLockForSpace(space:string, settings:Settings) {
  const spaces = await listProfiles();
  const owner = spaces.find(row => row.id === space)?.userId;
  if (!owner) return {owner:null,policy:{lockEnabled:true,autoLockMode:'immediate' as const}};
  try {
    await writes.get(owner);
    const raw = await AsyncStorage.getItem(key(owner));
    if (raw !== null) {
      if (!isEncryptedPayload(raw)) throw new Error('lock-format');
      const p = JSON.parse(await decryptText(raw));
      if (p.owner !== owner || typeof p.lockEnabled !== 'boolean') throw new Error('lock-owner');
      return {owner,policy:{lockEnabled:p.lockEnabled as boolean,
        pinLockEnabled:p.lockEnabled && (p.pinLockEnabled !== false || p.biometricEnabled !== true),
        biometricEnabled:p.lockEnabled && p.biometricEnabled === true,autoLockMode:normalizeAutoLockMode(p.autoLockMode)}};
    }
    // Old releases kept policy per space. A protected sibling wins during migration.
    let enabled = settings.lockEnabled === true;
    let mode = normalizeAutoLockMode(settings.autoLockMode);
    for (const other of spaces) {
      if (other.userId !== owner || other.id === space || enabled) continue;
      const result = await readSpaceDBSnapshot(other.id);
      if (!result.ok) throw new Error('lock-migration');
      if (result.db.settings.lockEnabled) {
        enabled = true;
        mode = normalizeAutoLockMode(result.db.settings.autoLockMode);
      }
    }
    const policy = {lockEnabled:enabled, autoLockMode:mode, ...(enabled && settings.biometricEnabled === true && settings.lockEnabled === true ?
      {pinLockEnabled:settings.pinLockEnabled !== false,biometricEnabled:true} : {})};
    if (enabled) await saveUserLock(owner,policy);
    return {owner,policy};
  } catch {
    return {owner,policy:{lockEnabled:true, autoLockMode:'immediate' as const}};
  }
}

export async function hydrateLock(db:DB, space:string|null) {
  if (!space) return {owner:null,db};
  const {owner,policy} = await userLockForSpace(space,db.settings);
  return {owner,db:{...db,settings:{...db.settings,...policy}}};
}
