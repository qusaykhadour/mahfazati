# Security Policy · سياسة الأمان

**Application · التطبيق:** Mahfazati (محفظتي) — `com.mahfazati.app`
**Version · الإصدار:** 3.4.0 (`versionCode` 7)
**Contact · التواصل:** qusay.khadoor@gmail.com
**Last updated · آخر تحديث:** 2026-12-08

---

## 1. Security model · نموذج الأمان

Mahfazati is a **local-first** app. There is no backend, no user account, and no telemetry. Its security promise is narrow and testable:

| Property | How it is achieved |
|---|---|
| **Confidentiality at rest** | Every byte written to disk (database, internal backups, rescue box, receipts) is encrypted with **AES-256-CTR + HMAC-SHA256** (encrypt-then-MAC) before it touches storage. |
| **Key protection** | The data key is 32 random bytes generated on device and stored in the **Android Keystore** (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`). It is never exported, logged, or transmitted. |
| **No plaintext fallback** | Fail-closed: if encryption is unavailable, the app refuses to write. A corrupted or unreadable store is never overwritten with an empty one. |
| **No cloud leakage** | `android:allowBackup="false"` disables Android cloud backup and `adb backup` for all app data. |
| **No shoulder-surfing** | `FLAG_SECURE` is injected at build time into `MainActivity` — screenshots, screen recordings and the recents thumbnail are blocked. |
| **Least privilege** | Runtime permissions are limited to biometrics and notifications. Camera, microphone, external storage and overlay-window permissions are **removed at build time** via `blockedPermissions` (`tools:node="remove"`). `MANAGE_EXTERNAL_STORAGE` is not requested at all. |
| **Narrow storage access** | The only writable folder outside the sandbox is the user-chosen `Mahfazati` folder, granted once through **Android's StorageAccessFramework (SAF)** and accessed through `content://` URIs. No broad storage permission exists. |
| **App-door lock** | Optional dual lock: a 4–6 digit PIN stored **only as a PBKDF2-HMAC-SHA256 hash** (100,000 rounds, random 16-byte salt) in Keystore-backed `SecureStore`, plus optional biometric unlock, with a **SecureStore attempt counter and an escalating lockout** (5 failures → 30 s → 2 min → 10 min). |
| **Portable encrypted backups** | `.mfz` files: AES-256-CTR + HMAC-SHA256 under a key derived from a **backup passphrase separate from the app PIN** (PBKDF2, 150,000 iterations in new files), with a self-describing `formatVersion: 2` header. |
| **Two network scopes, both optional** | Offline by design. Exactly two user-triggered HTTPS reads: the public exchange-rate page `https://sp-today.com/`, and the public GitHub Releases API `https://api.github.com/repos/qusaykhadour/mahfazati/releases` for the optional update check, which can be disabled in Settings. No cookies, no identifiers, no financial data, no analytics. |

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
| PIN format | 4–6 digits, digits only, chosen and changeable by the user |
| Storage | `SecureStore` (`mahfazati.pin.v1`), Keystore-backed, `WHEN_UNLOCKED_THIS_DEVICE_ONLY` — never in AsyncStorage, never in the database file |
| What is stored | Salt (random 16 bytes) + PBKDF2-HMAC-SHA256 hash, **100,000 rounds**, 32-byte output + round count + creation time. A record written by an older build with 4,000 rounds is accepted and **upgraded to 100,000 on the next successful unlock** |
| Verification | Constant-time comparison of the derived hash; the PIN itself is never held in memory beyond the check |
| Lockout | **5 consecutive failures → 30 seconds → 2 minutes → 10 minutes** (escalating). The attempt counter lives in **SecureStore** (Keystore-backed), contains no secret and survives a process restart. Write failures degrade to "no PIN set" (fail-safe), never to a crash |
| Biometrics | Optional, delegated to the Android OS (`LocalAuthentication`); the app never receives biometric material |
| Persistence | A successful unlock is held for the app session (module-level), so a UI-tree remount / activity restart does not re-prompt; a real idle lock re-arms the gate |
| Leakage | The PIN is never transmitted, never written to logs, never included in exports or backups |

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

**What one `.mfz` file contains (user-wide bundle) · ماذا يحتوي الملف الواحد.** Since `3.2.0` a backup is **one file per user**, not per space. The encrypted payload is a JSON envelope `{ kind: "mahfazati-user", version: 1, user: { id, name }, exportedAt, spaces: [ { id, name, db }, … ] }` covering **every space of that user**, each with its own fully isolated database. The readable header therefore carries the **user** id/name (not a space), while individual space ids, names and data live **only inside the encrypted payload**. Restoring rebuilds each space under its own storage keys, sanitizing every database with the same import validation as a normal import, so spaces stay isolated from each other. Legacy single-space `.mfz` and old `.json` files still restore through the compatibility path. A backup is written **silently** into the app-internal `Mahfazati` folder every time, and into the user-granted SAF folder when that grant exists — the Android share sheet opens only when the user taps "share".

**The honest brute-force limit.** A 4–6 digit PIN gives an attacker 10,000–1,000,000 candidates, and `.mfz` carries everything needed to test them offline: salt, iteration count and MAC. **150,000 PBKDF2 iterations** make each guess costlier than a bare SHA-256, and a backup passphrase of 8+ characters with letters and digits moves the search space out of reach — but the iterations **do not turn a short PIN into a strong secret**: a single machine with a GPU can plausibly exhaust a 6-digit PIN space in hours, not years. Consequences, stated plainly:

- **No server, no escrow, no recovery.** If the passphrase is lost, the file is unreadable, and the developer cannot help. There is no "forgot passphrase" path.
- Keep a **strong device screen lock**; keep `.mfz` files private; do not send them over channels you do not trust.
- The format protects against casual access and corrupted media, **not** against a determined attacker holding the file.

### 2.3 Restore behaviour · سلوك الاستعادة

- Import validates the header strictly **before** any decrypt attempt (format, version, KDF name, hex lengths, round bounds). Anything malformed ⇒ `mfz-corrupt`; a valid header with a wrong key ⇒ the same error as a bad MAC (`mfz-wrong-pin`), so an attacker learns nothing from the distinction.
- A restore takes a **safety backup of the current database first**, then replaces it — a wrong or stale file can be rolled back.
- Restored files never bypass the app's encryption: the plaintext database is re-sealed with the device Keystore key immediately.

### 2.4 Backup passphrase, separate from the app PIN · عبارة مرور النسخ منفصلة عن رمز التطبيق

Since `3.4.0` the `.mfz` key derives from a **backup passphrase**, not from the app PIN:

| Rule | Detail |
|---|---|
| Minimum | **At least 8 characters**, letters **and** digits; symbols are recommended |
| Why | A 4–6 digit PIN has at most 10⁶ values and is guessable offline against a stolen `.mfz`. A passphrase with letters and digits raises the search space by orders of magnitude |
| Using the app PIN instead | **Explicit opt-in only.** The backup screen shows a warning that a short numeric PIN is offline-guessable, and the choice requires a second confirmation |
| Storage | The passphrase is never stored, never logged, never transmitted; only the derived key exists while the operation runs |
| Recovery | Still none — no server, no escrow, no "forgot passphrase" path |

The warning is not decorative: it is what keeps the convenient path available without pretending it is as strong as the safe one.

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

## 4. The `Mahfazati` folder — SAF only · مجلد «محفظتي» عبر SAF فقط

| Question · السؤال | Answer · الجواب |
|---|---|
| How is the folder granted? | The user picks/creates it once through **Android's StorageAccessFramework** (`requestDirectoryPermissionsAsync`); the app stores only the returned **tree URI** and works with `content://` children. |
| Is a storage permission required? | **No.** SAF access needs **no manifest permission**. |
| Is `MANAGE_EXTERNAL_STORAGE` used? | **No — it is absent from the app entirely.** The app does not request all-files access and does not qualify for it (it is not a file manager). |
| Legacy storage permissions? | `READ_EXTERNAL_STORAGE` and `WRITE_EXTERNAL_STORAGE` remain inside `blockedPermissions`, so the build removes them even if a dependency requests them. |
| What is written there? | Encrypted `.mfz` backups on request, and exported `PDF` copies after sharing — nothing else, and only while the grant holds. |
| What is never written there? | The app's encrypted database, receipt originals and the Keystore. Those stay in the private app sandbox. |
| File names | Sanitized: separators, `..`, hidden names and control characters rejected, extension forced to `.mfz`/`.pdf`; path traversal is not reachable through this API. |
| Can it enumerate the device? | No. Discovery is limited to `listBackups()` reading the granted tree for `.mfz` entries. |
| User-visible? | Yes — the folder belongs to the user. `.mfz` files are encrypted; PDFs are plaintext. Revoking/removing the folder stops all writes; the app degrades gracefully (no crash). |

---

## 5. Exports, PDF guard and temporary files · التصدير وحارس PDF والملفات المؤقتة

- **PDFs are generated locally** with `expo-print` (HTML → PDF on device). Nothing is uploaded for rendering.
- **Export guard (`hideAmounts` + proof)**: when hidden-amounts mode is active and an export would contain real figures, the app requires **PIN or biometric proof** first — a dedicated confirmation screen, not a tap on a generic "OK" — before it emits a plaintext PDF or CSV. Amounts stay masked in the preview and on the confirmation screen, and nothing is exported if the user declines or fails the check. This prevents an accidental plaintext leak of the very numbers the user chose to hide on screen.
- **Privacy overlay**: the guard and the overlay that masks amounts are **on-device UI only** — no upload, no helper service, no screenshot leaves the device in 3.4.0.
- **Destination**: the shared file goes through the system share sheet; a copy is written into the `Mahfazati` folder **only if the user granted it**, and failure to copy never fails the export.
- **Temporary cleanup**: the cache PDF is deleted **immediately** in a `finally` block after sharing, so no plaintext financial PDF lingers in app storage. Text/CSV/JSON temp files are deleted after a short delay (enough for the receiving app to copy) and are also swept by the boot-time cache cleanup.
- **Size cap**: multi-transaction exports are limited to **300 rows** per file, which keeps HTML/PDF generation bounded and avoids pathological memory use on low-end devices.
- **Export contents are user-chosen** — the app does not add hidden identifiers, analytics or account data to exports.

---

## 6. Supported versions · الإصدارات المدعومة

| Version | Supported |
|---|---|
| 3.4.x | ✅ Active — security fixes land here |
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
- The encryption scheme in `src/lib/crypt.ts`, the PIN/`.mfz` implementation in `src/lib/pin-crypto.ts`, and the receipt pipeline in `src/lib/receipts.ts`.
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
- The backup passphrase is **separate from the app PIN** (≥ 8 characters, letters + digits, symbols recommended); deriving a backup key from the app PIN is an explicit opt-in behind a warning.
- A plaintext PDF/CSV export in hidden-amounts mode requires **PIN or biometric proof** before it is produced, and the amounts stay masked throughout the confirmation.
- Exchange-rate reads are bounded: **2 MB response cap**, `Content-Type` check, **anomalous-jump rejection**, and a fallback to the **last valid price** — a bad response can never empty the rate history.
- The optional update check reads only the public GitHub Releases API, can be disabled in Settings, and **never downloads or installs an APK** — it opens the official release page in the browser.
- CI asserts the invariant on the **built** artifact, not only on the manifest source: `debuggable=false`, `allowBackup=false`, no `MANAGE_EXTERNAL_STORAGE`, and 16 KB page alignment of the packaged `arm64-v8a` native libraries.
- Restores take a safety backup of the live database **before** replacing it.
- Storage stays narrow: `MANAGE_EXTERNAL_STORAGE` absent, legacy storage permissions blocked at build, and the only external writer is the user-granted SAF `Mahfazati` folder with sanitized names and extension enforcement.
- Exported PDFs pass through the `hideAmounts` confirmation guard, are capped at 300 rows, and their cache copies are deleted immediately after sharing.
- Deep validation on load/import: every entity, amount cap (`10^15`), string bounds, and receipt filenames are sanitized (path traversal rejected).
- `purgeAll()` removes every `mahfazati.*` key (all profiles), the Android Keystore key, the PIN record, the **whole** `document/receipts` tree for every profile, cached temp files, and all in-memory key material — best-effort, never throwing.
- Temporary cache and picker/image-manipulator leftovers are cleaned once at boot.
- 257+ unit tests, including tamper-detection, constant-time MAC comparison, `.mfz` round-trip and wrong-PIN handling, SAF name sanitization and frozen-FX-rate regressions, run on every push.
- Release builds are minified and shrunk with R8; `mapping.txt` is archived per release for crash analysis.
- `npm audit` is reviewed before releases; only build-time tooling advisories are accepted.

---

## 9. Arabic summary · ملخّص عربي

- التطبيق محلي بالكامل: لا خادم، لا حساب، لا تتبّع، ولا جمع بيانات.
- كل ما يُكتب على القرص مشفّر AES-256 مع مصادقة HMAC-SHA256، والمفتاح داخل Android Keystore ولا يغادر الجهاز.
- **القفل المزدوج**: رمز ٤–٦ أرقام يُخزَّن **تجزئة PBKDF2-HMAC-SHA256 فقط** (**100,000 دورة** وملح عشوائي ١٦ بايت داخل SecureStore المدعوم بالـ Keystore)، مع بصمة اختيارية، وعدّاد محاولات في SecureStore وقفل **تصاعدي**: ٥ محاولات خاطئة ← ٣٠ ثانية ← دقيقتان ← ١٠ دقائق. سجلّ قديم بـ4000 دورة يُقبل ثم يُرقّى تلقائياً إلى 100,000. الرمز لا يُخزَّن ولا يُسجَّل ولا يخرج من الجهاز. القفل يحمي **باب التطبيق**، لا مفتاح قاعدة البيانات.
- **نسخ `.mfz`**: حاوية JSON **نصية الترويسة**، باطنها مشفّر AES-256-CTR + HMAC-SHA256 بمفتاح مشتق من **عبارة مرور للنسخ منفصلة عن رمز التطبيق** (`PBKDF2-HMAC-SHA256`، **150,000 دورة** في الملفات الجديدة، `formatVersion: 2` و`kdfIterations` داخل الترويسة)، والملح والـ IV وعدد الدورات داخل الملف حتى يُفكّ على أي هاتف وبعد تغيير رمزك؛ وملفات 3.2.x / 3.3.0 بـ12000 دورة تُفتح كما هي. **الحدّ الصادق**: رمز أو عبارة مرور قصيرة قابلة للتخمين بلا إنترنت لمن يسرق الملف — لا خادم ولا استعادة مفاتيح ولا استرجاع من المطوّر، والحماية الحقيقية عبارة مرور قوية (٨ أحرف على الأقل، حروف وأرقام) وقفل شاشة قوي وملف محفوظ في مكان خاص.
- **مجلد «محفظتي»**: يُمنح مرة واحدة عبر **SAF**، ويُحفظ معرّف الشجرة وحده. **لا وجود لـ`MANAGE_EXTERNAL_STORAGE`**، وصلاحيتا التخزين القديمتان محجوبتان وقت البناء، والـ SAF لا يحتاج أي صلاحية في المانيفست. قاعدة البيانات تبقى مشفّرة في تخزين التطبيق الخاص ولا تُكتب في المجلد.
- **بطاقة الاسترجاع**: نسخة ثانية مشفّرة من قاعدة البيانات، مفتاحها مشتق داخل التطبيق من بذرة محلية (لا من الـ Keystore) لإنقاذ البيانات إذا ضاع مفتاح الـ Keystore على أجهزة شاومي. تفاصيلها وحدود حمايتها في القسم ٣ — هي تحمي من ضياع المفتاح لا من اختراق الجهاز.
- **تصدير PDF**: يُولَّد محلياً بـ`expo-print`؛ ولو كان وضع إخفاء المبالغ مفعّلاً فلا يُصدر التطبيق أرقاماً حقيقية في PDF أو CSV بلا **إثبات بالرمز أو البصمة** أولاً، والمبالغ تبقى مخفية في شاشة التأكيد والمعاينة؛ وإن رفضت أو فشل التحقق فلا يُصدَّر شيء ولا يُكتب ملف مؤقت. النسخة المؤقتة تُحذف فوراً بعد المشاركة، والتصدير محدود بـ٣٠٠ حركة. ملف الـ PDF **غير مشفّر**: من يملكه يقرأ كل الأرقام. كل الحارس وطبقة الخصوصية يعملان **على الجهاز فقط**.
- **الشبكة**: نطاقان اختياريان فقط، كلاهما يبدأ بطلبك: قراءة صفحة أسعار عامة عبر HTTPS (`sp-today.com`)، وقراءة عامة لـ`api.github.com` لفحص التحديث الاختياري **القابل للتعطيل من الإعدادات** — بلا حساب ولا كوكي ولا معرّف ولا بيانات مالية. جلب الأسعار محصَّن: سقف ٢ ميغابايت، وفحص `Content-Type`، ورفض القفزة الشاذة، والرجوع إلى **آخر سعر صحيح** عند الفشل. وعند الفشل يبقى التطبيق يعمل بلا إنترنت.
- **فحص التحديث**: لا ينزّل أي ملف `APK` ولا يثبّته إطلاقاً — يفتح صفحة الإصدار الرسمية في المتصفح فقط، والتثبيت يبقى فعلاً يدوياً منك خارج التطبيق.
- **وضع توافق المفاتيح**: على أجهزة شاومي قد يفقد التطبيق مفتاح Keystore بعد إعادة التشغيل، فيمكن تفعيل **وضع توافق اختياري** يشتق المفتاح محلياً من داخل مساحة التطبيق، مع **تحذير صريح**: يحمي من ضياع المفتاح لا من جهاز مخترق أو صورة جنائية.
- عند تعذّر التشفير يمتنع التطبيق عن الكتابة (Fail-Closed) — لا بديل نصّي صريح.
- الصلاحيات الحساسة (الكاميرا، الميكروفون، التخزين، النافذة العائمة) محجوبة وقت البناء، ونسخ أندرويد السحابية معطّلة.
- **للإبلاغ عن ثغرة:** راسل `qusay.khadoor@gmail.com` بعنوان يبدأ بـ `[SECURITY]`، دون فتح قضية عامة. الرد خلال ٧٢ ساعة، ونافذة إفصاح منسّق ٩٠ يوماً.
- لا يوجد برنامج مكافآت مالية؛ التقدير يكون بذكر اسمك في ملاحظات الإصدار.

---

## 10. Security standard 3.4.0 · معيار الأمان في الإصدار 3.4.0

Everything below is what `3.4.0` (`versionCode` 7) actually does. The figures are asserted by `npm run check:docs` (`scripts/verify-docs-sync.cjs`), so the code and these documents cannot drift apart silently.

### 10.1 Key derivation · اشتقاق المفتاح

| Record | 3.4.0 standard | Legacy path still supported |
|---|---|---|
| `.mfz` backup (new files) | PBKDF2-HMAC-SHA256, **150,000** iterations, written as `kdfIterations` with `formatVersion: 2` | 12,000-iteration files written by 3.2.x / 3.3.0 restore unchanged |
| App PIN record | PBKDF2-HMAC-SHA256, **100,000** rounds | a 4,000-round record is accepted, then transparently rewritten at 100,000 |
| Local store and recovery card | AES-256-CTR + HMAC-SHA256, encrypt-then-MAC, constant-time compare | unchanged since 3.2.0 |

- The iteration count is **read from each file's own header** (`kdfIterations`), never assumed, and capped at 1,000,000 so a crafted header cannot hang the app.
- A file is authenticated **before** any decryption is returned; a wrong passphrase and a tampered file still produce the same error.

### 10.2 Backup passphrase policy · سياسة عبارة مرور النسخ

- The `.mfz` key derives from a **backup passphrase** separate from the app PIN: **at least 8 characters, letters and digits, symbols recommended**.
- Reusing the app PIN is an **explicit opt-in behind a warning** — a 4–6 digit PIN is offline-guessable by whoever holds the file.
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

- Reads only `https://api.github.com/repos/qusaykhadour/mahfazati/releases` — no account, no token, no identifier, no analytics, no cookies.
- **Can be disabled in Settings**; while disabled, no request is made at all.
- The check **never downloads or installs an APK**: it opens the official release page in the browser and nothing more. Installing an APK stays a manual action by the user outside the app (Play policy: no in-app APK download or install).

---

## 7. Local-only notifications · تنبيهات محلية 100%

| Question | Answer |
|---|---|
| What schedules reminders? | Android's local notification API through `expo-notifications` with an absolute `date` trigger — computed on the device from the debt's due date. |
| Is there any push service? | **No.** No FCM token, no APNs, no cloud scheduler, no background worker: the app posts local notifications itself while the OS holds the schedule. |
| What data is sent? | **None.** The reminder text (person, remaining amount, due date) is assembled on-device and never leaves it. |
| When is permission requested? | Only when the user turns on the **first** reminder (`POST_NOTIFICATIONS`), never at boot and never silently in the background. |
| What cancels a reminder? | Full payment, archiving or deleting the debt — the stored identifier is cancelled; the user can also cancel explicitly from the debt card. |
| Play compliance | Declaring and using only local notifications keeps the app inside Google Play policy; there is no push/FCM declaration to make and no background location. |

**الخلاصة:** التذكيرات محلية بالكامل — تُجدول على الجهاز، ولا تُرسل أي بيانات إلى أي خدمة، والإذن يُطلب عند تفعيل أول تذكير فقط، ويُلغى التذكير فور السداد الكامل أو الأرشفة أو الحذف.
