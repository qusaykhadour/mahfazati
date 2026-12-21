# Mahfazati v4.5.1 — Architecture Overview

> Release candidate `v4.5.1` · `versionCode 32` · 2026-12-22. Publication requires owner approval.

## Runtime and navigation

- Expo SDK 58, React Native 0.88.1, TypeScript, Hermes, and Expo Router.
- Phone navigation exposes five tabs; responsive layouts provide a navigation rail and master-detail presentation on wider screens.
- Arabic and English direction and text layout derive from the app locale. The app does not force the device's global RTL setting.
- `src/theme/design-tokens.ts` defines Modern Ink & Jade (`#F7FAF8` to `#EFF6F2`) and Deep Obsidian & Emerald Glow. Tinted controls and cards share semantic foregrounds tested over their composited backgrounds.
- Typography ships local font files only (`src/theme/local-fonts.ts` → `assets/fonts/`): Plex 400/500/600/700, Inter for tabular figures, Mono 500 for recovery. No font provider and no network request.
- Icons are the approved Lucide vectors drawn at 24×24 with a 1.75 stroke in `src/components/AppIcon.tsx`; the legacy emoji map is kept only as a compatibility bridge.

## Data and security boundaries

- Offline-first personal finance data stays on the device. There is no account service, sync backend, analytics, or financial-data upload.
- The live UI ledger follows `store.tsx` → `storage.ts`: an encrypted payload in AsyncStorage, serialized as a complete ledger on save. AES-256-CTR and HMAC-SHA256 protect that payload.
- Standard `expo-sqlite` with WAL supplies initialization/schema, repositories, migrations and the key-envelope core. Its field-level encryption is infrastructure; SQLite is not the live ledger. SQLCipher is not used. A schema file does not establish migration of the UI records.
- Key material is protected by Android Keystore-backed storage. PIN and optional biometrics remain separate; backup and recovery paths retain their existing formats.
- Frozen crypto modules remain unchanged in `v4.1.0` (zero diff): `src/lib/crypt.ts`, `src/lib/pin-crypto.ts`, and `src/db/sqlite-crypto.ts`.

## Search and exchange rates

- Arabic search normalization is local and only affects matching; stored user text is not rewritten.
- Automatic exchange-rate refresh uses a durable shared 30-minute attempt lock, written before a request. Lock-storage failure blocks the automatic request; a network failure preserves the last valid rates.
- New Syrian pound rates are accepted below `1000`; old-scale values at or above that threshold are rejected without automatic rescaling.

## Data lifecycle and responsive UX

- Space deletion settles the active space and database state atomically, avoiding a transient first-run screen when another space remains.
- Forms and settings adapt to tablets with keyboard-aware layouts, touch targets, and inline accordion sections.
- The live web preview uses `src/lib/web-ledger.ts` to store AES-GCM ciphertext via AsyncStorage and a non-exportable key in IndexedDB. Test runners bypass the browser adapter. Clearing site data can remove both.
- `src/lib/update-checker.ts` checks stable releases. An explicit user action opens the official release in an external browser. There is no package installer.

## Presentation layer

- 22 screens and 52 modal/sheet surfaces share one window stack: `src/lib/modal-layers.ts` gives confirmation and scrim ownership to the top window only, closes the child before its parent, restores focus, traps `Tab` on web and honours reduced motion.
- Decorative SVG stays out of the accessibility tree on both targets: `accessible={Platform.OS === 'web' ? undefined : false}` plus `aria-hidden` on web, because `react-native-svg` spreads remaining props onto the DOM `<svg>`.
- Money math never leaves integer units: wealth aggregation is `BigInt` end to end (half-away-from-zero rounding), and displayed shares use the largest-remainder method (`src/lib/whole-percentages.ts`) so they total exactly 100%.
- The static site (`docs/index.html`) and the interactive preview (`docs/demo.html`) use bundled styles, scripts and fonts — no external resource, cookie or analytics.
