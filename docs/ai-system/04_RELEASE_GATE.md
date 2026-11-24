# Release Gate (Run after a clean `03_PRE_RELEASE_AUDIT.md`)

## Preconditions
- Zero open Critical/High audit findings; zero `UNVERIFIED` entries in `STATE.md`.
- Current Play target-API requirement re-verified.

## Build Gate (evidence required, no claims)
1. Bump the Android `versionCode` above `Last Released versionCode` in `STATE.md`; set the new `version` in `package.json` + `app.json` (they must match).
2. `npx tsc --noEmit && npm test` — green.
3. `npx expo prebuild` + Gradle `assembleRelease` (or `npx eas-cli build --profile production`) — green, APK/AAB actually produced.
4. Install the RELEASE build on a real device: cold start, main flow, encryption unlock, Arabic locale + RTL, dark mode, process death.
5. Storage migration test (if the AsyncStorage schema or encryption format changed): old data opens, is re-encrypted or read compatibly.
6. `zipalign -c -P 16 -v 4 app-release.apk` (if native libs exist; otherwise N/A).
7. Confirm `mapping.txt` is produced and archived (when JS minification is enabled).

## Play Console Checklist
- App Access: if any feature is behind login, provide working demo credentials (or full access instructions) — a top rejection cause.
- Data Safety form matches the `STATE.md` SDK inventory exactly (including transitive SDK collection and `AD_ID`).
- Privacy Policy URL live (in-app + Console); Account Deletion URL live and works without the app (if auth exists).
- Complete every App content questionnaire shown (ads, content rating, target audience, data safety, and any encryption/export declaration).
- Submit any restricted-permission declaration form; store listing, screenshots, and release notes ready.

## Ship
- Tag `vX.Y.Z` -> CI produces signed `.aab` + `.apk` + `mapping.txt`.
- Upload `.aab`; staged rollout 10% -> 50% -> 100%.
- Monitor the pre-launch report, Android Vitals (crash/ANR), and reviews for 48h before expanding.

## After Ship
- Update `STATE.md`: `Last Released versionCode`, release date, archived `mapping.txt` location.
- Rollback rule: halt the rollout on any crash-rate spike; ship a hotfix slice with an incremented `versionCode`.
- Keep an offline backup of the upload key and its credentials (never in the repo).
- New features/maintenance re-enter the loop via `02_EXECUTION_LOOP.md` + Change Control.