import { Platform } from 'react-native';
import * as native from './pin-crypto';
export {
  buildMfzFileName, decryptBackupFromMfz, encryptBackupToMfz,
  MFZ_KDF_ITERATIONS, PIN_MAX_LENGTH, PIN_MIN_LENGTH, PIN_MAX_ATTEMPTS,
  passphraseStrength, validateBackupPassphrase, validatePinFormat,
  getPinAttemptState, registerPinFailure, resetPinFailures,
  type PinAttemptState, type BackupPassphraseReason,
} from './pin-crypto';

// Web preview has no Android Keystore. Store a salt and verifier only, never the PIN.
const browser = Platform.OS === 'web' && typeof window !== 'undefined';
const key = 'mahfazati.web.pin.verifier.v1';
const hex = (bytes: Uint8Array) => Array.from(bytes, b=>b.toString(16).padStart(2,'0')).join('');

export async function boundedPinTask<T>(operation: Promise<T>, delay = 15000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([operation,new Promise<never>((_,reject)=>{
      timer = setTimeout(()=>reject(new Error('pin-timeout')),delay);
    })]);
  } finally { if (timer !== undefined) clearTimeout(timer); }
}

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
export async function verifyPin(pin:string) {
  if (!browser) return native.verifyPin(pin);
  const stored = window.localStorage.getItem(key);
  if (stored === null) return native.verifyPin(pin);
  if (!/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(stored)) return false;
  const [salt,expected] = stored.split(':');
  const actual = await derive(pin,salt);
  let diff = 0;
  for(let i=0;i<expected.length;i++) diff |= expected.charCodeAt(i) ^ actual.charCodeAt(i);
  return diff === 0 && window.localStorage.getItem(key) === stored;
}
export async function setPin(pin:string) {
  if (!browser) return native.setPin(pin);
  if (await hasPinSet()) throw Error('pin-exists');
  await writeWeb(pin,null);
}
export async function changePin(current:string,next:string) {
  if (!browser) return native.changePin(current,next);
  const stored = window.localStorage.getItem(key);
  if (stored === null) return native.changePin(current,next);
  if (!await verifyPin(current)) return false;
  await writeWeb(next,stored);
  return true;
}
export async function clearPin() {
  if (!browser || window.localStorage.getItem(key)===null) return native.clearPin();
  window.localStorage.removeItem(key);
}
