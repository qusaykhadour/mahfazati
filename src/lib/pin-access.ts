import { assertNativePinRemoved, nativePin } from './pin-derivation';
import { Platform } from 'react-native';
import * as native from './pin-crypto';
import { boundedPinTask } from './pin-timeout';
export { boundedPinTask } from './pin-timeout';
export {
  buildMfzFileName, decryptBackupFromMfz, encryptBackupToMfz,
  parseMfzHeader, MfzFormatError, MFZ_FORMAT_VERSION, MFZ_V2_INVALID, MAX_KDF_ITERATIONS,
  MFZ_KDF_ITERATIONS, PIN_MAX_LENGTH, PIN_MIN_LENGTH, PIN_MAX_ATTEMPTS,
  passphraseStrength, validateBackupPassphrase, validatePinFormat,
  getPinAttemptState, registerPinFailure, resetPinFailures,
  type PinAttemptState, type BackupPassphraseReason,
  type MfzHeader, type MfzMeta, type PassphraseKind,
} from './pin-crypto';
export {
  encryptBackupToMfzFast, decryptBackupFromMfzFast,
  type FastMfzOptions, type FastMfzEncryptOptions, type FastMfzDecryptOptions,
} from './backup-fast';

// Web preview has no Android Keystore. Store a salt and verifier only, never the PIN.
const browser = Platform.OS === 'web' && typeof window !== 'undefined';
const key = 'mahfazati.web.pin.verifier.v1';
const hex = (bytes: Uint8Array) => Array.from(bytes, b=>b.toString(16).padStart(2,'0')).join('');

async function derive(pin:string,salt:string) {
  const subtle = window.crypto?.subtle;
  if (!subtle) throw Error('secure-origin-required');
  const bytes = new TextEncoder();
  const base = await subtle.importKey('raw',bytes.encode(pin),'PBKDF2',false,['deriveBits']);
  const bits = await boundedPinTask(subtle.deriveBits({
    name:'PBKDF2',salt:bytes.encode(salt),hash:'SHA-256',iterations:600000,
  },base,256),12000);
  return hex(new Uint8Array(bits));
}

async function writeWeb(pin:string, expected:string|null) {
  if (!native.validatePinFormat(pin) || pin.length < 6) throw Error('pin-format');
  const salt = hex(window.crypto.getRandomValues(new Uint8Array(16)));
  const record = salt + ':' + await derive(pin,salt);
  if (window.localStorage.getItem(key) !== expected) throw Error('pin-changed');
  window.localStorage.setItem(key,record);
  if (window.localStorage.getItem(key) !== record) throw Error('pin-write');
}

export async function hasPinSet() {
  if (!browser) return native.hasPinSet();
  if (window.localStorage.getItem(key) !== null) return true;
  return native.hasPinSet().catch(()=>false);
}
async function checkPin(pin:string) {
  if (!browser) return nativePin('verify',pin);
  const stored = window.localStorage.getItem(key);
  if (stored === null) return (await native.hasPinSet()) && nativePin('verify',pin);
  if (!/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(stored)) return false;
  const [salt,expected] = stored.split(':');
  const actual = await derive(pin,salt);
  let diff = 0;
  for(let i=0;i<expected.length;i++) diff |= expected.charCodeAt(i) ^ actual.charCodeAt(i);
  return diff === 0 && window.localStorage.getItem(key) === stored;
}
async function createPin(pin:string) {
  if (!browser) { await nativePin('set',pin); return; }
  if (await hasPinSet()) throw Error('pin-exists');
  await writeWeb(pin,null);
}
async function rotatePin(current:string,next:string) {
  if (!browser) return nativePin('change',current,next);
  const stored = window.localStorage.getItem(key);
  if (stored === null) return (await native.hasPinSet()) && nativePin('change',current,next);
  if (!await checkPin(current)) return false;
  await writeWeb(next,stored);
  return true;
}
async function removePin() {
  try {
    if (!browser || window.localStorage.getItem(key) === null) {
      await native.clearPin();
      await assertNativePinRemoved();
    } else {
      window.localStorage.removeItem(key);
      if (window.localStorage.getItem(key) !== null) throw Error('pin-removal-unverified');
    }
  } catch {
    throw Error('pin-removal-unverified');
  }
}

// A write cannot be cancelled once SecureStore has accepted it. Hold the lock
// through read-back instead of reporting a false timeout and racing a retry.
let busy = false;
async function exclusive<T>(task:()=>Promise<T>):Promise<T>{
  if(busy) throw Error('pin-busy');
  busy=true;
  try { return await task(); } finally { busy=false; }
}
export const setPin=(pin:string)=>exclusive(()=>createPin(pin));
export const verifyPin=(pin:string)=>exclusive(()=>checkPin(pin));

export async function getPinLockoutRemainingMs(): Promise<number> {
  const { lockedUntil } = await native.getPinAttemptState();
  return Math.max(0, lockedUntil - Date.now());
}

// Keep the cooldown check, verification and failure accounting in one exclusive operation.
export function verifyExportPin(pin: string) {
  return exclusive(async () => {
    const remainingMs = await getPinLockoutRemainingMs();
    if (remainingMs > 0) return { ok: false, remainingMs, attemptsLeft: 0 };
    if (await checkPin(pin)) {
      if (browser) await native.resetPinFailures();
      return { ok: true, remainingMs: 0, attemptsLeft: native.PIN_MAX_ATTEMPTS };
    }
    const attempt = await native.registerPinFailure();
    return {
      ok: false,
      remainingMs: Math.max(0, attempt.lockedUntil - Date.now()),
      attemptsLeft: attempt.attemptsLeft,
    };
  });
}

export const changePin=(current:string,next:string)=>exclusive(()=>rotatePin(current,next));
export const clearPin=()=>exclusive(removePin);
export const removeVerifiedPin=(pin:string)=>exclusive(async()=>{
  if(!await checkPin(pin)) return false;
  await removePin();
  return true;
});
