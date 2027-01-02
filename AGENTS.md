This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Current state

- Release `4.6.10`, `versionCode 43` (January 2, 2027). `app.json` is the single source of truth. Owner approval is required before committing, pushing, tagging or publishing. Tagged builds require release credentials, V1/V2 verification, verified manifests and 16 KB alignment.
- Launch and lock share `WalletMark`. Tabs and Settings stay opaque on the themed canvas (dark `#0D1715`). `BalanceSummaryCard` shares presentation, never account and savings totals. `ChartReveal` clips only the plotted data for `motion.duration.chartReveal` (520 ms); skip clipping for unknown or reduced motion and unmount plots on hide. Keep the earlier audit fixes and SP Today normalization.
- F4 uses the local QA contract in `docs/01-workplan.md` for `qusaykhadour/mahfazati-qa-agents`. Local run: 2,235 tests run across 151 suites: 2,235 passed, 0 failed, 0 skipped. Exercise phone and Redmi Pad 2 (1280x800) in Arabic and English; record device results separately.
- Recover the encrypted ledger journal before profile selection. Resolve staged PIN envelopes against the stored verifier revision before authentication.
- Keep payment writes and restores recoverable. Fail closed on ledger or key read errors. Verify committed envelope state before cleanup and PIN absence after deletion. Convert totals once, allocate by largest remainder and guard integer sums. Export PIN checks include cooldown. Biometric preference indicates hardware support only. The fast backup wait is 45 s.
- `v4.1.0` ships the **Ink & Jade** identity across 22 screens and 52 modal/sheet surfaces: local Plex/Inter/Mono fonts, Lucide vector icons, one window-layer owner (`src/lib/modal-layers.ts`), largest-remainder percentages, and a decorative-SVG fix that keeps the web console clean (`accessible={Platform.OS === 'web' ? undefined : false}`). `v4.0.0` added the five-tab navigation, normalized Arabic search, `Inline Accordion` settings, the durable 30-minute rate-refresh lock and atomic space deletion; `v3.9.2` added the strict auto-lock.
- Offline-first personal finance app (`com.mahfazati.app`): expo-router, TypeScript, Hermes. Live UI ledger: `store.tsx` → `storage.ts`; the default remains the encrypted AsyncStorage payload. The optional row-level SQLite ledger (`src/db/live-ledger.ts`, flag key `mahfazati.ledger.source.v1`, default `async`) is enabled per space after verified migration. Rollback compares the latest snapshot with storage readback before it switches the flag. `expo-sqlite` + WAL supplies initialization/schema, migrations and key-envelope infrastructure (field-level repositories, no SQLCipher).
- M0–M4, the transition hotfix, the silky spring-cascade motion upgrade, `v4.6.3` (`versionCode 36`), and `v4.6.4` (`versionCode 37`, release candidate) are on `main` after explicit owner approval of commit, tag and push: Android/Hermes PIN bootstrap fix (`sha256Hex` in `src/core/registry/migrations.ts`, explicit `PinBootstrapError` and error-cause UI), modal `useMotionReady` gating and unmount `cancelAnimation` cleanups, zero-loss SQLite-to-AsyncStorage rollback with `LiveLedgerCard` in Settings, `LocalInsightsCard` in Reports (strict `hideAmounts` masking), updated docs/SVGs, and refreshed status files. Do not commit, push or tag without explicit owner approval.
- v4.6.4 keeps the existing motion tokens and adds the `Easing.out(Easing.cubic)` curve to modal/FAB/nav/lock `withTiming` calls, a `finished === true` guard on pan dismiss, `useMotionReady` gating for cold-start stability, unmount animation cancellation, 20 s timeouts plus timer cleanup for the live-ledger haptic and atomic-undo suites, `lint` + `check:headers` in CI, Reduce Motion-aware `SplashIntro`, refreshed Ink & Jade comments, and a backup GTS Root R4 pin with a documented rotation plan (strict intermediate pins unchanged). The real-device gate (release APK, p95 measurements on phone and Redmi Pad 2, kill/fill tests, backup round-trip with the previous release) remains pending explicit owner approval.
- RTL/LTR comes from the app language only (`src/lib/rtl.ts`); never call `I18nManager.forceRTL`.
- The printed **Emergency Recovery Key** (v3.9.0) lives in `src/security/recovery/`: Base32 Crockford, 8 groups × 5 characters with a per-group `mod-37` check, the `MFZREC01` seal, atomic `expo-secure-store` storage, a PIN-only gate and an opt-in yearly reminder. No camera and no QR.
- Read `PROJECT_HANDOVER.md` §15 first: current state, ecosystem, frozen files, hard rules, cloud-QA results, roadmap (`v4.1.0` Ink & Jade; post-quantum work is not started).

