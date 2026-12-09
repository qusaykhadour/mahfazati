# Reviewer reply — Google Play review team

Template for a policy rejection or a clarification request on **محفظتي / Mahfazati**
(`com.mahfazati.app`). English, ready to paste into the Play Console "Appeal" / "Reply" field.
Replace everything in `[brackets]`, delete nothing else. Target length: one page.

---

## The template

Dear [Reviewer name],

Thank you for reviewing **Mahfazati** (`com.mahfazati.app`), version [App version], and for the
opportunity to clarify. I would like to explain precisely what the app does, because it is easy to
file it under financial services when it is only a personal notebook.

**1. What the app is.** Mahfazati is a personal, offline-first ledger: the user types in expenses,
income, budgets, debts and savings goals, and the app adds them up and prints a statement. It is
bookkeeping software for one person's own records — the digital equivalent of a paper ledger that
never leaves the drawer.

**2. What the app is not.** It is not a bank, not a lender, not a payment processor, not a wallet,
not a money-transmission service and not an investment or credit-scoring tool. It provides **no
financial features** as Play defines them: it cannot move money, cannot hold a balance for anyone,
cannot open or connect to a bank account, cannot take or give credit, and has no payment or billing
code of any kind. The numbers on screen are values the user typed; the app performs arithmetic on
them and renders files. There is no counterparty, no settlement and no third party involved.

**3. Where the data stays.** All data lives on the device, inside the app's private sandbox, in a
SQLite and JSON store encrypted with AES-256 (key held in the Android Keystore, field-level
encryption plus a per-row MAC). There is no server, no backend, no cloud sync, no user account and
no analytics or crash-reporting SDK. Nothing the user enters is transmitted anywhere, and there is
no data about the user for us to collect, sell or share. Because of that, no account deletion route
is needed: the user can wipe everything from Settings, and uninstalling the app deletes all of it.

**4. Network use.** The app works fully offline. It makes at most two optional HTTPS `GET`
requests, neither carrying any account, identifier, cookie or financial value:
- a public market exchange-rate page (`sp-today.com`), read only when the user taps refresh, with
  rates also enterable manually so the network can be avoided entirely;
- an optional update check against the public GitHub Releases API (`api.github.com`), which has an
  explicit toggle in Settings and **never downloads or installs an APK** — it only opens the release
  page in the browser.

**5. File access.** File access uses the **StorageAccessFramework (SAF)**: the user picks a folder
once through the system folder picker and the app receives only that tree URI, then reads and writes
through `content://` documents inside it. The app's own database and internal backup folder use its
private `FileSystem.documentDirectory`. The app **never** requests `MANAGE_EXTERNAL_STORAGE`, never
requests `READ_`/`WRITE_EXTERNAL_STORAGE` (both are removed at build time in `blockedPermissions`),
and requests no camera, microphone, location, contacts, SMS, call-log or overlay permission. The
declared permissions are internet, local notifications, vibration and biometric unlock only.

**6. Where to verify all of this.**
- Privacy policy: https://qusaykhadour.github.io/mahfazati/
- Public source code (MIT licence): https://github.com/qusaykhadour/mahfazati
- `PRIVACY_POLICY.md` §2 (data never collected), §5 (SAF and storage), §6 (network scope)
- `SECURITY.md` §11–§12 (encrypted store, network scope)
- `app.json`: `allowBackup: false`, `blockedPermissions` (storage, camera, microphone, overlay)

**7. If you need more information.** I can provide, on request and usually the same day:
- the AAB/APK under review, with its build number and signing certificate fingerprint;
- a short walkthrough recording of the exact build, or written test steps;
- demo data instructions: install → the app opens with no account and no PIN → add an account →
  add one expense → open Reports. No login, no credentials and no special access are required,
  because the app has no accounts;
- the versioned source tag for the submitted build, and the Data safety answers exported from the
  console for direct comparison.

I am not asking for an exception to any policy. I am asking for the app to be assessed as what it
is — a local, encrypted notebook with no server and no financial services — and I will make any
change you consider necessary if something in it still reads as a financial service.

Thank you for your time.

[Developer name]
[Developer email]
[Date]

---

## Fill-in table

| Placeholder | Value to use |
|---|---|
| `[App version]` | the submitted version, e.g. `3.7.0 (versionCode 10)` |
| `[Reviewer name]` | the name signed on the rejection, or `Review team` if none |
| `[Developer name]` | `Qusay Khadour` |
| `[Developer email]` | `qusay.khadoor@gmail.com` |
| `[Date]` | ISO date of the reply, e.g. `2026-12-09` |

Verify before sending, every time:

- the version string matches the AAB actually under review;
- the privacy-policy URL returns HTTP 200 (it is the GitHub Pages site, live as of 2026-12-09);
- the repository URL opens publicly without signing in;
- `app.json` still carries `allowBackup: false` and the same `blockedPermissions` list;
- no sentence in the reply claims a feature the build does not have.

## Short additions, by rejection reason

| If the rejection says… | Add this paragraph |
|---|---|
| "Financial services / financial features declaration" | Section 2 above, plus: *"The Data safety form is answered 'no data collected, no data shared, no account creation', which matches the architecture: there is no server to collect anything."* |
| "Data safety mismatch" | *"The console answers were exported to CSV and re-checked against `PRIVACY_POLICY.md`; the app's data never leaves the device, so every data-type row is answered 'not collected'."* |
| "Privacy policy missing or invalid" | *"The policy is hosted at https://qusaykhadour.github.io/mahfazati/ and is also in the repository as `PRIVACY_POLICY.md`; it covers data handling, storage, deletion and contact details for the same developer account."* |
| "All files access / MANAGE_EXTERNAL_STORAGE" | Section 5 above verbatim — the permission is not present in the manifest, and the folder is granted through SAF. |
| "App requires login / credentials" | *"The app has no accounts and no sign-in. On a fresh install it opens directly; the optional PIN and biometric lock are set by the user afterwards, so no test credentials exist or are needed."* |
| "Target audience / children" | *"The app is declared 18+, contains no ads, no in-app purchases and no child-directed content, and collects no data from any user."* |

## Tone rules for this template

- Facts and file paths only; no adjectives about the app's quality.
- Never argue that the policy "does not apply" — argue what the app does, and let that answer the policy.
- One page. Reviewers read on a deadline; a long appeal reads as evasion.
- Never repeat the rejection's wording back as an accusation, and never ask for "another chance".
