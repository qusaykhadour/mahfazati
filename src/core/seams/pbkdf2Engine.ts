/**
 * محرك PBKDF2 الافتراضي (Default PBKDF2 Engine) — WS-0
 *
 * يفوض إلى `pbkdf2Hex` من `crypt.ts` لتنفيذ RFC 8018.
 */

import { pbkdf2Hex } from '../../lib/crypt';

let injectedEngine: ((passwordHex: string, saltHex: string, rounds: number, dkLenBytes: number) => Promise<string>) | null = null;

/** يحقن بديلاً للاختبارات */
export function setPbkdf2EngineForTests(
  engine: ((passwordHex: string, saltHex: string, rounds: number, dkLenBytes: number) => Promise<string>) | null
): void {
  injectedEngine = engine;
}

/** يحصل على محرك PBKDF2 الحالي */
export function getPbkdf2Engine() {
  if (injectedEngine) return injectedEngine;

  return async (
    passwordHex: string,
    saltHex: string,
    rounds: number,
    dkLenBytes: number
  ): Promise<string> => {
    return pbkdf2Hex(passwordHex, saltHex, rounds, dkLenBytes);
  };
}

/** إعادة الضبط للاختبارات */
export function __resetPbkdf2EngineForTests(): void {
  injectedEngine = null;
}