## Mandatory motion rules for v4.6.10 (versionCode 43)

- Follow `docs/10-motion-performance.md` §§2–4, 6–7 and 13. The target values take precedence over demo CSS. Use only `motion` from `src/theme/design-tokens.ts` for motion parameters. Pass `motion.spring` unchanged to springs, use `motion.duration` for timed effects and reuse `motion.emeraldGlow`. Never duplicate literals in screens.
- Motion values: `motion.spring` {300, 26, 0.9}, `springAccordion` {310, 26, 0.85}, `springSettings` {320, 28, 0.85}, `stagger` { step: 18, maxItems: 5, offset: -6, hero: { offset: 16, duration: 200 } }, `press.scale` 0.97, `settings.unfoldOffset` -8 and `settings.unfoldDuration` 190. Every `withTiming` uses `Easing.out(Easing.cubic)` (Flutter `Curves.easeOutCubic`); never duplicate these literals in screens.
- During M0, install `react-native-gesture-handler` and `expo-haptics` through Expo, remove the gesture handler from `expo.autolinking.exclude`, and wrap the root providers in `GestureHandlerRootView`. Keep Reanimated and Worklets linked. Verify native startup and gestures on device. Follow §3.2 for haptics, with a web no-op and no dependency on feedback for successful actions.
- When `hideAmounts` is true, render exactly `•••••` before mounting any numeric text or counter. Exclude real amounts from the render tree, animated props, accessibility labels, hints and undo messages. Never rely on Blur, opacity or overlays.
- Respect live Reduce Motion changes through the existing `MotionProvider` in `src/components/JadeMotion.tsx`. Default to reduced while unknown. Skip autonomous transforms, stagger, counters and overshoot. Keep direct finger tracking and settle immediately.
- Verify Arabic and English on a 390×844 phone and Redmi Pad 2 at 1280×800 and 800×1280. Measure the inner group once per layout, not per button. Use `containerWidth / visibleTabs.length` on the bar and exclude gaps on the rail. Remeasure on rotation, preserve master-detail and safe areas, and keep touch targets at least 48 dp.

## Frozen files (🔴 never edit)

`src/lib/crypt.ts` · `src/lib/pin-crypto.ts` · `src/db/sqlite-crypto.ts` — new crypto work goes in new modules that consume their interfaces unchanged (see `docs/09-recovery-key.md`).

## Hard compatibility rules

- Never grant `MANAGE_EXTERNAL_STORAGE`. Files go through SAF only; the prebuild guard in `plugins/withTabletFeatures.js` and `scripts/verify-docs-sync.cjs` both fail on it.
- Hardware stays optional: `android:required="false"` for fingerprint, biometrics, camera, telephony, camera.autofocus.
- PIN and biometrics are 100% separate: a PIN works on any device, biometrics are an optional second layer only when a sensor exists. No `biometric.enrolled` condition on any core path.
- No camera and no QR while the `CAMERA` permission stays blocked.
- Fail closed: on an encryption failure, never fall back to plaintext and never generate a new key.


## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Project docs — MANDATORY to read first (docs/)

