// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * v4.6.4 regression test — simulates Android/Hermes where `globalThis.crypto.subtle`
 * does not exist. Proves that:
 *  1. `bootstrapCore` + `runSwarmMigrations` succeed without Web Crypto `subtle`.
 *  2. Every stored `_swarm_migrations` checksum matches standard SHA-256 byte-for-byte.
 *  3. Full PIN lifecycle (`setPin` -> `verifyPin` -> `changePin` -> `removeVerifiedPin`)
 *     succeeds behind `ensurePinReady()` when `crypto.subtle` is absent.
 *  4. Bootstrap failure raises `PinBootstrapError` (`message === 'pin-bootstrap-unavailable'`)
 *     preserving a sanitized `reason` code.
 */
import { createHash } from 'node:crypto';
import type { SqliteHandle } from '../../db/schema';

const secureData = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 0,
  getItemAsync: jest.fn(async (k: string) => secureData.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => {
    secureData.set(k, v);
  }),
  deleteItemAsync: jest.fn(async (k: string) => {
    secureData.delete(k);
  }),
}));

jest.mock('react-native', () => ({
  Platform: { OS: 'android', Version: 36 },
  AppState: {
    currentState: 'active',
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  },
}));

jest.mock('expo-sqlite', () => ({}));
jest.mock('expo', () => ({ requireOptionalNativeModule: () => null }));

function createMigrationTestDb(): {
  handle: SqliteHandle;
  swarmMigrations: Map<string, { description: string; run_order: number; checksum: string }>;
} {
  const swarmMigrations = new Map<string, { description: string; run_order: number; checksum: string }>();
  const envelopeRows = new Map<string, Record<string, unknown>>();

  const handle: SqliteHandle = {
    execAsync: jest.fn(async () => undefined),
    runAsync: jest.fn(async (sql: string, params: (string | number | null)[] = []) => {
      if (sql.includes('INSERT INTO _swarm_migrations')) {
        const [id, description, runOrder, , checksum] = params;
        swarmMigrations.set(String(id), {
          description: String(description),
          run_order: Number(runOrder),
          checksum: String(checksum),
        });
        return { lastInsertRowId: 1, changes: 1 };
      }
      if (sql.includes('INSERT OR REPLACE INTO key_envelope_state')) {
        const [space_id, state, env_json, canary_json, salt_pin, rounds, pin_upgrade_offered, updated_at_ms] = params;
        envelopeRows.set(String(space_id), {
          space_id,
          state,
          env_json,
          canary_json,
          salt_pin,
          rounds,
          pin_upgrade_offered,
          updated_at_ms,
        });
        return { lastInsertRowId: 1, changes: 1 };
      }
      if (sql.includes('DELETE FROM key_envelope_state')) {
        envelopeRows.delete(String(params[0]));
        return { lastInsertRowId: 0, changes: 1 };
      }
      return { lastInsertRowId: 0, changes: 0 };
    }),
    getAllAsync: (async <T>(sql: string) => {
      if (sql.includes('FROM _swarm_migrations')) {
        return Array.from(swarmMigrations.entries()).map(([id, row]) => ({
          id,
          checksum: row.checksum,
        })) as T[];
      }
      if (sql.includes('FROM key_envelope_state')) {
        return Array.from(envelopeRows.values()) as T[];
      }
      return [] as T[];
    }) as SqliteHandle['getAllAsync'],
    getFirstAsync: (async <T>(sql: string, params: (string | number | null)[] = []) => {
      if (sql.includes('FROM key_envelope_state')) {
        return (envelopeRows.get(String(params[0])) ?? null) as T | null;
      }
      return null;
    }) as SqliteHandle['getFirstAsync'],
  };

  return { handle, swarmMigrations };
}

describe('v4.6.4 Android/Hermes PIN bootstrap & lifecycle (no crypto.subtle)', () => {
  const originalCryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');

  beforeEach(() => {
    secureData.clear();
    // Simulate Android Hermes runtime: no global crypto.subtle
    Object.defineProperty(globalThis, 'crypto', {
      value: undefined,
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    if (originalCryptoDescriptor) {
      Object.defineProperty(globalThis, 'crypto', originalCryptoDescriptor);
    }
  });

  it('runs bootstrapCore and swarm migrations without crypto.subtle with exact SHA-256 checksums', async () => {
    const { bootstrapCore, __resetBootstrapForTests } = await import('../../core/init');
    const { __resetMigrationsForTests } = await import('../../core/registry/migrations');
    const {
      PinBootstrapError,
      ensurePinReady,
      registerPinBootstrap,
      setPin,
      verifyPin,
      changePin,
      removeVerifiedPin,
      hasPinSet,
    } = await import('../pin-access');
    const { setPbkdf2EngineForTests } = await import('../../core/seams/pbkdf2Engine');

    __resetBootstrapForTests();
    __resetMigrationsForTests();
    // Keep KDF fast in unit test while exercising the full derivation/storage contract
    setPbkdf2EngineForTests(async (pw, salt, rounds) =>
      createHash('sha256').update(`${pw}:${salt}:${rounds}`, 'utf8').digest('hex')
    );

    try {
      const { handle, swarmMigrations } = createMigrationTestDb();
      registerPinBootstrap(async () => {
        await bootstrapCore(handle);
      });

      expect((globalThis as { crypto?: unknown }).crypto).toBeUndefined();
      await ensurePinReady();

      expect(swarmMigrations.size).toBeGreaterThanOrEqual(6);
      for (const [id, row] of swarmMigrations.entries()) {
        const expected = createHash('sha256')
          .update(`${id}|${row.description}|${row.run_order}`, 'utf8')
          .digest('hex');
        expect(row.checksum).toBe(expected);
      }

      // Full PIN lifecycle behind ensurePinReady()
      expect(await hasPinSet()).toBe(false);
      await setPin('135790');
      expect(await hasPinSet()).toBe(true);
      expect(await verifyPin('135790')).toBe(true);
      expect(await verifyPin('246802')).toBe(false);
      expect(await changePin('135790', '246802')).toBe(true);
      expect(await verifyPin('135790')).toBe(false);
      expect(await verifyPin('246802')).toBe(true);
      expect(await removeVerifiedPin('246802')).toBe(true);
      expect(await hasPinSet()).toBe(false);

      // Failure path preserves sanitized reason inside PinBootstrapError
      registerPinBootstrap(async () => {
        throw new TypeError('sqlite-open-failed');
      });
      await expect(ensurePinReady()).rejects.toBeInstanceOf(PinBootstrapError);
      try {
        await ensurePinReady();
      } catch (err) {
        expect(err).toBeInstanceOf(PinBootstrapError);
        expect((err as Error).message).toBe('pin-bootstrap-unavailable');
        expect((err as { reason?: string }).reason).toBe('TypeError:sqlite-open-failed');
      }
    } finally {
      setPbkdf2EngineForTests(null);
      __resetBootstrapForTests();
      __resetMigrationsForTests();
    }
  });
});
