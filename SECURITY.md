# Security Policy · سياسة الأمان

**Application · التطبيق:** Mahfazati (محفظتي) — `com.mahfazati.app`
**Version · الإصدار:** 3.1.0
**Contact · التواصل:** qusay.khadoor@gmail.com
**Last updated · آخر تحديث:** 2026-12-06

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
| **Least privilege** | Runtime permissions are limited to biometrics and notifications. Camera, microphone, external storage and overlay-window permissions are **removed at build time** via `blockedPermissions` (`tools:node="remove"`). |
| **Zero network dependency** | Offline by design. The only outbound request is a plain read of a public exchange-rate page, triggered by the user. |

### Encryption details

```
Payload format:  mahfazati.enc.v2:<iv-hex>:<mac-hex>:<cipher-hex>
Cipher:          AES-256-CTR (aes-js)
Authentication:  HMAC-SHA256 over iv:ciphertext (encrypt-then-MAC, constant-time compare)
Key derivation:  Android Keystore (primary) · PBKDF2-HMAC-SHA256, 10,000 rounds (fallback seed)
Recovery card:   a second encrypted copy of the database, always sealed with the app-local derived key
Receipts:        image → downscale/compress (JPEG) → same AES/HMAC path → private app directory
```

The fallback path exists because some vendor ROMs (notably MIUI/HyperOS) lose Keystore access after a process restart. It degrades **to a locally-derived key**, never to plaintext. Any future change to the cipher, MAC, KDF or payload format will be documented in [`CHANGELOG.md`](CHANGELOG.md) and shipped with a migration path.

### What this policy does *not* cover

- A **rooted or physically compromised device**: an attacker with root can read process memory and dump the app sandbox. Keystore-backed keys raise the bar but cannot defeat kernel-level access.
- **Malicious OS updates, spyware or a compromised keyboard** running above the app.
- **User-chosen weak secrets** (none exist today — there are no passwords in the app).
- **Exported files** you intentionally share: PDF/CSV/JSON exports are plaintext by design once they leave the app. Treat them as sensitive documents.

---

## 2. Local Recovery Card · بطاقة الاسترجاع المحلية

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

## 3. Supported versions · الإصدارات المدعومة

| Version | Supported |
|---|---|
| 3.1.x | ✅ Active — security fixes land here |
| 3.0.x | ⚠️ Critical fixes only |
| < 3.0 | ❌ Unsupported — please upgrade |

Only builds produced by this repository's CI (or a local `expo prebuild` from a tagged commit) are supported. Sideloaded builds from unknown sources cannot be trusted.

---

## 4. Reporting a vulnerability · الإبلاغ عن ثغرة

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
- The encryption scheme in `src/lib/crypt.ts` and the receipt pipeline in `src/lib/receipts.ts`.
- The Android build configuration in `app.json` (permissions, backup flags, R8 rules).
- The CI workflows in `.github/workflows/`.
- Data leakage through logs, crash reports, backups, exports, screenshots or the recents thumbnail.

### Out of scope

- Denial of service against your own device, or issues requiring root/physical access.
- Findings produced solely by automated scanners without a demonstrated impact.
- The public exchange-rate source's own HTML/API, or its availability.
- Missing hardening that has no security impact (e.g. code-style, non-security lint warnings).

### Our commitments

- We will not take legal action against good-faith research that follows this policy.
- We will never ask you to send real financial data or your `signing/` keystore.
- There is **no paid bug-bounty program**; recognition is by credit in release notes.

---

## 5. Hardening already in place · تقوية مطبّقة

- Encrypt-then-MAC on every payload; MAC verified before any decryption is returned, with a **constant-time** comparison so a wrong MAC cannot be probed byte by byte.
- Fail-closed writes: no plaintext fallback path exists in the codebase.
- Deep validation on load/import: every entity, amount cap (`10^15`), string bounds, and receipt filenames are sanitized (path traversal rejected).
- `purgeAll()` removes every `mahfazati.*` key (all profiles), the Android Keystore key, the **whole** `document/receipts` tree for every profile, cached temp files, and all in-memory key material — best-effort, never throwing.
- Temporary cache and picker/image-manipulator leftovers are cleaned once at boot.
- 257 unit tests, including tamper-detection, constant-time MAC comparison and frozen-FX-rate regression tests, run on every push.
- Release builds are minified and shrunk with R8; `mapping.txt` is archived per release for crash analysis.
- `npm audit` is reviewed before releases; only build-time tooling advisories are accepted.

---

## 6. Arabic summary · ملخّص عربي

- التطبيق محلي بالكامل: لا خادم، لا حساب، لا تتبّع، ولا جمع بيانات.
- كل ما يُكتب على القرص مشفّر AES-256 مع مصادقة HMAC-SHA256، والمفتاح داخل Android Keystore ولا يغادر الجهاز.
- **بطاقة الاسترجاع**: نسخة ثانية مشفّرة من قاعدة البيانات، مفتاحها مشتق داخل التطبيق من بذرة محلية (لا من الـ Keystore) لإنقاذ البيانات إذا ضاع مفتاح الـ Keystore على أجهزة شاومي. تفاصيلها وحدود حمايتها في القسم ٢ — هي تحمي من ضياع المفتاح لا من اختراق الجهاز.
- عند تعذّر التشفير يمتنع التطبيق عن الكتابة (Fail-Closed) — لا بديل نصّي صريح.
- الصلاحيات الحساسة (الكاميرا، الميكروفون، التخزين، النافذة العائمة) محجوبة وقت البناء، ونسخ أندرويد السحابية معطّلة.
- **للإبلاغ عن ثغرة:** راسل `qusay.khadoor@gmail.com` بعنوان يبدأ بـ `[SECURITY]`، دون فتح قضية عامة. الرد خلال ٧٢ ساعة، ونافذة إفصاح منسّق ٩٠ يوماً.
- لا يوجد برنامج مكافآت مالية؛ التقدير يكون بذكر اسمك في ملاحظات الإصدار.
