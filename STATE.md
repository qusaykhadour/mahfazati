# STATE — محفظتي v3.0

## Last Completed Task
- Phase 0 planning approved by owner 2026-11-24.
- TASKS.md **#0** 2026-11-24: branch `mini-code/v3`, version bumped to `3.0.0` (`package.json` + `app.json`), planning docs committed, typecheck + 23 Jest tests green locally, pushed and PR opened. Bundle ID confirmed verbatim: `com.mahfazati.app`.

## Next Task
- TASKS.md **#1 (part 2)**: migrate remaining screens to `t()` + logical props (I18nManager). Then #2 theme identity.
- BLOCKED for push/PR: no GitHub credentials in this session — owner must use the connect link.
- TASKS.md **#1 (part 1)** 2026-11-24: i18n provider + `ar.json`/`en.json` (92 keys each), `scripts/check-i18n.js` wired into CI, provider mounted in `_layout.tsx`, language switcher in settings. Checks green (i18n 92/92, tsc, 23/23 tests, web export). Remaining: migrate remaining screens to `t()`.

## Decisions Log (last 5, dated)
1. 2026-11-24 — v3 scope: 6 features approved in priority order (budgets, recurring, debt alerts+netting, exposure, PDF/CSV export, archive+charts).
2. 2026-11-24 — Locales: Arabic (default, RTL) + English; visual identity: dark luxury banking, tokens in `theme.ts`.
3. 2026-11-24 — Crypto migration v1→v2 transparent, encrypted backup first, v1 blob kept until success.
4. 2026-11-24 — New first-party deps only: `expo-notifications`, `expo-print`, `expo-sharing` (install at their slices).
5. 2026-11-24 — Version `3.0.0`; stack locked: Expo SDK 58 / RN 0.88 / TS strict; offline-first unchanged.
(Standing owner decisions in `docs/03-decisions.md` remain binding: SYP base, black-market rate default, official rate secondary, 5 currencies, reports aggregated in SYP only.)

## Versions Lock
| Package | Version | Verified |
|---|---|---|
| expo | ~58 | `package.json` (CI green 2026-11-24) |
| react-native | 0.88 | `package.json` |
| typescript | strict, TS 6 line | `tsconfig.json` + CI |

## Data Safety
| Item | Value |
|---|---|
| Collected / shared | None / none |
| New permission (v3) | Post notifications — local debt reminders only |
| Transit | HTTPS read-only rates fetch |

## Last Released Version
- v2 (Phase 1 release-test APK, branch CI artifact; tag `v3.0.0` planned at end of v3).

## Upload-Key Backup Location
- Outside GitHub — with the owner (Play upload key store; never committed).

## Open Issues & UNVERIFIED
- `expo-notifications` behavior in Expo Go vs dev build — verify against SDK 58 docs at slice #6 (`UNVERIFIED` until then).
- Bundle ID in `app.json` to confirm verbatim at task #0.
- Branch push requires the owner's GitHub connection (same as Phase 1 flow).