The project's permanent memory lives in `docs/`. Before doing ANY work:
1. Read `docs/README.md` — the rules binding any agent working on this project.
2. Read `docs/03-decisions.md` — approved decisions (do not change without the owner's consent).
3. Read `docs/01-workplan.md` — the current plan and its phase statuses.
After every work step, append to `docs/02-progress-log.md`. Failures go to its "الأعطال" section.

## Communication rules

- Reply to the owner in fluent Arabic, written right-to-left, with NO Latin letters inline (use Arabic names; technical file names go inside code blocks only).
- Do not start any new feature before the owner approves the plan.
- Run `npx tsc --noEmit` before declaring any task done.

## Skills

Before each work phase, load the matching skill listed in `docs/06-skills.md` (android build, app security, QA checklist are mandatory in their phases).

# Session quality, multi-agent work and automatic handoff at 78–80 turns (Codex CLI / AGENTS.md)

Follow these six rules when working with Codex CLI on free.pirten.com, from assigning tasks to running tests. For long tasks, write `HANDOFF.md` automatically at about 78–80 turns and ask the user to open a new session.

## Six rules for session quality and multi-agent work

1. **Develop and verify in the same session.** Each independent session should cover a real coding task from editing the code to running the tests. Include at least 2 user turns and at least 15 assistant replies and tool calls combined. Keep one-off questions, single-line lookups and small tasks that need no tools in the main session. Never add turns just to reach a threshold.
2. **Give each agent a distinct assignment.** When working in parallel, assign a separate module or subtask to each session and keep the scopes distinct. Avoid sending the same problem or identical prompt to multiple sessions. Duplicate tasks earn no pass reward.
3. **Keep the full context and stay with the same model.** Turn off automatic context compaction in the client. Avoid manual compaction (`/compact`) and switching to a model outside this site midway through a session.
4. **Use an official coding client.** Choose Codex CLI, Claude Code, OpenCode or Cline. Use `/v1/responses` if your client supports Responses. In newer versions of Codex, set `approvals_reviewer = "user"` at the top level of `~/.codex/config.toml`. This gives the user control of approvals and disables `codex-auto-review`, which is unavailable here.
5. **Protect keys, credentials and private code.** Keep real API keys, tokens, PEM private keys, sensitive personal information, code from private company repositories and confidential company or client materials out of prompts, terminal output, logs, unit tests and handoff files. Use the [isolation scripts](https://free.pirten.com/isolation?lang=en) to share only the current project directory.
6. **Hand off early and withdraw sessions carefully.** At about 78–80 turns or 180K–200K tokens of context, follow the steps below to write `HANDOFF.md` and remind the user to open a new session before the 100-call limit. Withdrawing a passed or pending session on the quality page counts as a failure and lowers the pass rate.

## Automatic handoff at 78–80 turns

Each session has a limit of 100 calls and 250K input tokens. Context compaction is disabled on this site. Use the following procedure for long tasks.

1. **Track progress and watch for limits.**
   - Keep track of the total assistant turns, tool calls and context size as you work.
   - During normal development, focus on implementing, verifying and debugging the change without interrupting the task early.

2. **Start the handoff as soon as either threshold is reached.**
   - The current session reaches **78–80 assistant turns and tool calls combined**.
   - The estimated input context approaches **180K–200K tokens**. Start earlier if the session includes long logs or large files.

3. **Write `HANDOFF.md` and stop.**
   - Finish the smallest change in progress, leaving the code in a state that builds or with a clearly identified issue. Avoid starting a large refactor near the limit.
   - Create or replace `HANDOFF.md` in the project root with these five sections.
     1. **Goal and acceptance criteria** — State the intended outcome and how to verify it in one sentence.
     2. **Completed changes** — List exact file paths, key functions or symbols, and what changed.
     3. **Checks and actual results** — Include the commands, passing checks, remaining failures and relevant excerpts from the original errors.
     4. **Remaining work and first action** — Give the next session one to three steps in order.
     5. **Constraints and lessons learned** — Record boundaries and approaches that have already failed.
   - After saving `HANDOFF.md`, tell the user:
     > This session is near the 80-turn handoff point. I saved the progress, changed files and next steps in `HANDOFF.md`. Open a new session and send `Read HANDOFF.md and continue the task.`

4. **Resume in the next session.**
   - When the user asks to continue, read `HANDOFF.md` and the key files it references. Start with the first remaining action and avoid repeating completed work.
   - After all acceptance checks pass, update or clean up `HANDOFF.md` as appropriate.
