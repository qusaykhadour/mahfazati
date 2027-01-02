# Security Policy · سياسة الأمان

**Application · التطبيق:** Mahfazati (محفظتي) — `com.mahfazati.app`
**الإصدار · Release** · v4.6.10 · versionCode 43
**Contact · التواصل:** qusay.khadoor@gmail.com
**تاريخ الإصدار · Release date** · 2 يناير 2027 · January 2, 2027
**تحديث السياسة · Policy updated** · 2 يناير 2027 · January 2, 2027

> The Google Play store package — the bilingual listing text, the data-safety answers and the reviewer-appeal template — lives in [`docs/play-store/`](docs/play-store/) and makes no claim beyond what this policy already states.
> حزمة Google Play — نص صفحة المتجر بالعربية والإنجليزية، وإجابات «أمان البيانات»، ونموذج الاستئناف — موجودة في [`docs/play-store/`](docs/play-store/)، ولا تدّعي أكثر مما تقوله هذه السياسة.

---

## 1. Security model · نموذج الأمان

Mahfazati is a **local-first** app. There is no backend, no user account, and no telemetry. Its security promise is narrow and testable:

| Property | How it is achieved |
|---|---|
| **Confidentiality at rest** | The private ledger, encrypted backups, rescue box and receipts use **AES-256-CTR + HMAC-SHA256** (encrypt-then-MAC). `PDF` and `CSV` reports are not encrypted; see the export controls below. |
| **Live ledger and SQLite infrastructure** | `store.tsx` → `storage.ts` uses an **encrypted AsyncStorage payload** by default. The row-level `SQLite` ledger is opt-in per workspace after verified migration. Its repositories implement column-level encryption and `row_mac` without SQLCipher. Rollback verifies the latest snapshot and destination readback before switching sources — section 11. |
| **Key protection** | The data key is 32 random bytes generated on device and stored in the **Android Keystore** (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`). It is never exported, logged, or transmitted. |
| **No plaintext fallback** | Fail-closed: if encryption is unavailable, the app refuses to write. A corrupted or unreadable store is never overwritten with an empty one. |
| **No cloud leakage** | `android:allowBackup="false"` disables Android cloud backup and `adb backup` for all app data. |
| **No shoulder-surfing** | `FLAG_SECURE` is injected at build time into `MainActivity` — screenshots, screen recordings and the recents thumbnail are blocked. |
| **Least privilege** | Runtime permissions are limited to biometrics and notifications. Camera, microphone, external storage and overlay-window permissions are **removed at build time** via `blockedPermissions` (`tools:node="remove"`). `MANAGE_EXTERNAL_STORAGE` is not requested at all. |
| **Narrow storage access** | Direct writes outside the sandbox are scoped to the user-selected export folder through **Android's StorageAccessFramework (SAF)** and its `content://` URIs. `Mahfazati` is only an initial picker hint. No broad storage permission exists. |
| **App-door lock** | Optional dual lock with a six-digit PIN for new setup (existing 4–6 digit PINs remain valid) stored **only as a PBKDF2-HMAC-SHA256 hash** (100,000 rounds, random 16-byte salt) in Keystore-backed `SecureStore`, plus optional biometric unlock, with a **SecureStore attempt counter and an escalating lockout** (5 failures → 30 s → 2 min → 10 min). |
| **Portable encrypted backups** | `.mfz` files: AES-256-CTR + HMAC-SHA256. Since `v4.3.0` the default key is derived from the **app PIN after a real `verifyPin` check** (PBKDF2-HMAC-SHA256, 150,000 iterations in new files), with an explicit option to use an independent backup passphrase instead; self-describing `formatVersion: 2` header. |
| **Exactly two optional HTTPS scopes** | Offline by design, and nothing else ever opens a socket. **Scope 1:** `GET https://sp-today.com/` — the public exchange-rate page, sent with a fixed `User-Agent` and `Accept` header only, **no credentials, no cookies, no identifiers, no user data**; the response is capped at 2 MB and must declare an HTML content type. **Scope 2:** `GET https://api.github.com/repos/qusaykhadour/mahfazati/releases/latest` — the optional update check, same header discipline (no token, no account), and it **can be disabled in Settings**, leaving only manual checks. Everything else the app does is local-only. Precise wording in section 12. |
| **Launcher shortcuts (since 3.6.0)** | Four Android App Shortcuts exist (expense · income · transfer · search). Each one is **only a deep link** into an in-app route: **no amount, no note and no save command in the link**, **no permission requested**, no background work, no new network scope. `LockGate` still gates every destination, and the pending route is kept **in RAM only** (never `AsyncStorage`, never `SecureStore`) and consumed **once**. Precise wording in section 14. |

### Encryption details

```
Database payload:  mahfazati.enc.v2:<iv-hex>:<mac-hex>:<cipher-hex>
Database cipher:   AES-256-CTR (aes-js)
Authentication:    HMAC-SHA256 over iv:ciphertext (encrypt-then-MAC, constant-time compare)
Key derivation:    Android Keystore (primary) · PBKDF2-HMAC-SHA256, 10,000 rounds (fallback seed)
Recovery card:     a second encrypted copy of the database, always sealed with the app-local derived key
Receipts:          image → downscale/compress (JPEG) → same AES/HMAC path → private app directory

PIN record:        mahfazati.pin.v1 in SecureStore (Keystore-backed, WHEN_UNLOCKED_THIS_DEVICE_ONLY)
                   { salt: 16 B random, hash: PBKDF2-HMAC-SHA256(PIN, salt, 100,000, 32 B), rounds, createdAt }
                   — the PIN itself is never stored, logged or transmitted
                   — a legacy 4,000-round record is verified, then transparently rewritten at 100,000
Lockout:           5 consecutive failures → 30 s → 2 min → 10 min; the counter lives in SecureStore, no secret inside
.mfz backup:       plaintext-JSON container { format:"mfz1", version:1, formatVersion:2, kdf, kdfIterations:150,000,
                   salt, iv, mac, data, profileId, profileName, exportedAt }
                   (version and rounds are kept in new files so older readers stay compatible)
                   payload = AES-256-CTR(data) + HMAC-SHA256 over iv:ciphertext
                   key = PBKDF2-HMAC-SHA256(passphrase, salt, kdfIterations, 32 B) — iterations read from the header,
                   capped at 1,000,000; legacy 12,000-iteration files from 3.2.x / 3.3.0 still open
                   wrong passphrase and tampered file both report the same error (no oracle)
```

The fallback path exists because some vendor ROMs (notably MIUI/HyperOS) lose Keystore access after a process restart. It degrades **to a locally-derived key**, never to plaintext. Any future change to the cipher, MAC, KDF or payload format will be documented in [`CHANGELOG.md`](CHANGELOG.md) and shipped with a migration path.

### What this policy does *not* cover

- A **rooted or physically compromised device**: an attacker with root can read process memory and dump the app sandbox. Keystore-backed keys raise the bar but cannot defeat kernel-level access.
- **Malicious OS updates, spyware or a compromised keyboard** running above the app.
- **A weak user-chosen PIN** (4–6 digits) against an attacker who has stolen an `.mfz` file and can guess offline — see section 2.
- **Exported files** you intentionally share: PDF/CSV/JSON exports and `.mfz` backups are outside the app's protection once they leave it. PDFs and CSV/JSON are plaintext by design; `.mfz` is encrypted but PIN-guessable. Treat all of them as sensitive documents.

---

## 2. App lock and `.mfz` backups · قفل التطبيق والنسخ المشفّرة

### 2.1 Dual lock — PIN + biometrics · القفل المزدوج

| Fact | Detail |
|---|---|
| PIN format | Six digits for new, changed and recovered PINs. Existing 4–6 digit PINs remain valid for verification. |
| Storage | `SecureStore` (`mahfazati.pin.v1`), Keystore-backed, `WHEN_UNLOCKED_THIS_DEVICE_ONLY` — never in AsyncStorage, never in the database file |
| What is stored | Salt (random 16 bytes) + PBKDF2-HMAC-SHA256 hash, **100,000 rounds**, 32-byte output + round count + creation time. A record written by an older build with 4,000 rounds is accepted and **upgraded to 100,000 on the next successful unlock** |
| Verification | Constant-time comparison of the derived hash; the PIN itself is never held in memory beyond the check |
| Lockout | **5 consecutive failures → 30 seconds → 2 minutes → 10 minutes** (escalating). The attempt counter lives in **SecureStore** (Keystore-backed), contains no secret and survives a process restart. Write failures degrade to "no PIN set" (fail-safe), never to a crash |
| Biometrics | **Optional second layer only** — delegated to the Android OS (`LocalAuthentication`); the app never receives biometric material. **The PIN lock and the app lock never require a biometric sensor**: a device with no fingerprint hardware, or with nothing enrolled, can still set a PIN and enable the lock (`computeLockAvailability()` → `canSetPin: true`, `canEnableLock: true`). The biometric row is offered only when `hasHardwareAsync() && isEnrolledAsync()` |
| Persistence | A successful unlock is held for the app session (module-level), so a UI-tree remount / activity restart does not re-prompt; a real idle lock re-arms the gate |
| Leakage | The PIN is never transmitted, never written to logs, never included in exports or backups |

**The PIN lock does not require a fingerprint scanner on the device.** The biometric sensor is an optional second layer that is offered only when the hardware exists and has an enrolled fingerprint/face; the PIN stays the primary, always-available way in. — **قفل التطبيق برمز PIN لا يشترط وجود بصمة على الجهاز: رمز PIN يُضبط ويُفعَّل على أي جهاز، والبصمة خيار ثانوي يُعرض فقط إن توفّرت وكانت مسجّلة.**

**Honest limits:** the lock guards **entry to the app**, not the database key. It does not raise the cryptographic strength of the encrypted store, and it does not defeat a rooted device, a keylogger, or someone who has your unlocked phone at the moment you unlock it. A 4–6 digit PIN has at most 10⁶ values; the **100,000-round KDF plus the escalating lockout** (5 failures → 30 s → 2 min → 10 min) is what makes on-device guessing impractical, and that lockout is enforced by the app process.

### 2.2 The `.mfz` backup format · صيغة النسخة الاحتياطية

An `.mfz` file is a **plaintext-JSON container**. Its header is intentionally readable — it is metadata, not a secret:

| Field | Meaning |
|---|---|
| `format` / `version` | `"mfz1"` / `1` — rejected if anything else |
| `kdf` / `kdfIterations` | `"PBKDF2-HMAC-SHA256"` / `150,000` in new files (`formatVersion: 2`; read from the header, so future upgrades and older 12,000-iteration files both work; capped at 1,000,000) |
| `salt` | 16 random bytes — unique per file, so identical PINs never produce identical keys |
| `iv` | 16 random bytes for AES-256-CTR |
| `mac` | HMAC-SHA256 over `iv:ciphertext`, verified **before** any decryption is returned |
| `data` | ciphertext only |
| `profileId` / `profileName` / `exportedAt` | which profile the file belongs to and when it was written |

Why the header is not secret: it is exactly what makes the file restorable **after a PIN change** and **on another phone**, with no server, no key registry and no escrow. The file is self-contained by design.

**What one `.mfz` file contains (user-wide bundle) · ماذا يحتوي الملف الواحد.** Since `3.2.0` a backup is **one file per user**, not per space. The encrypted payload is a JSON envelope `{ kind: "mahfazati-user", version: 1, user: { id, name }, exportedAt, spaces: [ { id, name, db }, … ] }` covering **every space of that user**, each with its own fully isolated database. The readable header therefore carries the **user** id/name (not a space), while individual space ids, names and data live **only inside the encrypted payload**. Restoring rebuilds each space under its own storage keys, sanitizing every database with the same import validation as a normal import, so spaces stay isolated from each other. Legacy single-space `.mfz` and old `.json` files still restore through the compatibility path. **Back up now** attempts a verified write to the private `Mahfazati` folder and to the selected export folder if granted. **Share the backup** opens the system share sheet instead of running that quiet save.

**The honest brute-force limit.** A 4–6 digit PIN gives an attacker 10,000–1,000,000 candidates, and `.mfz` carries everything needed to test them offline: salt, iteration count and MAC. **150,000 PBKDF2 iterations** make each guess costlier than a bare SHA-256, and a backup passphrase of 8+ characters with letters and digits moves the search space out of reach — but the iterations **do not turn a short PIN into a strong secret**: a single machine with a GPU can plausibly exhaust a 6-digit PIN space in hours, not years. Consequences, stated plainly:

- **No server, no escrow, no recovery.** If the passphrase is lost, the file is unreadable, and the developer cannot help. There is no "forgot passphrase" path.
- Keep a **strong device screen lock**; keep `.mfz` files private; do not send them over channels you do not trust.
- The format protects against casual access and corrupted media, **not** against a determined attacker holding the file.

### 2.3 Restore behaviour · سلوك الاستعادة

- Import validates the header strictly **before** any decrypt attempt (format, version, KDF name, hex lengths, round bounds). Anything malformed ⇒ `mfz-corrupt`; a valid header with a wrong key ⇒ the same error as a bad MAC (`mfz-wrong-pin`), so an attacker learns nothing from the distinction.
- A restore takes a **safety backup of the current database first**, then replaces it — a wrong or stale file can be rolled back.
- Restored files never bypass the app's encryption: the plaintext database is re-sealed with the device Keystore key immediately.

### 2.4 Backup PIN / passphrase policy · سياسة رمز النسخ وعبارة المرور

Since `v4.3.0` the `.mfz` backup defaults to the **app PIN** when a PIN is set; the backup screen verifies it with `verifyPin` before encrypting. An independent backup passphrase remains available as an explicit option.

| Rule | Detail |
|---|---|
| Default (with an app PIN set) | The `.mfz` key derives from the app PIN after a real `verifyPin` check; changing the lock PIN later does not re-encrypt old `.mfz` files — keep the old PIN to open them or export a new backup |
| Independent passphrase option | **At least 8 characters**, letters **and** digits; symbols are recommended; can be chosen instead of the app PIN at export |
| Why | A 4–6 digit PIN has at most 10⁶ values and is guessable offline against a stolen `.mfz`. A passphrase with letters and digits raises the search space by orders of magnitude |
| Honest limit | The numeric PIN is convenient, not strong against an offline attacker; a strong independent passphrase, strong screen lock and safe file custody are recommended |
| Storage | The PIN/passphrase is never stored, never logged, never transmitted; only the derived key exists while the operation runs |
| Recovery | Still none — no server, no escrow, no "forgot passphrase" path |

---

## 3. Local Recovery Card · بطاقة الاسترجاع المحلية

### ما هي
بطاقة الاسترجاع هي **نسخة ثانية مشفّرة من قاعدة البيانات** تُكتب تلقائياً مع كل عملية حفظ، في مفتاح منفصل عن المخزون الأساسي:
`mahfazati.db.recovery.v1` للمستخدم الواحد (النسخة القديمة)، و`mahfazati.<profile>.recovery.v1` لكل شخصية.

### كيف تُشفَّر
- الخوارزمية نفسها المستخدمة في المخزون الأساسي: **AES-256-CTR + HMAC-SHA256** (encrypt-then-MAC) — لا مسار بيانات صريحة إطلاقاً، ولا تُكتب بطاقة بلا مصادقة.
- المفتاح **ليس** مفتاح Android Keystore: يُشتق بـ **PBKDF2-HMAC-SHA256** (10,000 دورة للبذور الجديدة، والبذور الأقدم بعدد دوراتها المحفوظ) من بذرة عشوائية بطول 256-bit تُولَّد على الجهاز وتُحفظ داخل AsyncStorage الخاص بالتطبيق (`mahfazati.crypt.fallback.seed.v1`)، لا داخل الـ Keystore.

### لماذا توجد (سبب عملي، لا افتراضي)
على أجهزة شاومي (**MIUI / HyperOS**) ظهر في **اختبار فعلي** أن مفتاح Android Keystore قد يصبح غير قابل للقراءة بعد إعادة تشغيل الجهاز. بلا بطاقة الاسترجاع كان التطبيق يصبح **مقفلاً نهائياً** على بيانات المستخدم — أي فقدان كامل للسجل المالي. البطاقة تضمن أن البيانات تبقى قابلة للفك ما دامت البذرة المحلية موجودة، ويُنتقل إليها هادئاً (وضع fallback) عند فشل الـ Keystore.

### المقايضة بصراحة — بلا مبالغة
- بطاقة الاسترجاع **لا تقدّم حماية بمستوى Android Keystore**، ولا تدّعي ذلك. مفتاحها مشتق من بذرة محفوظة داخل مساحة التطبيق الخاصة، لذلك:
  - من يستطيع قراءة التخزين الخاص بالتطبيق — جهاز **rooted**، نسخة احتياطية كاملة، أو صورة جنائية (forensic image) — يمكنه استخراج البذرة، واشتقاق المفتاح، وفك البطاقة.
  - لذلك هي تحمي من **ضياع المفتاح** (فقدان البيانات)، وليس من **اختراق الجهاز بالكامل**. من يملك الجهاز مفتوحاً يملك البيانات.
- **لا خادم ولا سحابة ولا مزامنة**: البذرة والبطاقة لا تغادران الجهاز، ولا يُرسل أي شيء إلى أي جهة، ولا توجد أي نسخة على الشبكة يمكن طلبها أو استرجاعها.
- يبقى مفتاح Keystore هو الخيار الأول متى توفّر؛ بطاقة الاسترجاع مسار إنقاذ احتياطي فقط.

### ما ينبغي للمستخدم فعله
1. **قفل شاشة قوي** (PIN أو كلمة مرور، مع البصمة إن أمكن) — بلا قفل لا معنى للتشفير.
2. **نسخة احتياطية مشفّرة** تُحفظ خارج الجهاز، ومعاملة كل تصدير (PDF/CSV/JSON) كملف حسّاس لأنه صريح بعد التصدير.
3. **المسح الشامل** قبل بيع الجهاز أو تسليمه أو نقله لشخص آخر — المسح يزيل مفاتيح التخزين، ومفتاح الـ Keystore، وبطاقة الاسترجاع، وملفات الإيصالات، والكاش المؤقت.
4. عدم تثبيت روم معدَّل أو روت على الجهاز الذي يحمل بياناتك.

---

## 4. Selected export folder · مجلد التصدير المختار عبر SAF

| Question · السؤال | Answer · الجواب |
|---|---|
| How is the folder granted? | The user picks it through **Android's StorageAccessFramework** (`requestDirectoryPermissionsAsync`); the app stores the returned **tree URI** and works with `content://` children. Cancelling does not replace an existing selection. |
| Is a storage permission required? | **No.** SAF access needs **no manifest permission**. |
| Is `MANAGE_EXTERNAL_STORAGE` used? | **No — it is absent from the app entirely.** The app does not request all-files access and does not qualify for it (it is not a file manager). |
| Legacy storage permissions? | `READ_EXTERNAL_STORAGE` and `WRITE_EXTERNAL_STORAGE` remain inside `blockedPermissions`, so the build removes them even if a dependency requests them. |
| What is written there? | Encrypted `.mfz` backups and unencrypted `PDF` and `CSV` reports, only while the grant allows writing. See §5 for the Settings Save and Share flows. |
| What is never written there? | The app's encrypted database, receipt originals and the Keystore. Those stay in the private app sandbox. |
| File names | Sanitized before writing, with the intended `.mfz`, `.pdf` or `.csv` extension. An external name collision gets a separate name; the app does not overwrite or delete an existing document to make room. |
| Can it enumerate the device? | No. Listing is scoped to the granted tree for backups and name collisions. |
| User-visible? | Yes — the folder belongs to the user. Revoking its grant stops further writes there, not private app storage or the separate share sheet. |

---

## 5. Exports, report guard and temporary files · التصدير وحارس التقارير والملفات المؤقتة

- **PDFs are generated locally** with `expo-print` (HTML → PDF on device). Nothing is uploaded for rendering.
- **Export guard (`hideAmounts` + proof)**: when hidden-amounts mode is active and an export would contain real figures, the app requires **PIN or biometric proof** first — a dedicated confirmation screen, not a tap on a generic "OK" — before it emits a plaintext PDF or CSV. Amounts stay masked in the preview and on the confirmation screen, and nothing is exported if the user declines or fails the check. This prevents an accidental plaintext leak of the very numbers the user chose to hide on screen.
- **Privacy overlay**: the guard and the overlay that masks amounts are **on-device UI only** — no upload, no helper service, no screenshot leaves the device in 3.4.0.
- **Settings Save** attempts a copy in private `Mahfazati` and in the selected export folder when granted, for encrypted `.mfz` backups and unencrypted `PDF` and `CSV` reports. Results report each destination separately. The app re-reads new files before reporting success. Private Android report saves use a verified same-directory staging file and rename; SAF saves keep the old copy under its original name and use a separate name on collision. Failed writes try to remove only the new incomplete file; forced termination or revoked access can prevent cleanup.
- **Share:** the system share sheet is not the SAF folder picker. It offers a local file to a destination the user chooses. A `PDF` share may also attempt a persistent copy in the granted export folder when the share request returns. The app cannot confirm delivery and does not upload or collect the file. The recipient controls its own copy.
- **Temporary cleanup is best-effort:** the cached `PDF` is subject to a deletion attempt as soon as the save or share attempt ends. For shared text (`CSV`, `JSON`, encrypted `.mfz`), a deletion attempt is scheduled **30 seconds** after the share request settles. A cache sweep, when run, attempts to remove recognized export files that are at least **60 seconds** old and not being used by the app. Termination, failed deletion or an unrecognized file can leave residue. Cache cleanup, wiping app data or uninstalling do not delete selected-folder or recipient copies; delete them at their destinations.
- **Size cap**: some printable statements limit transaction rows to **300**; the Settings CSV is intended for all transactions.
- **Export contents are user-chosen** — the app does not add hidden identifiers, analytics or account data to exports.

---

## 6. Supported versions · الإصدارات المدعومة

| Version | Supported |
|---|---|
| 4.6.x | Release 4.6.10 / build 43. Distribution requires the GitHub Actions signed package to pass verification. |
| 4.5.x | Previous release line; upgrade using the latest published signed release. |
| 4.1.x | Previous release line. Upgrade to 4.2.2. |
| 3.9.x | Earlier recovery release (`versionCode` 15; the printed Emergency Recovery Key with `MFZREC01`, an independent recovery slot, a PIN-only gate and a forgotten-PIN path) |
| 3.8.x | ⚠️ Critical fixes only — upgrade to 3.9.0 (optional two-factor key envelope, data-extraction rules, atomic SAF backups, memory-only cache, multi-source rate consensus, offline insights) |
| 3.7.x | ⚠️ Critical fixes only — upgrade to 3.9.0 (PIN-first lock, instant entry, direction contract) |
| 3.6.x | ⚠️ Critical fixes only — upgrade to 3.9.0 (Royal Emerald identity, tablet layout, launcher shortcuts) |
| 3.5.x | ⚠️ Critical fixes only — upgrade to 3.9.0 |
| 3.4.x | ⚠️ Critical fixes only — upgrade to the current supported release |
| 3.3.x | ⚠️ Critical fixes only — upgrade for the new KDF standard |
| 3.2.x | ⚠️ Critical fixes only — upgrade for the new KDF standard |
| 3.1.x | ⚠️ Critical fixes only |
| 3.0.x | ⚠️ Critical fixes only |
| < 3.0 | ❌ Unsupported — please upgrade |

Only builds produced by this repository's CI (or a local `expo prebuild` from a tagged commit) are supported. Sideloaded builds from unknown sources cannot be trusted.

---

## 7. Reporting a vulnerability · الإبلاغ عن ثغرة

**Please do not open a public GitHub issue for security problems.**

- **Email:** `qusay.khadoor@gmail.com`
- **Subject prefix:** `[SECURITY] Mahfazati`
- **Include:** affected version (`app.json` version / `versionCode`), Android version and device model, step-by-step reproduction, and impact. A proof-of-concept or a failing test is very welcome.
- **Languages:** Arabic or English.

### What to expect

| Stage | Target |
|---|---|
| Acknowledgement of your report | within **72 hours** |
| Triage + severity assessment | within **7 days** |
| Fix or mitigation plan communicated | within **30 days** |
| Credit in the release notes | on request |

Please allow a **90-day** coordinated-disclosure window before publishing details. If a fix ships sooner, we will tell you and you may publish earlier.

### In scope

- The application code in this repository (`src/`, `plugins/`, `scripts/`).
- The encryption scheme in `src/lib/crypt.ts`, the PIN/`.mfz` implementation in `src/lib/pin-crypto.ts`, the optional key envelope in `src/security/envelope/keyEnvelope.ts` (3.8.0), and the receipt pipeline in `src/lib/receipts.ts`.
- The folder/SAF layer in `src/lib/mahfazati-folder.ts` and the export/PDF path in `src/lib/share.ts` and `src/lib/pdf-guard.ts`.
- The Android build configuration in `app.json` (permissions, backup flags, R8 rules).
- The CI workflows in `.github/workflows/`.
- Data leakage through logs, crash reports, backups, exports, screenshots or the recents thumbnail.

### Out of scope

- Denial of service against your own device, or issues requiring root/physical access.
- Offline brute force of a deliberately short 4–6 digit PIN against a stolen `.mfz` file — this is a documented, accepted limit (section 2.2), not a vulnerability.
- Findings produced solely by automated scanners without a demonstrated impact.
- The public exchange-rate source's own HTML/API, or its availability.
- Missing hardening that has no security impact (e.g. code-style, non-security lint warnings).

### Our commitments

- We will not take legal action against good-faith research that follows this policy.
- We will never ask you to send real financial data or your `signing/` keystore.
- There is **no paid bug-bounty program**; recognition is by credit in release notes.

---

## 8. Hardening already in place · تقوية مطبّقة

- Encrypt-then-MAC on every payload; MAC verified before any decryption is returned, with a **constant-time** comparison so a wrong MAC cannot be probed byte by byte.
- Fail-closed writes: no plaintext fallback path exists in the codebase.
- The PIN is stored **only** as PBKDF2-HMAC-SHA256 (**100,000 rounds**) with a random per-record salt; verification is constant-time; **5 failures trigger an escalating lockout** (30 s → 2 min → 10 min) whose counter lives in SecureStore; a legacy 4,000-round record is upgraded transparently; a failed SecureStore write degrades to "no PIN set" instead of crashing or corrupting data.
- `.mfz` import validates the whole header before touching the ciphertext, caps the declared iteration count (1,000,000) and reports the same error for a wrong passphrase and a tampered file. **New files use 150,000 iterations** (`formatVersion: 2`); 12,000-iteration files from 3.2.x / 3.3.0 restore unchanged.
- Since `v4.3.0` the `.mfz` backup defaults to the **app PIN** (verified with `verifyPin` before encryption); an independent passphrase (≥ 8 characters, letters + digits, symbols recommended) remains an explicit option.
- A plaintext PDF/CSV export in hidden-amounts mode requires **PIN or biometric proof** before it is produced, and the amounts stay masked throughout the confirmation.
- Exchange-rate reads are bounded: **2 MB response cap**, `Content-Type` check, **anomalous-jump rejection**, and a fallback to the **last valid price** — a bad response can never empty the rate history.
- The optional update check reads only the public GitHub Releases API, can be disabled in Settings, and **never downloads or installs an APK** — it opens the official release page in the browser.
- CI asserts the invariant on the **built** artifact, not only on the manifest source: `debuggable=false`, `allowBackup=false`, no `MANAGE_EXTERNAL_STORAGE`, 16 KB page alignment of the packaged `arm64-v8a` native libraries, and strict APK signature verification — `META-INF/MANIFEST.MF` must exist inside the APK and `apksigner verify --verbose --min-sdk-version 21` must report V1 (JAR) and V2 as verified. A missing APK, manifest entry, `apksigner` or V1/V2 result fails the build. The CI workflow separately runs `zipalign -c -P 16 -v 4` on every built APK.
- Restores take a safety backup of the live database **before** replacing it.
- Storage stays narrow: `MANAGE_EXTERNAL_STORAGE` absent, legacy storage permissions blocked at build, and direct external writes are limited to the export folder selected through SAF.
- The four launcher shortcuts are **deep links only**: `plugins/withAndroidShortcuts.js` emits four `<shortcut>` entries with no `categories` and no `android.shortcut.conversation`, and it **refuses to inject anything** (loud warning, build keeps going) when the resolved manifest would carry `android:allowBackup="true"`, when a legacy all-files/install-packages permission appears, or when a link contains an `amount`/`save`/`note` parameter. `src/lib/pending-route.ts` accepts only `mahfazati://tx-new?kind=expense|income|transfer` and `mahfazati://transactions?focus=search`, keeps the destination in memory only, and resumes it once through `router.push` — after `LockGate` has committed an unlocked state.
- PDF and CSV exports pass through the `hideAmounts` confirmation guard. The timing and limits of best-effort cache cleanup are in §5.
- Deep validation on load/import: every entity, amount cap (`10^15`), string bounds, and receipt filenames are sanitized (path traversal rejected).
- `purgeAll()` enumerates **every** `mahfazati.*` key in AsyncStorage, deletes it in batches of 200 (continuing past individual failures), runs the registered repository purge hook (the SQLite layer, since `3.5.0`), then **re-reads the key list and asserts zero remaining**: one retry, then a typed `PurgeVerificationError` with the leftover key names — so the UI can never show a false "erased" screen. It then removes the Android Keystore key, the PIN record, the **whole** `document/receipts` tree for every profile, cached temp files, and all in-memory key material.
- Temporary cache and picker/image-manipulator leftovers are cleaned once at boot.
- Release baseline (2027-01-02): **2,235 tests run across 151 suites: 2,235 passed, 0 failed, 0 skipped**. The suite covers tamper detection, constant-time MAC comparison, `.mfz` round-trip and wrong-PIN handling, SAF name sanitization, frozen historical FX rates, verified SQLite migration, and startup, layout and motion contracts.
- **Release checks (2027-01-02):** [Release notes](CHANGELOG.md). Tests verify mandatory signing before private AAB retention and failure on missing artifacts. The manual Maestro workflow checks an explicitly selected emulator artifact and its producer before launch. These checks do not verify a signed release or a physical device.
- **M3 — row-level SQLite ledger:** `src/db/live-ledger.ts` is an opt-in per-space row-level SQLite live ledger behind `mahfazati.ledger.source.v1` (default `async`). It reuses the existing field-level encryption, row MACs, WAL and repositories, never modifies the source `AsyncStorage` payload, and can be rolled back by flipping the flag. The default remains `store.tsx` → `storage.ts` → encrypted `AsyncStorage` payload. Frozen crypto modules are untouched.
- **M4 — hidden-amount mask:** when `hideAmounts` is true, the render tree contains exactly `•••••` before any numeric text or counter mounts; real amounts are excluded from text, animated props, accessibility labels/hints and undo messages. Hardware stays optional (`android:required="false"`), files stay SAF-only with no `MANAGE_EXTERNAL_STORAGE`, and the PIN remains independent of biometrics.
- **Build and release controls:** `.github/workflows/ci.yml` pins external actions to full commit SHAs. Only the signed APK is attached to public releases. The signed Play Store AAB is retained as a private build artifact for seven days only in private repositories. The R8 crash mapping is excluded from release assets and public artifacts. Retention of the mapping is off by default: only a private repository with `MAHFAZATI_RETAIN_PRIVATE_MAPPING=true` may upload it as a private artifact for seven days. This does not remove past uploads.
- `npm audit` is reviewed before releases; only build-time tooling advisories are accepted.
- **v3.8.0:** data-extraction rules exclude every app domain from cloud backup and device transfer at build time (`plugins/withDataExtractionRules.js`, zero new permissions, fail-safe); the optional key envelope wraps the database keys under PIN + device key without ever replacing them (`keyEnvelopeV1`, opt-in); SAF backups are written atomically with verify-after-write; the session cache is RAM-only and flushed synchronously on lock; and the statistical assistant is 100% offline. Precise wording in section 10.8.
- **v3.8.1:** no cryptographic, permission or storage change at all — a verified release. Eight-device cloud QA over layout, direction and keyboard avoidance; the light-mode balance card moves to the emergency-gold `#EBF3EF → #E3ECE6 → #F7F1E1` treatment with a `#C9A449` border at **WCAG AAA** contrast while the dark palette stays identical; `1280×800` tablet fixes; 48dp minimum touch targets; and the frozen `docs/09-recovery-key.md` spec for `3.9.0`, which is documentation only. Precise wording in section 10.9.
- **v3.9.1:** usage-only fixes — one user-level biometric session in RAM, themed dialogs instead of system ``Alert``, a report preview before sharing, and user-wide debts/wealth read through per-space encrypted keys with no global scope switch. No new permission, no new network scope, no crypto change. Details in section 10.11.
- **v3.9.0:** the printed Emergency Recovery Key is implemented. The paper key is 40 `Base32 Crockford` characters in 8 groups × 5 (4 data + 1 per-group `mod-37` check bound to the group number), with automatic normalisation of Arabic-Indic/Persian digits and bidi marks; `U` is refused everywhere with the group named. The slot is sealed as `MFZREC01` with `PBKDF2-HMAC-SHA256` at **100,000 rounds** → `HKDF-SHA256` → `AES-256-CTR` + `HMAC-SHA256`, with the `keyId` derived from the sealed bytes **before** the MAC, and is **independent of `K_dev`** so it opens on a clean device. It is stored atomically in `expo-secure-store` (never through the encrypted database), and provisioning/rotation/revocation are gated by an **explicit PIN only** — biometrics are absent from every path of the key. Rotation is atomic, so the previous paper dies immediately. No camera and no QR (deferred to `v4.0`), no new permission, no new network scope. Precise wording in section 10.10.

---

## 9. Arabic summary · ملخّص عربي

- التطبيق محلي بالكامل: لا خادم، لا حساب، لا تتبّع، ولا جمع بيانات.
- كل ما يُكتب على القرص مشفّر AES-256 مع مصادقة HMAC-SHA256، والمفتاح داخل Android Keystore ولا يغادر الجهاز.
- **الدفتر الحي**: المسار الافتراضي `store.tsx` → `storage.ts` يقرأ ويكتب حمولة مشفّرة في `AsyncStorage` (AES-256-CTR + HMAC-SHA256). أضاف M3 دفتراً صفّياً محلياً اختيارياً في `SQLite` (`src/db/live-ledger.ts`) خلف علم ميزة لكل مساحة (`mahfazati.ledger.source.v1`، الافتراضي `async`) لا يُفعَّل إلا بعد ترحيل idempotent قابل للاستئناف ومطابقة مالية كاملة، ويُرجع بقلب العلم إلى `async` دون المساس بحمولة `AsyncStorage` المصدر. طبقة `expo-sqlite` و`WAL` الأساسية للتهيئة والمخطط والهجرات ونواة المغلف وحدها **ليست الدفتر الحي**؛ مستودعاتها تتضمن تشفير الحقول و`row_mac`، بلا SQLCipher.
- **نطاق الترحيل**: ترحيل M3 يطبّق دفعاتٍ من خمس مئة سجل مع نقطة تحقق قابلة للاستئناف، ونسخة طوارئ مشفّرة قبل أول كتابة، ومقارنة أعداد ومعرّفات وأرصدة `BigInt` لكل حساب وعملة والتقسيمات والروابط والإعدادات؛ أي فرق غير مفسّر يُبقي العلم على `async` والمصدر سليماً. الافتراضي يبقى `async`، والترحيل لا يحدث تلقائياً بلا عبور البوابة المتحقّقة.
- **القفل المزدوج**: رمز ٤–٦ أرقام يُخزَّن **تجزئة PBKDF2-HMAC-SHA256 فقط** (**100,000 دورة** وملح عشوائي ١٦ بايت داخل SecureStore المدعوم بالـ Keystore)، مع بصمة اختيارية، وعدّاد محاولات في SecureStore وقفل **تصاعدي**: ٥ محاولات خاطئة ← ٣٠ ثانية ← دقيقتان ← ١٠ دقائق. سجلّ قديم بـ4000 دورة يُقبل ثم يُرقّى تلقائياً إلى 100,000. الرمز لا يُخزَّن ولا يُسجَّل ولا يخرج من الجهاز. القفل يحمي **باب التطبيق**، لا مفتاح قاعدة البيانات.
- **قفل التطبيق برمز PIN لا يشترط وجود بصمة على الجهاز (3.7.2)**: يمكن ضبط الرمز وتفعيل القفل على أي جهاز حتى لو لم يكن فيه مستشعر بصمة أو لم تُسجَّل بصمة؛ البصمة **خيار ثانوي** يُعرض فقط إن توفّرت وكانت مسجّلة، وغيابها لا يمنع الحماية إطلاقاً (`computeLockAvailability`).
- **إضافات 3.8.0 (كلها محلية وصفر صلاحيات جديدة)**: (١) **مغلّف مفاتيح اختياري صريح** (تفعّل دعم `keyEnvelopeV1` في الإصدار ٤.٢.٠ دون ترحيل تلقائي) يلفّ مفاتيح قاعدة `SQLite` بمفتاح مشتق من الرمز + مفتاح جهاز في `SecureStore` عبر `HKDF`، والتغليف `AES-256-CTR` + `HMAC-SHA256` — والمفاتيح الأصلية لا تُستبدل أبداً فيبقى التراجع ممكناً، ولا اعتماد على البصمة في أي مسار. (٢) **قواعد استخراج بيانات** (`plugins/withDataExtractionRules.js`) تستثني صراحةً كل نطاقات التطبيق من النسخ السحابي ومن النقل بالكابل على أندرويد 12 فأحدث — صفر بيانات تُنسخ أو تُنقل، و`allowBackup=false` يبقى الحاجز الأول. (٣) **كاتب نسخ ذرّي عبر `SAF`** لا يستبدل نسخة قديمة إلا بعد كتابة جديدة والتحقق منها (ترويسة + `HMAC`)، ومفتاح النسخة يُقرأ من خزانة الجلسة ويربط بحقبة الفتح ويُمحى فوراً عند القفل. (٤) **تذكير نسخ حتمي محلي** بتراجع ٣ ← ٧ ← ١٤ يوماً لا يظهر إذا كان المجلد غير قابل للكتابة. (٥) **كاش جلسة ذاكري** يُفرغ مزامنةً عند القفل والخلفية وتبديل المساحة — لا سرّ مفكوك التشفير يبقى بعد القفل. (٦) **منسّق أسعار متعدد المصادر** بإجماع وسيط وحساب `BigInt` فقط، وحارس إعادة تقييم **لا يطبق شيئاً تلقائياً** — التأكيد صريح منك. (٧) **مساعد إحصائي محلي 100%** بلا إنترنت ولا رفع ولا خدمة خارجية، حتمي بايت-بايت مع دليل `txIds` لكل نتيجة. التفاصيل في القسم ١٠.٨.
- **إصدار 3.9.0 (`versionCode` 15) — مفتاح الاسترداد الطوارئ يعمل، بلا أي صلاحية أو شبكة جديدة**: المفتاح المطبوع **٤٠ محرفاً** `Base32 Crockford` في **٨ مجموعات × ٥** (٤ بيانات + ١ تدقيق `mod-37` مربوط برقم المجموعة)، مع تطبيع تلقائي للأرقام العربية-الهندية والفارسية ومحارف الاتجاه، ورفض `U` دائماً برقم المجموعة. الفتحة تُختم `MFZREC01` بـ`PBKDF2-HMAC-SHA256` (‏**100,000 دورة**) ← `HKDF-SHA256` ← `AES-256-CTR` + `HMAC-SHA256`، والـ`keyId` مشتق **قبل** `MAC`، والفتحة **مستقلة عن `K_dev`** فتعمل على جهاز بديل. التخزين **ذرّي** في `SecureStore` ولا يمرّ عبر قاعدة البيانات المشفّرة، والتوليد والتدوير والإبطال خلف **بوابة `PIN` فقط** بلا بصمة، والتدوير يميت الورق القديم فوراً. لا كاميرا ولا `QR` (مؤجَّل إلى `v4.0`). الملفات المجمّدة الثلاثة **لم تُمسّ**. التفاصيل في القسم ١٠.١٠.
- **إصدار 3.8.1 (`versionCode` 14) — ضبط وإثبات بلا أي تغيير أمني**: صفر تغيير في أي مسار تشفير أو صلاحية أو صيغة تخزين. ما تغيّر هو ما يراه المستخدم ويلامسه: بطاقة الرصيد في **الوضع الفاتح وحده** بهوية الذهب الطارئ (تدرّج `#EBF3EF ← #E3ECE6 ← #F7F1E1` وإطار `#C9A449` وتباين **AAA** حسب WCAG) مع بقاء اللوحة الداكنة `Royal Emerald` مطابقة تماماً، وإصلاحات اللوحي على `1280×800`، و**48dp** حداً أدنى لأهداف اللمس في `Chip` و`Segmented`. وأُضيفت المواصفة المجمّدة **`docs/09-recovery-key.md`** (مفتاح الاسترداد الطوارئ، الهدف `3.9.0`) — **توثيق فقط بلا كود**: ‏160 بت تُطبع بـ`Base32 Crockford` في ٨ مجموعات × ٥ أحرف مع رقم تحقّق mod-37 وتطبيع تلقائي للأرقام العربية-الهندية عند الإدخال، ولفّ **نفس `KeyRing` (‏64 بايت)** في **فتحة استرداد مستقلة** عبر `PBKDF2-HMAC-SHA256` (‏100,000 دورة) + `HKDF-SHA256` **غير مربوطة بـ`K_dev`**. الملفات المجمّدة (`src/lib/crypt.ts` و`src/lib/pin-crypto.ts` و`src/db/sqlite-crypto.ts`) **لم تُمسّ**. حدّها الصادق: المفتاح المطبوع **سرّ مادي على الورق** — من يقرأه يستطيع محاولة الفك، فتبقى حماية الورقة وحدها هي الحماية. التفاصيل في القسم ١٠.٩. **أما جولة التحقّق السحابي فلم تكتمل** (انظر البند الإنجليزي أدناه): لم تُفحص إلا شخصيات عربية على المحاكيات وتقرير واحد كامل، والحزمة المفحوصة كانت `3.8.0` لا هذا الإصدار — فلا يُفهم من هذا السطر أي ادّعاء بتغطية كاملة.
- **نسخ `.mfz`**: حاوية JSON **نصية الترويسة**، باطنها مشفّر AES-256-CTR + HMAC-SHA256. **ابتداءً من `v4.3.0` يكون الافتراضي هو رمز التطبيق (`PIN`)** بعد تحقق `verifyPin` الحقيقي قبل التشفير، مع بقاء **عبارة مرور مستقلة خياراً صريحاً**؛ المفتاح مشتق عبر `PBKDF2-HMAC-SHA256`، **150,000 دورة** في الملفات الجديدة، `formatVersion: 2` و`kdfIterations` داخل الترويسة، والملح والـ IV وعدد الدورات داخل الملف حتى يُفكّ على أي هاتف برمزه؛ **تغيير رمز القفل لاحقاً لا يعيد تشفير نسخ `.mfz` القديمة** — احتفظ بالرمز السابق لفتحها أو أنشئ نسخة جديدة. ملفات 3.2.x / 3.3.0 بـ12000 دورة تُفتح كما هي. **الحدّ الصادق**: رمز أو عبارة مرور قصيرة قابلة للتخمين بلا إنترنت لمن يسرق الملف — لا خادم ولا استعادة مفاتيح ولا استرجاع من المطوّر، والحماية الحقيقية عبارة مرور قوية (٨ أحرف على الأقل، حروف وأرقام) وقفل شاشة قوي وملف محفوظ في مكان خاص.
- **مجلد التصدير المختار**: يختاره المستخدم عبر **SAF** ويُحفظ معرّف الشجرة؛ اسم `Mahfazati` في المنتقي مجرد اقتراح. إلغاء الاختيار لا يغيّر الوجهة. **لا وجود لـ`MANAGE_EXTERNAL_STORAGE`**، وصلاحيتا التخزين القديمتان محجوبتان وقت البناء، والـ SAF لا يحتاج أي صلاحية في المانيفست. قاعدة البيانات تبقى مشفّرة في تخزين التطبيق الخاص ولا تُكتب في المجلد.
- **بطاقة الاسترجاع**: نسخة ثانية مشفّرة من قاعدة البيانات، مفتاحها مشتق داخل التطبيق من بذرة محلية (لا من الـ Keystore) لإنقاذ البيانات إذا ضاع مفتاح الـ Keystore على أجهزة شاومي. تفاصيلها وحدود حمايتها في القسم ٣ — هي تحمي من ضياع المفتاح لا من اختراق الجهاز.
- **الحفظ والتحقق**: من الإعدادات تُحفظ نسخ `.mfz` مشفّرة وتقارير `PDF` و`CSV` غير مشفّرة. يحاول التطبيق الحفظ داخل مجلد `Mahfazati` الخاص وفي مجلد التصدير المختار عند توفّر الإذن، ويبيّن نتيجة كل وجهة على حدة. يقرأ الملفات الجديدة للتحقق قبل الإبلاغ عن النجاح؛ تُستبدل التقارير الداخلية على أندرويد بعد التحقق من ملف مرحلي، وعند تعارض الاسم في المجلد المختار يُستخدم اسم آخر وتُترك النسخة السابقة. فشل الكتابة يستتبع محاولة تنظيف الملف الجديد فقط؛ وقد يتعذّر التنظيف بعد إيقاف التطبيق أو سحب الإذن.
- **المعاينة والمشاركة**: يُولّد `PDF` محلياً، ويطلب وضع إخفاء المبالغ إثباتاً بالرمز أو البصمة قبل كتابة `PDF` أو `CSV` يحمل أرقاماً حقيقية. نافذة مشاركة النظام ليست منتقي المجلدات `SAF`: تتيح تقديم الملف لتطبيق تختاره أنت، وقد يحاول مسار مشاركة `PDF` حفظ نسخة دائمة في مجلد التصدير الممنوح عند عودة الطلب. لا يؤكّد التطبيق التسليم ولا يرفع الملف أو يجمعه لدى المطوّر. الجهة المستلمة تتحكم بنسختها.
- **تنظيف الكاش**: محاولة حذف ملف `PDF` المؤقت تبدأ فور انتهاء محاولة الحفظ أو المشاركة؛ ولملفات المشاركة النصية (`CSV` و`JSON` وحاوية `.mfz` المشفّرة) يُحاول الحذف بعد **٣٠ ثانية** من انتهاء طلب المشاركة. عند تشغيل الكنس، يحاول التطبيق حذف الملفات المعروفة في الكاش إذا بلغ عمرها **٦٠ ثانية** على الأقل ولم تكن قيد الاستخدام. قد تبقى بقايا عند الإيقاف أو فشل الحذف أو عدم التعرّف على الملف. لا يحذف تنظيف الكاش أو مسح بيانات التطبيق أو إلغاء تثبيته نسخ مجلد التصدير المختار أو نسخ التطبيقات المستلمة؛ تُحذف من وجهاتها.
- **اختصارات المشغّل (3.6.0)**: أربعة اختصارات في الضغط المطوّل على الأيقونة (مصروف · دخل · تحويل · بحث)، وكلها **روابط عميقة فقط** إلى شاشة داخلية: **لا مبلغ ولا ملاحظة ولا أمر حفظ في الرابط، ولا صلاحية جديدة، ولا نطاق شبكة جديد**. `LockGate` يبقى قبل كل شاشة، والوجهة المعلّقة تُحفظ **في الذاكرة فقط** (لا في AsyncStorage ولا في SecureStore) وتُستهلك مرّة واحدة بعد نجاح الفتح؛ وإضافة البناء `plugins/withAndroidShortcuts.js` ترفض الحقن إن ظهر `allowBackup=true` أو صلاحية وصول شامل أو مفتاح `amount`/`save`/`note` في أي رابط. التفصيل الكامل في القسم ١٤.
- **الشبكة**: نطاقان اختياريان فقط، مع إمكان إيقاف الفحص التلقائي: قراءة صفحة أسعار عامة عبر HTTPS (`sp-today.com`)، وقراءة عامة لـ`api.github.com` لفحص التحديث الاختياري **القابل للتعطيل من الإعدادات** — بلا حساب ولا كوكي ولا معرّف ولا بيانات مالية. جلب الأسعار محصَّن: سقف ٢ ميغابايت، وفحص `Content-Type`، ورفض القفزة الشاذة، والرجوع إلى **آخر سعر صحيح** عند الفشل. وعند الفشل يبقى التطبيق يعمل بلا إنترنت. وكلا الطلبين **`GET`** بترويسة `User-Agent` ثابتة (و`Accept` لنوع HTML في طلب الأسعار) فقط: **لا كوكي، ولا رمز وصول، ولا مفتاح API، ولا معرّف جهاز، ولا مبالغ ولا أسماء حسابات** — وكل ما عدا هذين النطاقين محلي على الجهاز. التفصيل الحرفي في القسم ١٢.
- **فحص التحديث**: لا ينزّل أي ملف `APK` ولا يثبّته إطلاقاً — يفتح صفحة الإصدار الرسمية في المتصفح فقط، والتثبيت يبقى فعلاً يدوياً منك خارج التطبيق.
- **وضع توافق المفاتيح**: على أجهزة شاومي قد يفقد التطبيق مفتاح Keystore بعد إعادة التشغيل، فيمكن تفعيل **وضع توافق اختياري** يشتق المفتاح محلياً من داخل مساحة التطبيق، مع **تحذير صريح**: يحمي من ضياع المفتاح لا من جهاز مخترق أو صورة جنائية.
- عند تعذّر التشفير يمتنع التطبيق عن الكتابة (Fail-Closed) — لا بديل نصّي صريح.
- الصلاحيات الحساسة (الكاميرا، الميكروفون، التخزين، النافذة العائمة) محجوبة وقت البناء، ونسخ أندرويد السحابية معطّلة.
- **للإبلاغ عن ثغرة:** راسل `qusay.khadoor@gmail.com` بعنوان يبدأ بـ `[SECURITY]`، دون فتح قضية عامة. الرد خلال ٧٢ ساعة، ونافذة إفصاح منسّق ٩٠ يوماً.
- لا يوجد برنامج مكافآت مالية؛ التقدير يكون بذكر اسمك في ملاحظات الإصدار.

---

## 10. Security standard · معيار الأمان

### 10.21 Motion, the opt-in row-level SQLite ledger and the hidden-amount mask

- **Row-level SQLite live ledger (M3):** `src/db/live-ledger.ts` writes one semantic diff — the transaction row, its encrypted splits, transfer-group rows and related metadata — inside a single SQLite transaction. A single writer queue per space and a monotonically increasing revision compared inside the transaction reject late writes (`LiveLedgerConflictError`). The snapshot is not advanced and success is returned only after the commit. The flag `mahfazati.ledger.source.v1` is per space, defaults to `async`, and becomes `sqlite` only after a migration in state `verified` plus a full re-verification of the same source fingerprint; rollback is a flag flip only. The source `db.v2` encrypted payload is never modified. Physical row ids `L:<spaceId>:<logicalId>` isolate spaces under schema 0040's global primary key without changing any user-visible id. Migration is resumable (checkpoint `next_index`), idempotent and batched in batches of five hundred; an encrypted emergency copy is taken before the first write and failure keeps the flag on `async`. The three frozen crypto files are consumed unchanged.
- **Hidden amounts (M4):** when `hideAmounts` is true, the literal `•••••` replaces every amount in the render tree before any numeric text or counter mounts; real values are excluded from text nodes, animated props, accessibility labels/hints and undo messages. No blur, opacity or overlay is the security boundary. Exported PDF/CSV still requires PIN/biometric proof and remains plaintext after export.
- **Motion render safety (M4):** shared-value reads/writes are kept out of component render. The navigation capsule reset moved into `useEffect`; the capsule store is recreated on session change, so strict-mode double rendering cannot write to shared values during render. The balance hero surface is one solid ink colour with a translucent emerald border/outer shadow; there are no inner clipped gradient rectangles.
- **Privacy and platform invariants (unchanged):** files use SAF only; `MANAGE_EXTERNAL_STORAGE` and broad storage permissions are absent/blocked. Hardware remains optional with `android:required="false"` for fingerprint, biometrics, camera, telephony and camera autofocus. PIN works without biometrics; no `CAMERA` or QR. No new network scope, telemetry or data collection.

### 10.20 v4.4.0 · Recovery and export boundaries

- On restart, the encrypted ledger journal distinguishes incomplete staging, rollback and committed cleanup. An unreadable journal blocks writes. Recovery depends on the original device keys and readable storage.
- PIN changes stage and verify each protected workspace before replacing the verifier. On restart the active verifier revision selects the previous or new envelope. No raw PIN pair is persisted for retries.
- Backup imports validate size, schema and amounts before writing. Export authorization expires on lock or session change. A successful write requires readback.
- Restart scenarios were simulated. Device power loss, the signed package and the cloud QA run need separate evidence.

### 10.19 v4.3.2 · Storage and export safeguards

- An unreadable ledger stays write-locked until a verified restore or explicit successful reload. Linked debt payments and multi-space imports verify staged writes and attempt rollback on failure. If rollback fails, affected ledgers stay locked. This does not guarantee crash recovery across separate storage calls.
- A failed key read stops initialization. The final envelope state is read back before old-key cleanup. PIN removal requires a successful absence check.
- Report exports with hidden amounts use the enabled biometric policy or the app PIN. PIN-protected backups and report exports recheck the lockout on each submission.
- Release verification stops on unreadable manifests, incomplete native-library alignment checks or a failed APK alignment check.

### 10.18 v4.3.1 · BiometricPrompt classes and 16 KB artifact checks

- **Honest `STRONG` vs `WEAK`:** `getEnrolledLevelAsync()` returns Android's numeric `SecurityLevel` (`0 NONE`, `1 SECRET`, `2 BIOMETRIC_WEAK`, `3 BIOMETRIC_STRONG`); it is parsed numerically and `supportedTypes` keeps the raw `AuthenticationType` values so fingerprint (1) and face (2) are distinguished. `BIOMETRIC_WEAK` includes Class 2 biometrics such as 2D face unlock; it has weaker spoof resistance than Class 3 (`BIOMETRIC_STRONG`, e.g. a fingerprint sensor or strong 3D face). A "face" label does not by itself prove strong security.
- **Preferred Biometric Method** (تفضيل وسيلة الفتح الحيوي) applies when both app PIN and biometric unlock are enabled. The options reflect supported hardware. Enrollment is reported for the device as a whole. Android chooses the method used for each prompt. Removing a face enrollment can leave face support visible.
- **Prompt policy** requests `weak` for a supported face preference or a `BIOMETRIC_WEAK` device level and `strong` otherwise. App lock and export prompts use `disableDeviceFallback: true`. The app PIN remains independent of biometric hardware.
- **Key-envelope ordering:** removing a PIN in `S3_COMMITTED` first calls `removePinMigration` (which verifies the current PIN and restores the legacy keys) before the PIN record is cleared; a failed unwrap leaves the PIN in place and shows an error. After a successful PIN change, a failed `changePinMigration` keeps the modal open with a dedicated retry action that re-wraps using the old/new pair without running `changePin` again.
- **Timeout and import graph:** `boundedPinTask` lives in `src/lib/pin-timeout.ts` and is re-exported by `pin-access`; `backup-fast` imports only that leaf module. Its default wait is 45 seconds for slow devices; timeout still rejects with `pin-timeout` and the operation is cancelled where possible.
- **16 KB CI gate:** every job that produces an APK runs `zipalign -c -P 16 -v 4 <apk>` and fails on a non-zero result; `scripts/verify-built-package.sh` additionally checks the `LOAD` segment alignment (at least 16384) of the packaged `arm64-v8a` libraries. Alignment is a compatibility requirement for 16 KB memory-page devices, not a security guarantee, and it does not replace signature verification.
- **Local verification:** 1,743 tests passed across 104 passing suites, 4 tests and one suite skipped, zero failures; TypeScript, lint, i18n, headers and docs gates passed. No Android device test or cloud build was run in this local change.

### 10.17 v4.2.2 · Release APK signing and package verification

Release `4.2.2` (`versionCode` 24) makes **no cryptographic primitive, key material, permission, network scope or storage-format change**. `src/lib/crypt.ts`, `src/lib/pin-crypto.ts` and `src/db/sqlite-crypto.ts` carry a **zero diff**.

- **Installer compatibility:** To address reported HyperOS installation failures, `scripts/ci-sign-android.mjs` now writes `enableV1Signing = true`, `enableV2Signing = true` and `enableV3Signing = true` explicitly inside `signingConfigs.release`.
- **Fail-closed artifact gate:** `scripts/verify-built-package.sh` now requires the built APK to exist, requires `META-INF/MANIFEST.MF` inside it, and runs `apksigner verify --verbose --min-sdk-version 21`; the output must contain `Verified using v1 scheme (JAR signing): true` and `Verified using v2 scheme (APK Signature Scheme v2): true`. UTF-16 / missing APK / missing tool / false V1 or V2 all exit non-zero.
- **Publication:** Tagged builds require release credentials and a matching version tag. Both release artifacts are staged only after verification.
- **CI rebuild:** the `apk` job now runs `assembleRelease` together with `bundleRelease` **after** applying release signing, so the verified APK is the signed release artifact rather than the earlier debug-signed test build. The local fixture suite `scripts/test-verify-built-package.sh` covers the new failure modes.
- **Documentation guard:** `scripts/verify-docs-sync.cjs` scans visible text and accessible labels of every SVG under `docs/assets/` and `assets/` and fails on any version, `versionCode`, test, skipped or suite count that differs from the release; shared root/docs SVG copies must be byte-identical. Final test run: **1,695 tests passed across 97 suites, 0 skipped**.

### 10.16 v4.1.1 · User lock and cache scope

Release `4.1.1` (`versionCode` 21) seals the lock preference per user. A protected sibling takes precedence during migration. The existing PIN verifier is unchanged. The in-memory unlock is cleared on background and the biometric restart grace requires a matching local user identifier. Hardware remains optional. Search strings and derived transaction rows remain in memory. A loopback-only development route requests the existing fixed public rates page for the web preview. No wallet content is sent.

Recovery administration consumes a single-use PIN grant bound to the action, space and current session epoch. Snapshot access checks space ownership. Update links use an HTTPS host allowlist and rejected links fall back to the official releases page. Rate responses must match the requested origin. These checks do not provide certificate pinning.

### Previous security history

The following descriptions are version-specific. The figures are asserted by `npm run check:docs` (`scripts/verify-docs-sync.cjs`), so the code and these documents cannot drift apart silently. `4.1.0` adds no cryptographic primitive, key material, permission or network scope: it is the **Ink & Jade** identity and interaction release, whose only code-level security touch is keeping the decorative SVG silent in the browser console (see 10.15). `4.0.0` tightened automatic rate refresh persistence and rejected legacy-scale Syrian rates without rescaling; `3.9.3` closes the **auto-lock grace-window leak** and repairs **recovery-key provisioning** on a fresh install (see 10.13); `3.9.2` added the **strict auto-lock mode** and the **single preview gate** (see 10.12); `3.9.1` added the **user-level biometric session**, the **themed dialogs**, the **report preview before sharing** and the **user-wide debts/wealth** layer; `3.9.0` added the **printed Emergency Recovery Key** (`MFZREC01` with an independent slot, a PIN-only gate and a forgotten-PIN path). Every `3.8.x` capability remains as documented below, and so do the 3.7.2 guarantees (PIN-first lock, instant entry, direction contract).

### 10.15 v4.1.0 additions · إضافات 4.1.0 — Ink & Jade identity, no cryptographic change

`4.1.0` (`versionCode` 20) changes **no cryptographic primitive, no key material, no permission, no stored financial format and no network scope**. `src/lib/crypt.ts`, `src/lib/pin-crypto.ts` and `src/db/sqlite-crypto.ts` carry a **zero diff**.

- **Decorative graphics never reach the DOM as booleans:** `react-native-svg` renders through `createElement(tag, prepare(props))` on web, and `prepare` spreads every remaining prop onto the DOM `<svg>`. A bare `accessible={false}` therefore reached the DOM and React rejected it («Received `false` for a non-boolean attribute»). Both decorative call sites now pass `accessible={Platform.OS === 'web' ? undefined : false}` and hide the graphic with `aria-hidden`, while the native paths keep the exact previous behaviour. Gate: `src/lib/__tests__/v410-web-console-clean.test.ts`.
- **Hidden balances stay hidden:** the balance block keeps `accessibilityElementsHidden` and `importantForAccessibility="no-hide-descendants"`, so this change cannot weaken the `hideAmounts` guarantee, and the eye button keeps its 48dp floor.
- **No new surface:** the redesign touches layout, typography, local fonts, icon vectors and modal layering only. It opens no camera, adds no `QR`, writes no new plaintext file and collects nothing.

### 10.1 Key derivation · اشتقاق المفتاح

| Record | 3.8.0 standard (unchanged since 3.5.0) | Legacy path still supported |
|---|---|---|
| `.mfz` backup (new files) | PBKDF2-HMAC-SHA256, **150,000** iterations, written as `kdfIterations` with `formatVersion: 2` | 12,000-iteration files written by 3.2.x / 3.3.0 restore unchanged |
| App PIN record | PBKDF2-HMAC-SHA256, **100,000** rounds | a 4,000-round record is accepted, then transparently rewritten at 100,000 |
| Local store and recovery card | AES-256-CTR + HMAC-SHA256, encrypt-then-MAC, constant-time compare | unchanged since 3.2.0 |

- The iteration count is **read from each file's own header** (`kdfIterations`), never assumed, and capped at 1,000,000 so a crafted header cannot hang the app.
- A file is authenticated **before** any decryption is returned; a wrong passphrase and a tampered file still produce the same error.

### 10.2 Backup passphrase policy · سياسة عبارة مرور النسخ

- Since `v4.3.0` the `.mfz` backup defaults to the **app PIN** after a real `verifyPin` check; an **independent backup passphrase** (at least 8 characters, letters and digits, symbols recommended) remains an explicit option.
- A 4–6 digit PIN is offline-guessable by whoever holds the file; a strong independent passphrase is recommended. Changing the PIN does not re-encrypt old `.mfz` files — keep the old PIN to open them or create a new backup.
- No server, no key escrow, no recovery: losing the passphrase loses the file.

### 10.3 Attempt counter and escalating lockout · العدّاد والقفل التصاعدي

- The failed-attempt counter lives in **SecureStore** (Keystore-backed): no secret inside it, and it survives a process restart.
- Escalation: **5 failures → 30 seconds → 2 minutes → 10 minutes**.
- A failed counter write degrades to "no PIN set" (fail-safe) — never a crash, never a silent bypass.

### 10.4 Export guard and privacy overlay · حارس التصدير وطبقة الخصوصية

- A plaintext **PDF or CSV** that would carry real figures while hidden-amounts mode is on requires **PIN or biometric proof** first; the amounts stay masked in the preview and on the confirmation screen.
- Declining or failing the proof exports nothing and leaves no temporary file behind.
- The overlay and the guard are **on-device only**; nothing is uploaded and no helper service is contacted.

### 10.5 Exchange-rate hardening · تقوية جلب الأسعار

- Response body capped at **2 MB**; anything larger is rejected before parsing.
- The `Content-Type` must be an HTML page — a redirect to an unknown or binary type is refused.
- An **anomalous jump** in a parsed rate (outside the accepted band) is rejected instead of stored.
- On any failure the app falls back to the **last valid price** and keeps working offline; a failed refresh never empties the rate history.

### 10.6 Device-compatibility key mode (opt-in) · وضع توافق المفاتيح (اختياري)

- Some vendor ROMs (notably MIUI/HyperOS) lose Keystore access after a restart. The app can then fall back to a **locally derived key** kept in private app storage.
- That mode is an **explicit opt-in with a warning**: it protects against key loss, not against a rooted device or a forensic image of the app sandbox. The Android Keystore remains the primary path whenever it is available.

### 10.7 Optional update check · فحص التحديث الاختياري

- Reads only `https://api.github.com/repos/qusaykhadour/mahfazati/releases/latest` — no account, no token, no identifier, no analytics, no cookies.
- **Can be disabled in Settings** → About & Updates. Automatic checks default to on and are limited to one per 24 hours at launch or resume. A manual check is independent. No telemetry, wallet data or device ID is included. GitHub sees network metadata such as the client IP address.
- The five-second deadline covers the response body. Reject redirects, an unexpected response URL, oversized metadata, drafts, prereleases and mismatched stable tags. The OS receives only a locally constructed HTTPS URL for this repository's release page. Later suppresses the banner for 24 hours.
- الفحص التلقائي مفعّل افتراضياً ويمكن إيقافه من «حول التطبيق والتحديثات». لا يرسل أي بيانات محفظة أو معرّفات. ينتهي الطلب خلال خمس ثوانٍ وتبقى الأخطاء الخلفية صامتة.
- The check **never downloads or installs an APK**: it opens the official release page in the browser and nothing more. Installing an APK stays a manual action by the user outside the app (Play policy: no in-app APK download or install).

### 10.8 v3.8.0 additions · إضافات 3.8.0

- **Optional two-factor key envelope (opt-in)** (`src/security/envelope/keyEnvelope.ts`, flag `keyEnvelopeV1` in `src/core/flags.ts`, **enabled since 4.2.0 without automatic migration**): the database key bytes are **wrapped, never regenerated** — `K_pin` derives from the PIN via PBKDF2-HMAC-SHA256, `K_dev` is 32 random bytes in Keystore-backed `SecureStore` that never leave the device, and the two are combined with HKDF-SHA256 (RFC 5869) into a space-bound `KEK`. The wrap is AES-256-CTR + HMAC-SHA256 (encrypt-then-MAC, constant-time compare, canary check), and a wrong PIN and a tampered envelope report the same error. Because the original keys never change, disabling the envelope or rolling back the app stays possible. No biometric dependency anywhere in the path.
- **Data-extraction rules** (`plugins/withDataExtractionRules.js`, enabled by default via the `dataExtractionRules` flag): the generated `res/xml/data_extraction_rules.xml` (Android 12+) and `res/xml/full_backup_content.xml` (API 23–30) explicitly exclude **all five domains** (`root`, `file`, `database`, `sharedpref`, `external`) from `<cloud-backup>` and `<device-transfer>` — zero app data is copied to Google Drive, device-to-device migration, or `adb backup`. `allowBackup="false"` remains the first barrier; the rules are defense in depth. **Zero new permissions**, and the plugin fails safe (warning + skip, never a broken build).
- **Atomic SAF backup writer** (`src/backup/saf/safAtomicWriter.ts`): a seven-step write where the previous backup is only replaced after the new `.tmp` file is fully written **and re-read and verified** (header + HMAC) — any failure deletes the temp file and leaves every previous backup intact. The backup key is read from the session key vault bound to the `UnlockEpoch` and is never written to disk; it is wiped on lock/backgrounding, so export stops safely. Trimming (last five + a monthly copy per month) happens **only after** verification and rename succeed.
- **Deterministic backup nudge** (`src/backup/nudge/nudgePolicy.ts`): a pure, offline function — it triggers on enough new movements since the last nudge, on days elapsed since the last **verified** export, or when records exist with no backup at all; escalating backoff 3 → 7 → 14 days after each dismissal, once per session, and never shown when the granted SAF folder is not writable. No server, no push, no account.
- **Memory-only session cache** (`src/cache/sessionRecordCache.ts`): RAM-only LRU (capped, lazy per space) that **never touches `AsyncStorage` or `SQLite`**; an `UnlockEpoch` race guard rejects writes from a stale epoch and invalidates **synchronously** on lock, backgrounding and space switch, so decrypted secrets cannot survive the lock. Writes are write-through (database first, cache after).
- **Multi-source rate orchestrator + reform guard** (`src/fx/`): schema → absolute range → time jump → **median consensus over ≥ 2 sources** → commit, with `BigInt`-only arithmetic (no float in any monetary path), a 2 MB streaming cap, per-provider circuit breakers, and a last-valid-price fallback that **never invents a rate**. The currency-reform guard detects an ≈×100/×1000 move agreed by two sources across two consecutive fetches and raises `CurrencyReformDetected` **without applying anything automatically**; `confirmReform` starts a new `epochId` and historical transactions keep their stored rate, scale and epoch. No new network scope: the current source remains the same public rate page.
- **100% offline statistical assistant** (`src/insights/`): six deterministic analyses (monthly flow, category breakdown, daily burn + runway, recurring obligations, `μ + 3σ` anomalies with a minimum sample, budget follow-up) reading through the `CacheReader` contract only — **no network, no upload, no external service** — with exact `BigInt` sums, historical rate normalisation per transaction, and an evidence bundle (`txIds`/`window`/`values`) attached to every result. Same inputs ⇒ same outputs byte-for-byte.

### 10.9 v3.8.1 additions · إضافات 3.8.1

`3.8.1` (`versionCode` 14) changes **no cryptographic path, no permission, no network scope and no storage format**. What it does change is what a user can actually see and touch, plus a frozen specification for the next release:

- **Cloud QA pass for 3.8.1 — what actually happened**: the run launched eight personas on device emulators. The **four Arabic personas** ran the walk-through and collected screenshots and actions; **one** of them produced a complete report, and the other three stopped at the report-writing step. The **four English personas never started**. The single cause was the free `OpenRouter` provider rejecting the model id (`unrecognized_model`). The package actually audited was `3.8.0` (`5320ad8`), not `3.8.1`. So no full-coverage claim is made, and the findings that run recorded are open. This is development verification on test devices; it collects, transmits and stores **nothing** about the user.
- **Emergency-gold balance card, light mode only** (`Royal Ivory`): a `#EBF3EF → #E3ECE6 → #F7F1E1` gradient with a `#C9A449` gold border and **WCAG AAA** text contrast, so the balance reads as the most sensitive number on the screen without losing legibility on a bright panel. The dark `Royal Emerald` palette is **byte-identical to 3.8.0** — no colour token outside `src/theme/design-tokens.ts` was introduced, and the AAA figure is a contrast measurement, not a new secret.
- **Tablet layout fixes at `1280×800`**: forms on that width now avoid the keyboard instead of hiding the focused field, and the backup/restore buttons carry gesture-bar-safe padding so no control sits under the system navigation gesture area.
- **48dp minimum touch targets** for `Chip` and `Segmented` on their smaller axis — the accessibility floor for a fingertip on a tablet, with no visual regression on phones.
- **Frozen specification `docs/09-recovery-key.md`** (the **Emergency Recovery Key**, target `3.9.0`): a normative, **locked** document only — **no code ships in 3.8.1**. It specifies 160 bits of entropy printed as Base32 Crockford in 8 groups of 5 characters with a mod-37 check digit and automatic Indic-digit normalisation on input, and a wrap of the **same 64-byte KeyRing** into an **independent Recovery Slot** under PBKDF2-HMAC-SHA256 (100,000 iterations) + HKDF-SHA256 that is **not tied to `K_dev`**. `src/lib/crypt.ts`, `src/lib/pin-crypto.ts` and `src/db/sqlite-crypto.ts` stay **frozen and untouched**. Its honest limit, stated in the spec: a printed key is a **physical secret on paper** — anyone who reads it can attempt the unseal, so protection depends on where the paper is kept.

### 10.14 v4.0.0 additions · إضافات 4.0.0 — local UI and rate-refresh hardening

`4.0.0` (`versionCode` 19) changes **no cryptographic primitive, key material, permission, stored financial format or network scope**. The three frozen crypto files remain untouched.

- **Persistent automatic-rate lock:** a shared local attempt timestamp is stored before any automatic network request and enforces a 30-minute window across screens and app reloads. If the lock cannot be read or written, the automatic request does not run; a network failure preserves the last valid rates. Manual refresh remains available.
- **Syrian rate boundary:** legacy-scale `USD/SYP` values at or above `1000` are rejected; old values are not silently divided or rewritten.
- **No data leaves for the UI changes:** the five-tab navigation, normalized Arabic search, `Inline Accordion` settings and responsive tablet layouts process app data locally.

### 10.13 v3.9.3 additions · إضافات 3.9.3 — the auto-lock leak and recovery-key provisioning

`3.9.3` (`versionCode` 18) changes **no cryptographic primitive, no key material, no permission and no storage format**. It repairs two security-relevant behaviours that `3.9.2` shipped broken:

- **The auto-lock grace window no longer swallows a real exit (P0).** `isBiometricWindow` exists so the late `AppState` pair that MIUI emits after a successful biometric prompt cannot trigger a second lock (an infinite prompt loop). That guard was applied to *every* event, including a genuine HOME press within 4 seconds of unlocking: no exit was recorded, so on return the guard saw "no absence" and the wallet came back **with no PIN**. `decideAppStateEvent` in `src/lib/lock-guard.ts` now returns a `transient` decision for that case: the exit time is recorded, nothing locks *yet*, and the return **after** the window relocks. A return *inside* the window keeps the old ignore semantics, so the MIUI loop fix is preserved. Verified by five unit tests.
- **Saving a PIN now arms the lock.** The standalone "set PIN" button used to store the PIN and leave `lockEnabled = false`; because every `AppState` listener in `LockGate` is gated on `enabled`, the app lock was completely inert while the settings row read "Disabled". A PIN is a lock: `finishPinModal('set')` enables it, and the settings row renders the same stored value the gate reads.
- **Recovery-key provisioning on a fresh install (P0).** Space keys are generated on the first encrypted write. On a brand-new install the recovery setup ran `loadSpaceKeyRing` *before* any write, which fails closed with `space-keys-unavailable` — so an emergency key could never be created. `ensureSpaceKeyRing` (`src/security/recovery/recovery-host.ts`) calls the public `ensureSpaceCryptoKeys` interface, which is idempotent and never rotates an existing key; the strict read-only `loadSpaceKeyRing` is kept for the recovery-comparison and paper-key test paths. `src/db/sqlite-crypto.ts` is consumed through its public interface and **not edited**.
- **Untouched:** `src/lib/crypt.ts`, `src/lib/pin-crypto.ts`, `src/db/sqlite-crypto.ts`; no new permission, no new network scope, no new data collection, no camera and no `QR`.

### 10.12 v3.9.2 additions · إضافات 3.9.2 — lock timing and one export preview gate

`3.9.2` (`versionCode` 17) changes **no cryptographic primitive, no key, no permission and no storage format**. What it changes is *when* the gate closes and *what the user sees before a file leaves the device*:

- **Strict auto-lock with an explicit mode:** `settings.autoLockMode` (`immediate` · `30s` · `60s` · `5m`) is resolved by pure functions in `src/lib/lock-guard.ts` (`resolveAutoLockMs` · `normalizeAutoLockMode` · `immediateRelock`). The default is **immediately on background**: leaving the foreground clears the in-memory verification session, and the cover is raised at that moment. Any unknown or corrupt value falls back to the strict default — never to a longer grace period.
- **A PIN unlock is never resumed:** `persistUnlock` now records the method (`pin` · `biometric`), and `shouldRestoreUnlockOnColdStart` refuses to restore a session that was opened with the PIN. The 15-second persistent-unlock window that defeats the MIUI activity-recreation loop therefore applies to the **biometric** path only. This is a tightening of the gate, not a new secret: nothing is stored beyond the existing tiny lock-state key (`mahfazati.lock.state.v1`), which still carries no financial data.
- **No native dialog survives a background transition:** `useCloseOnAppStateLoss` (`src/lib/app-state-close.ts`) closes every modal (PIN window, report preview, restore dialog) as soon as the app leaves the foreground. That keeps a PIN field or a financial preview from sitting above the lock gate, and it removes the stale secure-window surface that produced the Android 14/15 `NO_SURFACE` freeze after a PIN unlock. `FLAG_SECURE` itself is unchanged and still injected at build time by `plugins/withFlagSecure.js`.
- **One preview gate for plaintext exports:** the debts statement, selected movements, monthly report and all-movements `CSV` are shown in `ReportPreviewModal` before a file is written or shared. The encrypted `.mfz` backup has its own Save and Share actions. The export guard (`guardPlaintextExport`) runs at the moment of the user's explicit action.
- **Untouched:** `src/lib/crypt.ts`, `src/lib/pin-crypto.ts`, `src/db/sqlite-crypto.ts`; no new permission, no new network scope, no new data collection, no camera and no `QR`.

### 10.11 v3.9.1 additions · إضافات 3.9.1 — no cryptographic change at all

`3.9.1` (`versionCode` 16) is a **usage-fix release with zero cryptographic, permission or storage-format change**. What it does, in security terms:

- **One biometric session per user, in RAM only:** the verified-state now lives at the **user** level (`markUserSessionUnlocked` · `isUserSessionUnlocked` · `clearUserSession` in `src/lib/lock-guard.ts`) instead of being tied to the space that was open. It is cleared on idle lock, real background (outside the biometric grace window), user switch and disabling the lock. **Nothing is persisted to disk**, and the biometric and `PIN` paths remain 100% separate — the PIN keeps its own counter and ladder, and hardware stays optional (`android:required="false"`).
- **Cross-space reads are read-only and scope-free:** debts now come from every space of the active user through `readSpaceDBSnapshot` — the encrypted payload of each space is decrypted with the **device key** and the global storage scope is never switched, so no concurrent autosave can write into the wrong space key. Debt writes go through `writeSpaceDB` (one encrypted key per space, plus that space's recovery card).
- **No new plaintext path:** the report preview only *reads* the same HTML that would be written to the PDF; sharing still goes through `guardPlaintextExport` (proof of presence when `hideAmounts` is on) and only from an explicit **Share** button.
- **No system dialog leaks:** every `Alert` is gone from the screens, `pdf-guard` and `share`; `ThemedConfirmDialog` renders inside the app tree **below** the privacy curtain (zIndex 8500 < 9000), so a confirmation cannot survive into the task-switcher snapshot.
- **Untouched:** `src/lib/crypt.ts`, `src/lib/pin-crypto.ts`, `src/db/sqlite-crypto.ts`; no new permission, no new network scope, no data collection, no camera and no `QR`.

### 10.10 v3.9.0 additions · إضافات 3.9.0 — the printed Emergency Recovery Key

`3.9.0` (`versionCode` 15) implements the frozen specification. It adds **no new permission, no new network scope, no new dependency** and touches **none** of the three frozen files (`src/lib/crypt.ts`, `src/lib/pin-crypto.ts`, `src/db/sqlite-crypto.ts`).

- **The paper key — what it is:** 40 characters of `Base32 Crockford` (`0123456789ABCDEFGHJKMNPQRSTVWXYZ`, so no `I`/`L`/`O`/`U`) arranged as **8 groups × 5 characters** — 4 data characters plus 1 check character per group. 20 random bytes (160 bits) encode to the 32 data characters.
- **Per-group check digit `C_g = (Σ v(c_i)·(i+1) + g) mod 37`:** 37 is prime, so a single-character error changes the sum by `Δv·w` with `1 ≤ w ≤ 4` and `|Δv| ≤ 31` — never a multiple of 37, hence always detected. The four weights are distinct modulo 37, so an adjacent transposition inside a group is detected too; the `+ g` term binds each group to its number, so swapping two whole groups is caught even though each group is internally consistent.
- **Honest entropy figure:** a check value may land on 32..36, which has no Crockford symbol, so generation redraws entropy until all eight checks are representable (≈3.2 draws on average). An accepted key is therefore ≈158.3 bits, **not 160** — stated in the code, the tests and here, never hidden.
- **Normalisation before any comparison:** Arabic-Indic (`٠-٩`) and Persian (`۰-۹`) digits become ASCII, letters are uppercased, and bidi marks, zero-width characters and separators are dropped. `U` is refused everywhere with the offending group number, and no comparison ever runs on raw text.
- **The `MFZREC01` seal:** IKM = the 40 normalised characters (never the original 20 bytes — the paper is the only source of truth after printing) → `PBKDF2-HMAC-SHA256` at **100,000 rounds** (the same figure as every other KDF in this document) → `HKDF-SHA256` (fixed `info`) → 64-byte OKM → the **same 64-byte `KeyRing`** sealed with `AES-256-CTR` + `HMAC-SHA256`. The sealed value is 72 bytes: 8 magic bytes + 64 ciphertext. The `keyId` (8 hex bytes) is derived from the **sealed bytes before the MAC**, and the tag is `HMAC-SHA256(macKey, AAD ‖ sealed ‖ keyId)`. Every intermediate buffer is zeroized in a `finally` path.
- **Independence from `K_dev`:** unsealing consumes no `SecureStore` secret, so the slot opens on a clean replacement device, and rotating the device key neither invalidates nor is invalidated by the recovery slot. No PRK or salt is shared between the two key paths.
- **Storage and atomicity:** the slot lives in `expo-secure-store` (`mahfazati.profile.<spaceId>.recovery.slot.v1` plus a non-sensitive `…recovery.meta.v1`), **never** through the encrypted database. Provisioning builds the new slot, unseals it and proves the `KeyRing` matches **byte-for-byte before any write**, then writes, reads back and re-parses; any failure restores the previous snapshot and verifies the restore, and a failed restore raises `rollback-failed` rather than claiming a rollback that did not happen. One slot per space, and rotation replaces it atomically so the previous paper dies immediately.
- **PIN-only gate (decision 4):** `runPinGatedRecoveryAction` runs verify → exactly `true` → work. A malformed PIN is refused *before* any verifier is called (no oracle), a verifier that throws becomes `pin-unavailable` (never a pass), and biometrics are absent from every path of the key — the feature works on any device with no sensor.
- **Forgotten-PIN path (fail closed):** the recovered KeyRing is compared with **this device's** space keys before any write; a mismatch raises `space-mismatch` and writes nothing. Only after a match is the old PIN record cleared and the new one written through the existing `pin-crypto` module, then the slot is rotated.
- **Opt-in yearly reminder (decision 2):** off by default, shown only when the user opted in and at least 365 days have passed since a real verification date; a missing or unreadable date is never promoted into "your key is stale". The notice is **in-app only** — no external system notification.
- **No camera and no QR (decision 3):** 40 characters typed or pasted, never scanned; the `CAMERA` permission stays blocked as before, and no image of the key is ever stored.

---

## 11. SQLite infrastructure and the live ledger · بنية SQLite والدفتر الحي

**الحالة الحالية:** الدفتر الحي الافتراضي ما زال حمولة مشفّرة في `AsyncStorage` عبر `store.tsx` → `storage.ts`. أضاف `3.5.0` طبقة `expo-sqlite` للتهيئة والمخطط والمستودعات والهجرات، وتستخدمها نواة المغلف؛ وحدها **ليست الدفتر الحي**. أضاف M3 **دفتراً صفّياً محلياً اختيارياً** في `SQLite` (`src/db/live-ledger.ts`) خلف علم ميزة لكل مساحة (`mahfazati.ledger.source.v1`، الافتراضي `async`)، لا يُفعَّل إلا بعد ترحيل بحالة `verified` ومطابقة مالية كاملة، ويُرجع بقلب العلم إلى `async` مع إبقاء المصدر دون تعديل. **وجود `schema.ts` وحده لا يثبت تفعيل المستودعات لدفتر الواجهة ولا انتقال بيانات المستخدم.**

الأقسام 11.1–11.6 التالية تصف عقود **نواة SQLite** عند استدعائها، وخطة الترحيل؛ ويُكملها M3 بدفتر صفّي اختياري كما في `docs/08-sqlite-architecture.md`. The default UI ledger still uses the encrypted AsyncStorage payload; the following column/row and migration details apply to the SQLite engine, and the opt-in M3 row-level live ledger reuses them unchanged.

### 11.1 المحرّك أولاً — القياسي وحده · The engine, and what is deliberately absent

| البند · Item | قرار 3.5.0 · Decision |
|---|---|
| المحرّك · Engine | **`expo-sqlite` القياسي** المرفق مع إكسبو نفسه — لا مكتبة قاعدة بيانات أصلية أخرى |
| SQLCipher | **غير مستخدم إطلاقاً · not used at all**: لا حزمة SQLCipher، ولا مكتبة تشفير أصلية إضافية، ولا `.so` جديدة تدخل الحزمة |
| وضع السجل · Journal | `PRAGMA journal_mode = WAL` — قراءة أثناء الكتابة، ومعاملات أقصر وأكثر أماناً على جهاز محلي |
| المفاتيح الأجنبية · FKs | `PRAGMA foreign_keys = ON` عند **كل** فتح اتصال، فالحذف المتسلسل والقيود مضمونة |
| المزامنة · Synchronous | `PRAGMA synchronous = NORMAL` مع `busy_timeout = 5000` لتفادي التصادم بين كتابتين |
| الحمولة · Payload | الحقول الحسّاسة مشفّرة **على مستوى العمود (column-level)** لا ملفاً كاملاً ولا قاعدة كاملة |
| بصمة الصف · Row MAC | `row_mac` لكل صف، يُتحقق منه قبل إعادة أي قيمة حسّاسة |

**لماذا بلا SQLCipher؟** لأن التشفير على مستوى الحقل يعطينا ما نحتاجه فعلاً — سرّية القيم
الحسّاسة داخل الصف — بينما يُبقي الحقول المفهرسة واضحة وقابلة للبحث والفرز. وإدخال SQLCipher
كان سيضيف مكتبة أصلية ثقيلة ومخاطر بناء وABI وتوافق 16 كيلوبايت بلا مقابل أمني ملموس لبياناتنا.

### 11.2 التشفير: ما يُشفَّر بالضبط · Column-level encryption

- الخوارزمية نفسها المعتمدة في التطبيق منذ `3.2.0`: **AES-256-CTR + HMAC-SHA256** (encrypt-then-MAC، مقارنة بزمن ثابت)، لكل حقل على حدة.
- IV عشوائي 16 بايت **لكل حقل**، والـ MAC يُحسب على `version | keyId | table | column | rowId | iv | ciphertext` — فنسخ حقل من صف إلى صف آخر يفشل فوراً.
- **الحقول المشفّرة**: أسماء الحسابات والمساحات والمستخدمين، أرصدة الافتتاح، المبالغ (`amount_enc`)، مبالغ التحويل، أسماء التصنيفات ورموزها، ملاحظات الحركات، المبالغ المقسّمة، سقوف الموازنات، أطراف الديون ومبالغها ومسدّداتها، أهداف الادخار، أسعار السجل (`buy_enc` / `sell_enc`)، وكتلة الإعدادات (`settings_enc`).
- **الحقول الواضحة عمداً**: المعرّفات، `space_id`، النوع، العملة، `occurred_at_ms`، `date_ymd`، `month_ym`، وحقول `*_sort_minor` — لأنها كل ما يحتاجه الفرز والفلترة والفهارس.
- **المفاتيح**: مفتاح تشفير ومفتاح MAC ومعرّف نسخة لكل مساحة، تُحفظ في `SecureStore` المدعوم بالـ Keystore تحت الأسماء التالية حصراً:
  `mahfazati.profile.<spaceId>.sqlite.enc.v1` · `mahfazati.profile.<spaceId>.sqlite.mac.v1` · `mahfazati.profile.<spaceId>.sqlite.keyid.v1`.
  المفاتيح **لا تغادر `SecureStore` ولا الجهاز**، ولا تُكتب داخل قاعدة البيانات ولا في أي ملف، ولا تُرسل إلى أي جهة.

### 11.3 المقايضة بصراحة: العمود `amount_sort_minor` · The sortable-amount trade-off

لا يمكن ترتيب نص AES تشفيرياً بمعنى مالي، فكل مبلغ مشفّر (`amount_enc`) يقابله عمود واضح
`amount_sort_minor` يُستعمل للفرز والتجميع والتقارير دون فكّ كل الصفوف. هذا يعني أن **قيمة قابلة
للمقارنة بالمبلغ تبقى ظاهرة داخل ملف القاعدة**، لكنها **محمية بـ`row_mac`**: أي تعديل عليها
يُكتشف ويُرفض بـ`DataTamperError` بدل أن يُقرأ رصيداً مزيفاً. التنازل الأمني صريح: سرّية القيمة
الأصلية محفوظة في العمود المشفّر، ومقاربتها العددية مكشوفة لمن يملك الملف. من يفضّل إخفاء
المبلغ حتى عن الفرز يمكنه إسقاط `amount_sort_minor` وقبول فكّ كل الصفوف عند التقارير — قرار
مقايضة معلن لا خفاء فيه.

### 11.4 الترحيل: ذرّي، مُتحقَّق، وغير مدمّر · Atomic, verified, non-destructive migration

- الترحيل يتم داخل **معاملة واحدة** (`BEGIN IMMEDIATE` … `COMMIT`): إما تُنقل كل الكيانات أو لا شيء.
- **تحقق بـ`BigInt`**: تُقارن الأرصدة المعاد حسابها من المصدر مع الأرصدة المعاد حسابها من SQLite، إضافةً إلى عدد الصفوف في كل جدول — بأعداد صحيحة كاملة بلا حساب عائم.
- **مصدر JSON المُشفّر يبقى دون حذف**. المسار الافتراضي `async` يستمر بقراءة حمولة `AsyncStorage` المشفّرة وكتابتها؛ وبعد ترحيل M3 المتحقّق يصبح المصدر للقراءة/الطوارئ فقط ولا يُحدَّث، أما الكتابة الصفّية فتذهب إلى `live-ledger.ts` داخل معاملة `SQLite` واحدة لكل عملية. الرجوع بقلب العلم يعيد القراءة من اللقطة الأصلية التي لم تُمسّ.
- **حالة الترحيل محفوظة** (`migration_state`) مع بصمة المصدر والهدف، فإعادة الفتح تعرف تماماً أين توقّف الترحيل.

### 11.5 الانقطاع والتراجع · Crash and rollback guarantees

| متى يقع الانقطاع | ماذا يحدث عند الفتح التالي |
|---|---|
| قبل أخذ نسخة الطوارئ | لا شيء تغيّر: يُعاد الترحيل من البداية |
| بعد النسخة وقبل النسخ | قاعدة SQLite الجزئية تُهمَل ويُعاد البدء من النسخة |
| أثناء النسخ (داخل المعاملة) | SQLite يُرجِع المعاملة تلقائياً؛ لا يظهر نصف نقل |
| بعد النسخ وقبل التحقق | يُعاد التحقق؛ وإن فشل تُهمَل القاعدة الجديدة ويبقى JSON |
| بعد التحقق وقبل التفعيل | يُفعَّل SQLite فقط إن طابقت بصمة المصدر |
| بعد تفعيل M3 المتحقّق | تعتمد المساحة على الدفتر الصفّي؛ أي كتابات لاحقة تذهب إلى `live-ledger.ts` وتُقفل بمراجعة تصاعدية، والرجوع بقلب العلم إلى `async` |

التراجع لا يحتاج إعادة كتابة JSON لأنه لم يُحذف أصلاً — وهذا هو سبب بقائه في `3.5.0` واستمراره في الإصدار الحالي. **حدّ الرجوع المسجَّل:** قلب العلم إلى `async` يقرأ لقطة ما قبل الترحيل، لذلك لا تظهر الحركات التي كُتبت في المسار الصفّي بعد التفعيل حتى إعادة الترحيل/الدمج؛ صفوفها تبقى مشفّرة في `SQLite`.

### 11.6 16 كيلوبايت و`arm64-v8a` · Page size and ABI

`expo-sqlite` القياسي يأتي بالمحرّك الأصلي المُجمَّع مع إكسبو، ولا نضيف أي مكتبة أصلية جديدة في
`3.5.0` (لا SQLCipher ولا تشفير أصلي خارجي)، فتبقى الحزمة على **`arm64-v8a`** بالتوازي مع بقية
المعماريات، ومتوافقة مع متطلب **صفحات الذاكرة 16 كيلوبايت** في Google Play. CI يتحقق من أن
المكتبات الأصلية داخل الحزمة المبنية محاذاة فعلاً لصفحات 16 كيلوبايت، لا من المانيفست فقط.

---

## 12. Network scope, stated precisely · نطاق الشبكة بالدقة الكاملة

التطبيق **محلي بالكامل**: كل حساب وكل تقرير وكل حفظ يقع على الجهاز. لا يوجد خادم للمشروع، ولا
مزامنة سحابية، ولا حساب مستخدم، ولا تحليلات، ولا تقارير أعطال. النطاقات الخارجة **نطاقان
اختياريان فقط، لا ثالث لهما**:

| # | الوجهة · Destination | الطريقة · Method | الترويسات · Headers | ما لا يُرسَل أبداً |
|---|---|---|---|---|
| ١ | `https://sp-today.com/` — صفحة أسعار عامة | `GET` واحد عند طلبك أو محاولة صامتة واحدة يومياً | `User-Agent` ثابت و`Accept` لنوع HTML فقط | لا كوكي، لا رمز دخول، لا معرّف جهاز، لا معرّف إعلان، لا مبالغ، لا أسماء حسابات، لا أي بيانات مستخدم |
| ٢ | `https://api.github.com/repos/qusaykhadour/mahfazati/releases/latest` | طلب قراءة تلقائي مرة كل ٢٤ ساعة على الأكثر أو عند التحقق اليدوي | ترويسة قبول بيانات الإصدار العامة فقط، دون معرّف أو حساب |

- **لا شيء غير هذين النطاقين**: لا إعلانات، ولا تحليلات، ولا SDK يفتح اتصالاً، ولا نطاق ثالث مخفي في أي وحدة.
- **الأسعار**: طلب قراءة صفحة عامة فقط، بلا اعتماد وبلا تسجيل. الاستجابة محدودة بـ2 ميغابايت، ويُفحص `Content-Type`، وتُرفض القفزة الشاذة، ويُرجَع إلى آخر سعر صحيح عند الفشل.
- **فحص التحديث**: اختياري، و**يمكن تعطيل فحص التحديث من الإعدادات** — وعندها يتوقف الفحص التلقائي وتبقى إمكانية التحقق اليدوي. وهو لا ينزّل أي `APK` ولا يثبّته: يفتح صفحة الإصدار الرسمية في المتصفح فقط.
- **ما يراه الطرف الآخر** هو ما يراه أي موقع ويب: عنوان IP لاتصالك وبيانات HTTP القياسية. هذا خاصية الشبكة نفسها، وليس ميزة في التطبيق، ويمكن تجنّبه بالكامل: أدخل الأسعار يدوياً وعطّل فحص التحديث.

---

## 13. Local-only notifications · تنبيهات محلية 100%

| Question | Answer |
|---|---|
| What schedules reminders? | Android's local notification API through `expo-notifications` with an absolute `date` trigger — computed on the device from the debt's due date. |
| Is there any push service? | **No.** No FCM token, no APNs, no cloud scheduler, no background worker: the app posts local notifications itself while the OS holds the schedule. |
| What data is sent? | **None over the network.** The OS schedules the reminder locally. With amounts visible, the text can include the person, remaining amount and due date. |
| What changes when amounts are hidden? | Debt reminders use a generic title and `•••••` instead of names, free text or formatted amounts. Individual reminder metadata contains only the reminder kind and debt ID. |
| What about pending reminders? | Changing the setting in either direction reschedules pending debt reminders. When hiding, the app cancels exposed entries before checking permission for replacements. This does not recall notifications already delivered. |
| When is permission requested? | Only when the user turns on the **first** reminder (`POST_NOTIFICATIONS`), never at boot and never silently in the background. |
| What cancels a reminder? | Full payment, archiving or deleting the debt — the stored identifier is cancelled; the user can also cancel explicitly from the debt card. |
| Play compliance | Declaring and using only local notifications keeps the app inside Google Play policy; there is no push/FCM declaration to make and no background location. |

**الخلاصة:** التذكيرات محلية بالكامل — تُجدول على الجهاز، ولا تُرسل أي بيانات إلى أي خدمة، والإذن يُطلب عند تفعيل أول تذكير فقط، ويُلغى التذكير فور السداد الكامل أو الأرشفة أو الحذف.

عند إخفاء المبالغ، يظهر في تذكير الدين عنوان عام و`•••••` بلا اسم أو وصف أو مبلغ. يتغيّر محتوى التذكيرات المعلّقة عند الإخفاء والإظهار، ولا يسحب التطبيق إشعاراً سبق أن عرضه النظام.

---

## 14. Launcher shortcuts · اختصارات المشغّل (3.6.0)

أربعة اختصارات تظهر عند الضغط المطوّل على أيقونة «محفظتي». هذا القسم يحدّد بدقّة **ما يستطيعه الاختصار وما لا يستطيعه**، لأنه سطح جديد يمكن أن يُساء فهمه كأنه «تنفيذ سريع».

| # | المعرّف · id | الرابط العميق · Deep link |
|---|---|---|
| ١ | `shortcut_expense` | `mahfazati://tx-new?kind=expense&source=shortcut` |
| ٢ | `shortcut_income` | `mahfazati://tx-new?kind=income&source=shortcut` |
| ٣ | `shortcut_transfer` | `mahfazati://tx-new?kind=transfer&source=shortcut` |
| ٤ | `shortcut_search` | `mahfazati://transactions?focus=search&source=shortcut` |

### 14.1 ما يفعله الاختصار · What a shortcut can do

- **يفتح شاشة واحدة داخل التطبيق** فقط: شاشة إضافة حركة مع نوع محدّد مسبقاً، أو شاشة الحركات مع تركيز حقل البحث. لا شيء غير ذلك.
- **يعبّئ الحقل مسبقاً** ولا يملأ مبلغاً: المبلغ والتصنيف والملاحظة تُدخل يدوياً، والحفظ يبقى **ضغطة صريحة** من المستخدم (`TxForm` لا يحفظ من رابط).
- **يمرّ عبر `LockGate`**: إن كان التطبيق مقفلاً فلا تظهر أي شاشة قبل نجاح الرمز أو البصمة (أو اختيار المستخدم). الوجهة تُحفظ في الذاكرة وتُستأنف بعد الفتح فقط.
- **يعمل كتنقّل عادي**: يُستخدم `router.push` لا `replace`، فيعود زر الرجوع إلى الشاشة السابقة بشكل طبيعي.

### 14.2 ما لا يفعله الاختصار · What a shortcut never does

- **لا مبلغ ولا ملاحظة في الرابط**: أي رابط يحمل `amount` أو `note` (أو `save`) يُرفض في وقت التشغيل، والرابط الرسمي المولّد لا يحتويهما أصلاً — فلا مبالغ مالية في سجلّ المشغّل ولا في أي نسخة من الرابط.
- **لا حفظ تلقائي ولا كتابة**: لا يوجد مسار «سجّل هذه الحركة» من خارج التطبيق؛ لا حركة تُكتب إلا بعد ضغط «حفظ».
- **لا صلاحيات جديدة**: الإضافة لا تلمس `uses-permission` إطلاقاً. الاختصار لا يطلب تخزيناً ولا كاميرا ولا تثبيت حزم ولا أي وصول شامل للملفات.
- **لا عمل خلفي ولا شبكة**: لا مزامنة، لا تحليلات، لا نطاق جديد — الاختصار لا يفتح أي اتصال.
- **لا تجاوز للقفل**: لا يوجد مسار يفتح شاشة مالية دون نجاح `LockGate`، ولا يُستهلك الاختصار قبل الفتح.
- **لا بقاء بين عمليات التشغيل**: الوجهة المعلّقة تعيش في **ذاكرة العملية فقط**؛ لا `AsyncStorage` ولا `SecureStore`، فإقلاع بارد لا يعيد تنفيذ اختصار قديم.

### 14.3 كيف يُفرَض ذلك · How it is enforced

- **وقت البناء** (`plugins/withAndroidShortcuts.js`): يولّد أربعة عناصر `<shortcut>` فقط، بلا `categories` وبلا `android.shortcut.conversation`، ويكتب `<meta-data android:name="android.app.shortcuts"/>` داخل نشاط `MAIN` مرّة واحدة. و**حارس سياسة** يرفض الحقن كاملاً (تحذير صريح، والبناء يكمل) إذا كان المانيفست المحلول يحمل `android:allowBackup="true"`، أو ظهرت صلاحية من حقبة التخزين الواسع/تثبيت الحزم (`READ/WRITE_EXTERNAL_STORAGE`, `MANAGE_EXTERNAL_STORAGE`, `REQUEST_INSTALL_PACKAGES`)، أو احتوى أي رابط على `amount`/`save`/`note`.
- **وقت التشغيل** (`src/lib/pending-route.ts`): قائمة بيضاء صريحة — مخطط `mahfazati://` ومساران فقط، مع رفض كل ما عداهما (بما فيه `http(s)` والمضيف المجهول و`kind=delete`)، وتخزين في الذاكرة، واستئناف واحد بـ`router.push`، وحاجز يمنع الاستئناف قبل استقرار توجيه الإقلاع وعندما لا يكون قرار الإقلاع هو الرئيسية.
- **الترتيب مع القفل** (`src/components/LockGate.tsx`): الاستئناف يقع داخل تأثير React بعد تثبيت حالة «غير مغطّى» — أي بعد أن يصبح التطبيق مفتوحاً فعلاً — ويُصفَّر العلم فور عودة أي غطاء قفل. لا استئناف قبل الفتح إطلاقاً.

### 14.4 الحدّ الصادق · Honest limits

الاختصارات **ليست** مساراً أقصر يتجاوز القفل، ولا وسيلة لتسجيل مبلغ من شاشة المشغّل، ولا قناة لتمرير أرقام مالية عبر رابط قابل للمشاركة. من يملك الجهاز مفتوحاً يملك التطبيق كما كان قبل 3.6.0 — الاختصار يوفّر ضغطة واحدة، ولا يغيّر نموذج الأمان.


## 4.2.0 · دفتر موحّد / Unified ledger

تُجمع السجلات التي يملكها المستخدم نفسه فقط. لا يُحذف الأصل عند الجمع. في معاينة الويب يُخزّن محلياً مُتحقّق مملّح للرمز. تثبيت مفاتيح شهادات الأسعار خاص بأندرويد.

Only records owned by the same user are combined. Source data is retained. The web preview stores a salted PIN verifier locally. Rate certificate pins apply to Android only.


## 4.2.1 · تحسينات الرمز والتحويل / PIN derivation, transfer entries and tablet UI

يُشتق رمز الدخول في مهمة أصلية خارج خيط الواجهة على أندرويد، مع بقاء المحرك المفسح بديلاً عند غياب الوحدة. تُسجَّل قيود فرق التصريف والعمولة في مجموعة التحويل بوسم `affectsBalance: false` فلا تتكرر الخصومة. لا صلاحية جديدة ولا نطاق شبكة جديد ولا تغيير في صيغة التخزين أو مسارات التشفير المجمّدة.

PIN derivation runs in a native background task on Android with the software engine as fallback. FX spread and commission entries in a transfer group carry `affectsBalance: false` to avoid double debits. No new permission, network scope, storage format change or frozen-crypto modification.


## 4.2.2 · توقيع الحزمة والتحقق منها / Release signing and package verification

فُعّل توقيع V1 (JAR) وV2 وV3 صراحةً في بناء إصدار أندرويد، وأضيف فحص صارم يمنع نشر حزمة بلا `META-INF/MANIFEST.MF` أو بلا نتيجة `apksigner` مؤكدة لمخططي V1 وV2. لا صلاحية جديدة ولا نطاق شبكة جديد ولا تغيير في صيغة التخزين أو مسارات التشفير المجمّدة. نتيجة الاختبارات: ١٬٦٩٥ اختباراً ناجحاً في ٩٧ مجموعة وتُخطّيت ٤ اختبارات.

Android release builds now enable V1 (JAR), V2 and V3 signing explicitly, and a strict gate rejects any APK without `META-INF/MANIFEST.MF` or verified V1/V2 `apksigner` results. No new permission, network scope, storage-format change or frozen-crypto modification. Test result: 1,695 tests passed across 97 suites, 0 skipped.

## 4.2.3 · عزل التركيز / Focus isolation

تتم إدارة التركيز داخل حاوية الإدخال النشطة. تُرفض نتائج القياس المتأخرة عند انتقال التركيز أو إغلاق النافذة، وتبقى ستارة الخصوصية على كامل الشاشة.

Build 25 changes input layout only. Focus measurements are scoped to one scroll container. No new permissions, network requests or stored credentials. Local checks covered 1,707 passing tests across 98 suites, 0 skipped.
