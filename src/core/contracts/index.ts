/**
 * عقود النواة (Core Contracts) — WS-0
 *
 * هذه الأنواع هي العقد الثابتة بين الميزات (features) والنواة (core).
 * أي تغيير هنا يُعدّ كسراً للعقد ويتطلب موافقة صريحة.
 */

export type Hex = string & { readonly __brand: unique symbol };
export type UnixMs = number & { readonly __brand: unique symbol };

export type KeyMaterial = {
  keyId: string;
  enc: Uint8Array;
  mac: Uint8Array;
  epoch: number;
};

export type KeySource = {
  getActiveKeyMaterial(spaceId: string): Promise<KeyMaterial>;
  getKeyEpoch(): number;
};

export type SessionKeyPurpose = 'encrypt' | 'decrypt' | 'sign' | 'verify';

export type ClearReason =
  | 'background'
  | 'lock'
  | 'logout'
  | 'pin-change'
  | 'epoch-bump'
  | 'tamper'
  | 'test';

export type UnlockFailure =
  | 'wrong-pin'
  | 'locked-out'
  | 'keys-unavailable'
  | 'tamper'
  | 'epoch-mismatch'
  | 'cancelled';

export type UnlockResult =
  | { ok: true; epoch: number }
  | { ok: false; reason: UnlockFailure; retryAfterMs?: number };

export type MigrationStage =
  | 'idle'
  | 'preparing'
  | 'running'
  | 'verifying'
  | 'committed'
  | 'rolled-back'
  | 'failed';

export type EnvelopeV1 = {
  v: 1;
  alg: 'AES-256-CTR-HMAC-SHA256';
  kid: string;
  iv: Hex;
  ct: Hex;
  mac: Hex;
  createdAt: UnixMs;
  purpose: SessionKeyPurpose;
};

export type ExportReason = 'user-request' | 'auto-daily' | 'pre-restore' | 'migration' | 'test';

export type SnapshotResult = {
  ok: boolean;
  path?: string;
  spaceId: string;
  reason: ExportReason;
  createdAt: UnixMs;
  sizeBytes: number;
  error?: string;
};

export type NudgeState = {
  lastShownAt: UnixMs | null;
  dismissCount: number;
  snoozedUntil: UnixMs | null;
};

export type RawRecord = {
  id: string;
  spaceId: string;
  table: string;
  data: Uint8Array;
  rowMac: Hex;
  createdAt: UnixMs;
};

export type CachedRecord = RawRecord & {
  decrypted: unknown;
  expiresAt: UnixMs;
};

export type NormalizedQuery = {
  sql: string;
  params: unknown[];
  tables: string[];
  spaceId: string;
};

export type RateQuote = {
  currency: string;
  market: 'parallel' | 'official';
  buy: number;
  sell: number;
  source: string;
  manual: boolean;
  at: UnixMs;
};

export type InsightEvidence = {
  kind: 'count' | 'sum' | 'ratio' | 'trend' | 'anomaly';
  metric: string;
  value: number;
  window: { from: UnixMs; to: UnixMs };
  spaceId: string;
};

export type Insight = {
  id: string;
  kind: 'spending' | 'income' | 'savings' | 'debt' | 'fx' | 'budget' | 'pattern';
  title: string;
  description: string;
  severity: 'info' | 'warning' | 'critical';
  evidence: InsightEvidence[];
  actionable: boolean;
  createdAt: UnixMs;
};

export type SettingsSectionDescriptor = {
  id: string;
  label: string;
  order: number;
  featureFlag: string;
  component: React.ComponentType<{ spaceId: string; requestBackup?: () => void }>;
};

export type MigrationContext = {
  spaceId: string;
  fromVersion: number;
  toVersion: number;
  dryRun: boolean;
  now: () => UnixMs;
};

export type Migration = {
  id: string;
  description: string;
  up: (ctx: MigrationContext) => Promise<void>;
  down?: (ctx: MigrationContext) => Promise<void>;
  runOrder: number;
};

export type TranslationBundle = {
  locale: string;
  namespace: string;
  messages: Record<string, string>;
};

export interface LegacyRateProvider {
  id: string;
  priority: number;
  getQuotes(currencies: string[]): Promise<RateQuote[]>;
}

export interface AtomicSnapshotWriter {
  createVerifiedSnapshot(reason: ExportReason, spaceIds?: string[]): Promise<SnapshotResult>;
  hasVerifiedBackupForAllSpaces(spaceIds: string[]): Promise<boolean>;
}

export interface CacheReader {
  get(query: NormalizedQuery): Promise<CachedRecord | null>;
  set(query: NormalizedQuery, record: CachedRecord): Promise<void>;
  invalidate(spaceId: string, table?: string): Promise<void>;
};