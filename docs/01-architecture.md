# Mahfazati v4.0.0 — Architecture Overview

> Release: `v4.0.0` · `versionCode 19` · 2026-12-16

## Runtime and navigation

- Expo SDK 58, React Native 0.88.1, TypeScript, Hermes, and Expo Router.
- Phone navigation exposes five tabs; responsive layouts provide a navigation rail and master-detail presentation on wider screens.
- Arabic and English direction and text layout derive from the app locale. The app does not force the device's global RTL setting.
- Theme values are centralized in `src/theme/design-tokens.ts`: Deep Teal for light mode and Royal Sapphire for dark mode.

## Data and security boundaries

- Offline-first personal finance data stays on the device. There is no account service, sync backend, analytics, or financial-data upload.
- SQLite uses standard `expo-sqlite` with WAL; sensitive fields are encrypted in the app with AES-256-CTR and HMAC-SHA256. SQLCipher is not used.
- Key material is protected by Android Keystore-backed storage. PIN and optional biometrics remain separate; backup and recovery paths retain their existing formats.
- Frozen crypto modules remain unchanged in `v4.0.0`: `src/lib/crypt.ts`, `src/lib/pin-crypto.ts`, and `src/db/sqlite-crypto.ts`.

## Search and exchange rates

- Arabic search normalization is local and only affects matching; stored user text is not rewritten.
- Automatic exchange-rate refresh uses a durable shared 30-minute attempt lock, written before a request. Lock-storage failure blocks the automatic request; a network failure preserves the last valid rates.
- New Syrian pound rates are accepted below `1000`; old-scale values at or above that threshold are rejected without automatic rescaling.

## Data lifecycle and responsive UX

- Space deletion settles the active space and database state atomically, avoiding a transient first-run screen when another space remains.
- Forms and settings adapt to tablets with keyboard-aware layouts, touch targets, and inline accordion sections.
- `versionCode` is 19. No new runtime permission or network scope was introduced for this release.
