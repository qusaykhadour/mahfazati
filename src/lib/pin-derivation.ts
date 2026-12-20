import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { getPbkdf2Engine, sha256Bytes } from '../core/seams/pbkdf2Engine';
import { timingSafeEqualHex, toHex, utf8ToBytes } from './crypt';
import { PIN_KDF_ROUNDS, MFZ_MAX_ROUNDS, validatePinFormat, resetPinFailures } from './pin-crypto';

const KEY = 'mahfazati.pin.v1';
type RecordV1 = { salt:string; hash:string; rounds:number; createdAt:string; kdf?:'pbkdf2-sha256' };

// Legacy records hash the ASCII hex representation of both pads and the message.
// Retain this byte format only for verifying pre-upgrade PINs.
export async function legacyPinHash(pin:string,salt:string,rounds:number):Promise<string> {
  const block = new Uint8Array(64);
  block.set(utf8ToBytes(pin));
  const pad = (mask:number) => utf8ToBytes(toHex(block.map(b=>b^mask)));
  const inner=pad(0x36), outer=pad(0x5c);
  const buffer=new Uint8Array(192);
  const digits=utf8ToBytes('0123456789abcdef');
  const digest=(prefix:Uint8Array,input:Uint8Array)=>{
    buffer.set(prefix);
    for(let i=0;i<32;i++){
      buffer[128+2*i]=digits[input[i]>>>4];
      buffer[129+2*i]=digits[input[i]&15];
    }
    return sha256Bytes(buffer);
  };
  buffer.set(inner);
  buffer.set(utf8ToBytes(salt+'00000001'),128);
  let u=digest(outer,sha256Bytes(buffer.subarray(0,168)));
  const result=u.slice();
  for(let i=1;i<rounds;i++){
    if(i%256===0) await new Promise<void>(resolve=>setTimeout(resolve,0));
    u=digest(outer,digest(inner,u));
    for(let j=0;j<32;j++) result[j]^=u[j];
  }
  return toHex(result);
}

const read=()=>SecureStore.getItemAsync(KEY);
export async function assertNativePinRemoved(): Promise<void> {
  // hasPinSet() treats an unreadable or malformed record as absent.
  if (await read() !== null) throw Error('pin-removal-unverified');
}
function parse(raw:string):RecordV1 {
  let r: RecordV1;
  try { r = JSON.parse(raw); } catch { throw Error('pin-record-invalid'); }
  if (!r || typeof r.salt!=='string' || typeof r.hash!=='string' ||
      !/^[a-f0-9]{32}$/i.test(r.salt) || !/^[a-f0-9]{64}$/i.test(r.hash) ||
      !Number.isInteger(r.rounds) || r.rounds<1 || r.rounds>MFZ_MAX_ROUNDS ||
      (r.kdf!==undefined && r.kdf!=='pbkdf2-sha256')) throw Error('pin-record-invalid');
  return r;
}
type PinModule = {derive(pin:string,salt:string,rounds:number):Promise<string>};
async function derive(pin:string,salt:string,rounds:number) {
  if(Platform.OS==='android' && Number(Platform.Version)>=26){
    const {requireOptionalNativeModule}=require('expo') as typeof import('expo');
    const engine=requireOptionalNativeModule<PinModule>('MahfazatiPin');
    if(engine){
      const hash=await engine.derive(pin,salt,rounds);
      if(!/^[a-f0-9]{64}$/.test(hash)) throw Error('pin-derive-failed');
      return hash;
    }
  }
  return getPbkdf2Engine()(toHex(utf8ToBytes(pin)),salt,rounds,32,{yieldInterval:512});
}
export async function nativePinRevision() {
  const raw = await read();
  return raw === null ? null : parse(raw).salt;
}

export type PreparePin = (from: string, to: string) => Promise<void>;
async function write(pin:string,expected:string|null,createdAt?:string,prepare?:PreparePin) {
  const salt=toHex(await Crypto.getRandomBytesAsync(16));
  const hash=await derive(pin,salt,PIN_KDF_ROUNDS);
  const record=JSON.stringify({salt,hash,kdf:'pbkdf2-sha256',rounds:PIN_KDF_ROUNDS,createdAt:createdAt||new Date().toISOString()});
  if (prepare && expected) await prepare(parse(expected).salt, salt);
  if(await read()!==expected) throw Error('pin-changed');
  await SecureStore.setItemAsync(KEY,record,{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY});
  if(await read()!==record) throw Error('pin-store-failed');
}
export async function nativePin(operation:'set'|'verify'|'change',pin:string,next?:string,prepare?:PreparePin):Promise<boolean>{
  const raw=await read();
  if(operation==='set'){
    if(raw!==null) throw Error('pin-exists');
    if(!validatePinFormat(pin)||pin.length<6) throw Error('pin-format');
    await write(pin,null);
  }else{
    if(!raw || !validatePinFormat(pin)) return false;
    const r=parse(raw);
    const hash=await (r.kdf ? derive : legacyPinHash)(pin,r.salt,r.rounds);
    if(!timingSafeEqualHex(hash,r.hash) || await read()!==raw) return false;
    if(operation==='change'){
      if(!next || !validatePinFormat(next)||next.length<6) return false;
      await write(next, raw, r.createdAt, prepare);
    }else if(!r.kdf || r.rounds<PIN_KDF_ROUNDS){
      await write(pin,raw,r.createdAt);
    }
  }
  await resetPinFailures();
  return true;
}
