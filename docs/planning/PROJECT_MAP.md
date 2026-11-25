# PROJECT MAP — محفظتي v3.0

Responsibility map. Existing structure plus v3.0 additions (marked NEW/CHANGED).

```
mahfazati/
├── app.json                     # Expo config (version 3.0.0, edgeToEdge, plugins) — CHANGED
├── package.json                 # Version lock (single source of truth) — CHANGED
├── tsconfig.json / jest.config.js
├── docs/planning/  (PROJECT_BRIEF.md / SPEC.md / TASKS.md / PROJECT_MAP.md / STATE.md)   # v3.0 planning — moved out of the root after 3.0.0
├── .github/workflows/ci.yml     # typecheck+tests on push/PR, release APK artifact, signed on v* tags
├── docs/
│   ├── ai-system/               # Engineering constitution (adapted to Expo/TS) — read first
│   ├── 01-workplan.md           # Current plan + phase statuses — updated every slice
│   ├── 02-progress-log.md       # Append after every work step (failures too)
│   ├── 03-decisions.md          # Owner decisions — change only with explicit approval
│   ├── 04-file-map.md           # Legacy file map — keep in sync
│   └── 05-ideas-backlog.md      # Deferred ideas
├── scripts/
│   ├── check-i18n.js            # NEW — CI missing-key guard for i18n catalogs
│   ├── gen-icons.mjs / build-apk.bat / mirror.init.gradle
├── maestro/                     # UI smoke flows (probe.yaml, flow.yaml) — extended at release
└── src/
    ├── app/                     # Expo Router routes (one file per screen)
    │   ├── _layout.tsx          # Root navigators + i18n provider + notifications init — CHANGED
    │   ├── index.tsx            # Dashboard + budgets strip + exposure card + due banner — CHANGED
    │   ├── accounts|account-form|debts|debt-form|goal-form|onboarding|savings|settings|tx-edit|tx-new|reports.tsx  # CHANGED per TASKS
    │   ├── budgets.tsx / budget-form.tsx             # NEW (slice #4)
    │   └── recurring.tsx / recurring-form.tsx        # NEW (slice #5)
    ├── components/              # Reusable UI (LockGate, Logo, PieChart, SplashIntro, TabBar, TxForm, ui)
    │   └── LineChart.tsx        # NEW — pure-data line chart (slice #10)
    └── lib/
        ├── types.ts             # All types (single source of truth) — CHANGED (budgets/recurring/archive)
        ├── money.ts             # Minor-unit money math (tested)
        ├── crypt.ts             # AES-256-CTR + HMAC, v1/v2 key derivation — CHANGED (#3)
        ├── migration.ts         # NEW — v1→v2 blob migration with backup + fallback (#3)
        ├── storage.ts           # AsyncStorage load/save (encrypted) — CHANGED (#3, #4, #5, #8)
        ├── store.tsx            # Single store (screens read this) — CHANGED (#4, #5, #8)
        ├── selectors.ts         # Pure derived numbers (budget spend, netting, exposure, monthly agg) — CHANGED
        ├── rates.ts             # sp-today fetch + manual fallback
        ├── notifications.ts     # NEW — local due-date reminders (#6)
        ├── export.ts            # NEW — CSV (BOM) + PDF (expo-print) + share (#9)
        ├── backups.ts           # Encrypted export/import (used by migration backup)
        ├── security.ts          # Lock/PIN logic
        ├── theme.ts             # ONLY place colors exist (light+dark tokens) — CHANGED (#2)
        ├── i18n/                # NEW — index.tsx provider, ar.json, en.json (#1)
        └── __tests__/           # crypt, money, migration, exposure + slice tests
```

Principles enforced by this map: screens read one store; derived numbers live in pure selectors (unit-testable without React); colors only in `theme.ts`; all amounts integer minor units; `android/`/`ios/` are CNG-generated, never hand-edited.
