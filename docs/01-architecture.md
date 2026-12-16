# Mahfazati v4.1.0 — Architecture Overview

> Release: `v4.1.0` · `versionCode 20` · 2026-12-17

## Runtime and navigation

- Expo SDK 58, React Native 0.88.1, TypeScript, Hermes, and Expo Router.
- Phone navigation exposes five tabs; responsive layouts provide a navigation rail and master-detail presentation on wider screens.
- Arabic and English direction and text layout derive from the app locale. The app does not force the device's global RTL setting.
- Theme values are centralized in `src/theme/design-tokens.ts`, and the shipped identity is **Ink & Jade**: ink-teal surfaces (`#103843` hero, `#142130` dark cards) with a jade accent (`#09675E` light, `#80D6C6` dark).
- Typography ships local font files only (`src/theme/local-fonts.ts` → `assets/fonts/`): Plex 400/500/600/700, Inter for tabular figures, Mono 500 for recovery. No font provider and no network request.
- Icons are the approved Lucide vectors drawn at 24×24 with a 1.75 stroke in `src/components/AppIcon.tsx`; the legacy emoji map is kept only as a compatibility bridge.

## Data and security boundaries

- Offline-first personal finance data stays on the device. There is no account service, sync backend, analytics, or financial-data upload.
- SQLite uses standard `expo-sqlite` with WAL; sensitive fields are encrypted in the app with AES-256-CTR and HMAC-SHA256. SQLCipher is not used.
- Key material is protected by Android Keystore-backed storage. PIN and optional biometrics remain separate; backup and recovery paths retain their existing formats.
- Frozen crypto modules remain unchanged in `v4.1.0` (zero diff): `src/lib/crypt.ts`, `src/lib/pin-crypto.ts`, and `src/db/sqlite-crypto.ts`.

## Search and exchange rates

- Arabic search normalization is local and only affects matching; stored user text is not rewritten.
- Automatic exchange-rate refresh uses a durable shared 30-minute attempt lock, written before a request. Lock-storage failure blocks the automatic request; a network failure preserves the last valid rates.
- New Syrian pound rates are accepted below `1000`; old-scale values at or above that threshold are rejected without automatic rescaling.

## Data lifecycle and responsive UX

- Space deletion settles the active space and database state atomically, avoiding a transient first-run screen when another space remains.
- Forms and settings adapt to tablets with keyboard-aware layouts, touch targets, and inline accordion sections.
- `versionCode` is 20. No new runtime permission or network scope was introduced for this release.

## Presentation layer

- 22 screens and 52 modal/sheet surfaces share one window stack: `src/lib/modal-layers.ts` gives confirmation and scrim ownership to the top window only, closes the child before its parent, restores focus, traps `Tab` on web and honours reduced motion.
- Decorative SVG stays out of the accessibility tree on both targets: `accessible={Platform.OS === 'web' ? undefined : false}` plus `aria-hidden` on web, because `react-native-svg` spreads remaining props onto the DOM `<svg>`.
- Money math never leaves integer units: wealth aggregation is `BigInt` end to end (half-away-from-zero rounding), and displayed shares use the largest-remainder method (`src/lib/whole-percentages.ts`) so they total exactly 100%.
- The static site (`docs/index.html`) and the interactive preview (`docs/demo.html`) embed their own styles, scripts and fonts — no external resource, cookie or analytics.
