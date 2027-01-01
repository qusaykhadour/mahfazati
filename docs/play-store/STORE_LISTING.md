<!--
================================================================================
مصدر هذا الملف · PROVENANCE OF docs/play-store/data-safety-mahfazati.csv
================================================================================

What this folder is
  The Play Console–ready text package for the first store release of «محفظتي — Mahfazati»
  (package com.mahfazati.app, version 3.8.0, versionCode 13).
  Files here: STORE_LISTING.md (this file), data-safety-mahfazati.csv, REVIEWER_APPEAL_TEMPLATE.md.
  Nothing in this folder is bundled into the APK/AAB.

The CSV — where it comes from
  Canonical 782-row Google Play "Data safety" export template, fetched 2026-12-09:
    https://raw.githubusercontent.com/guyluz11/privacy_policy/refs/heads/main/simpe_hub/data_safety_export.csv
  Verified before use: 783 lines (1 header + 782 data rows), 5 columns, header byte-identical to
  Play's own header, UTF-8 without BOM, LF line endings, no trailing newline.
  (The M66B/FairEmail copy was rejected: it carries 764 data rows, not 782.)
  A second real Play export (M66B/FairEmail, 764 rows) was used only as evidence for the value
  dialect: Play itself writes lowercase `true`/`false`, so this file uses lowercase too.

  Transform: byte-preserving. Only column 3 ("Response value") was rewritten, in place, per line.
  Columns 1, 2, 4, 5 and the header keep their original bytes; question ids and row order are
  untouched; no id was invented, added, removed or reordered. No quoting was touched.

How to import (do not edit the CSV first)
  Play Console → App content → Data safety → "Import from CSV" → choose the file → review the
  summary Play renders → Save. Play validates the file and reports any mismatch; treat that report
  as authoritative. The CSV must stay pristine — no comment lines, no BOM, no CRLF — which is why
  this provenance note lives here and NOT at the top of the CSV.

Answers encoded in the CSV (summary; details in §7 below)
  collects/shares any required user data type .... false   (PSL_DATA_COLLECTION_COLLECTS_PERSONAL_DATA)
  account creation ............................... PSL_ACM_NONE = true, every other option false
  all 38 data-type rows .......................... false
  all usage / purpose / ephemeral / user-control .. false or blank (inactive branches)
  free-text and conditional rows ................. blank (URLs, "specify", encrypted-in-transit)
  Result: exactly ONE true in the whole file.
================================================================================
-->

# محفظتي — Mahfazati · Google Play listing package v4.6.9

**App:** محفظتي (Mahfazati) · `com.mahfazati.app` · version `4.6.9` · `versionCode` 42
**Locales:** `ar` (default) + `en-US`
**Prepared:** 2027-01-01 · **Scope:** Draft Play Console metadata, not a store submission. See §1.7 and §2.7 for this release.

Every field below is written into a fenced block so it can be copied verbatim, and each one prints
its measured length against Google Play's hard limit. The lengths were measured with a script that
counts Unicode code points (not UTF-16 units), which is how Play counts them.

| Field | Play limit | Arabic | English |
|---|---|---|---|
| App name · اسم التطبيق | 30 | 18 | 18 |
| Short description · وصف قصير | 80 | 75 | 77 |
| Full description · وصف كامل | 4 000 | 3 667 | 3 824 |
| "What's new" · الجديد | 500 | 432 | 496 |
| Keyword line (internal, not a Play field) | — | 109 | 128 |

All five fields are **inside** their limits. The two full descriptions are kept well under 4 000 so
that later "what's new" edits cannot push a locale over the ceiling.

---

## 1 · الجزء العربي — Arabic listing (locale `ar`)

### 1.1 اسم التطبيق — App name

<!-- field: title.ar -->
```
محفظتي — Mahfazati
```

**Measured: 18 / 30 characters.** Same string in both locales: it keeps the Arabic brand (which is
what `app.json` declares) and adds the Latin transliteration that Arabic-speaking users type into
search. No emoji, no "app", no "free", no repeated keywords.

### 1.2 الوصف القصير — Short description

<!-- field: short.ar -->
```
دفتر مصاريفك المشفّر على هاتفك — بلا إنترنت ولا حساب. عملات، ديون، ميزانية.
```

**Measured: 75 / 80 characters.** Carries the four terms people actually search for (مصاريف،
تشفير، بلا إنترنت، عملات) without a single claim that is not in `PRIVACY_POLICY.md`.

### 1.3 الوصف الكامل — Full description

<!-- field: full.ar -->
```
محفظتي دفتر حسابات شخصي، مشفّر، ويعمل بلا إنترنت.

كل ما تكتبه يبقى في ذاكرة هاتفك، داخل قاعدة بيانات مشفّرة، بلا حساب ولا تسجيل دخول ولا خادم. لا يوجد في التطبيق إعلان، ولا تتبّع، ولا أداة تحليلات، ولا أداة إبلاغ عن الأعطال.

■ الواجهة
• وضعان كاملان: الوضع الداكن الملكي (Royal Emerald) والوضع الفاتح الملكي (Royal Ivory) — لوحتان كاملتان لا فلتر ألوان، والتبديل فوري من الإعدادات.
• الواجهة العربية أصلية: التخطيط مبني من اليمين بلا انعكاس ولا forceRTL، والاتجاه من لغة التطبيق وحدها لا من لغة الجهاز، فلا تنقلب الصفوف مرتين.
• مستخدم واحد يدخل فوراً: لا شاشة عدّاد دخول، ونافذة اللغة تظهر مرة واحدة في عمر التثبيت.

■ لمن هذا التطبيق؟
• لك إن كنت تسجّل مصاريفك ودخلك على هاتفك وتريد أرقامك بعيدة عن أي خادم.
• لك إن كنت تتعامل بأكثر من عملة في الوقت نفسه.
• لك إن أردت سجلاً واضحاً للديون والميزانية والمدخرات.

■ ما الذي يفعله؟
• الحركات: مصروف، دخل، وتحويل بين الحسابات مع تحويل عملة تلقائي.
• خمس عملات جاهزة: الليرة السورية، الليرة التركية، الدولار الأمريكي، اليورو، اليوان الصيني.
• تجميد سعر الصرف: كل حركة بعملة أجنبية تحتفظ بسعر الصرف لحظة تسجيلها، فلا تتغيّر كشوفك القديمة بأثر رجعي.
• بطاقة أسعار وحاسبة تحويل فورية، مع شارة «حديث/قديم» ووقت آخر تحديث.
• الحسابات: نقداً أو مصرف أو محفظة إلكترونية، بأي عملة، مع أرشفة بدل الحذف.
• الميزانيات: سقف شهري لكل تصنيف مع تتبّع التجاوز.
• أهداف الادخار بشريط تقدّم.
• الديون: «لي عند الناس» و«عليّ للناس»، وتتبّع المسدَّد، ومقاصة صافية لكل شخص.
• المعاملات المتكررة والتنبيهات المحلية (تعمل بلا إنترنت).
• الإيصالات: صورة فاتورة تُضغط وتُشفّر محلياً وتُحذف مع الحركة.
• التقارير: توزيع بالتصنيفات، ومقارنة الشهر الحالي بالسابق لكل تصنيف.
• التصدير: كشوف PDF (سند قبض/دفع/تحويل، كشف شهري، كشف ديون لشخص)، وتصدير CSV.
• الاستيراد من CSV مع ربط الأعمدة ومعاينة لكل سطر ورفض المكرّر.
• بحث عربي يتجاوز الهمزات والتشكيل، وفلاتر بالحساب والتصنيف والعملة والنوع والتاريخ.
• مساعد إحصائي محلي 100% بلا إنترنت يحلّل إنفاقك (فئات، حرق يومي، مسار كفاية، شذوذات) — لا تغادر بياناتك جهازك.
• واجهة عربية وإنجليزية كاملة، وتخطيط لوحي بشريط تنقّل جانبي وقائمة وتفاصيل جنباً إلى جنب.

■ كيف يحمي بياناتك؟
• تشفير AES-256 لحمولة الدفتر الحي المحفوظة محلياً في AsyncStorage؛ بنية SQLite مستقلة وليست دفتر الواجهة.
• قفل مستقل تماماً عن البصمة: رمز PIN من ٤–٦ أرقام تُخزَّن تجزئته فقط (PBKDF2-HMAC-SHA256)، يُضبط ويعمل على كل جهاز بلا شرط مستشعر — بما فيه الأجهزة اللوحية بلا مستشعر بصمة (Redmi Pad 2 مثال توافق، لا إعلان). البصمة أو الوجه خيار ثانوي إضافي يظهر فقط إن توفّر وسُجّل، وغيابه لا يمنع الحماية.
• قفل تصاعدي بعد خمس محاولات خاطئة: ٣٠ ثانية، ثم دقيقتان، ثم ١٠ دقائق.
• منع لقطات الشاشة، ووضع إخفاء المبالغ، وحارس لا يسمح بتصدير أرقام حقيقية بلا تأكيد صريح.
• نسخ احتياطية مشفّرة بملف واحد بامتداد mfz، بعبارة مرور منفصلة عن الرمز.
• مجلد «محفظتي» يُمنح عبر منتقي النظام (SAF) ولا يحتاج أي صلاحية وصول واسع، والتطبيق لا يطلب MANAGE_EXTERNAL_STORAGE إطلاقاً.
• نسخ أندرويد السحابية معطّلة، فلا تُرفع بياناتك إلى أي خادم.

■ ما الذي لا يفعله؟
• ليس مصرفاً، ولا مقرضاً، ولا محفظة دفع، ولا يرسل أو يستلم أموالاً.
• لا يربط حساباً مصرفياً، ولا يقدّم توصيات مالية أو استثمارية.
• لا يجمع بيانات ولا يرسلها، ولا يوجد فيه حساب مستخدم.

■ الشبكة (اختيارية)
• قراءة صفحة أسعار سوق عامة عند طلبك فقط، بطلب HTTPS عادي بلا حساب ولا معرّف.
• فحص تحديث اختياري عبر واجهة GitHub العامة، يمكن تعطيله من الإعدادات، ولا ينزّل ولا يثبّت أي ملف APK.
• يمكنك إدخال الأسعار يدوياً والاستغناء عن الشبكة كلياً.

■ الوصول إلى العتاد
• الإنترنت، والتنبيهات المحلية، والاهتزاز، والبصمة — فقط. الكاميرا والميكروفون والموقع وجهات الاتصال والسجلّات والتخزين الخارجي: غير مطلوبة، ومحجوبة وقت البناء.

سياسة الخصوصية: https://qusaykhadour.github.io/mahfazati/
الشيفرة المصدرية: https://github.com/qusaykhadour/mahfazati
للتواصل: qusay.khadoor@gmail.com
```

**Measured: 3667 / 4 000 characters** (re-measured from the fenced block by Unicode code point on 2026-12-19; the earlier 2 937 figure was stale). Arabic first because the app's default locale is `ar`.
Kept factual line by line: every sentence is backed by `README.md`, `PRIVACY_POLICY.md` or
`SECURITY.md`. The "ما الذي لا يفعله" block is deliberate — it is what a reviewer looks for when an
app is filed under Finance, and it is the same sentence we repeat in the appeal template.

### 1.4 سطر الكلمات المفتاحية — Keyword line (internal only)

<!-- field: keywords.ar -->
```
محفظة، دفتر حسابات، مصاريف، ميزانية، ديون، ادخار، الليرة السورية، سعر الصرف، بدون إنترنت، تشفير، عملات متعددة
```

**Measured: 109 characters.** Google Play has **no keyword field**: this line exists only for the
owner's own ASO planning (which words go into the short description, which into the first 80
characters of the full description, which into the release notes). Do not paste it into any Play
field — keyword stuffing is a metadata-policy violation.

### 1.5 الجديد في 3.7.2 (أرشيف) — What's new (history)

<!-- archive: whatsnew.ar.3.8.0 -->
```
ما الجديد في 3.7.2
• قفل برمز PIN مستقل تماماً عن البصمة: يُضبط ويعمل على أي جهاز، بما فيه الأجهزة اللوحية بلا مستشعر (Redmi Pad 2).
• إلغاء شاشة عدّاد الدخول: مستخدم واحد يدخل فوراً.
• نافذة اللغة مرة واحدة في عمر التثبيت.
• إصلاح الانعكاس المزدوج: الاتجاه يُفرض من لغة التطبيق وحدها، والترتيب من flexDirection.
• الأسماء الافتراضية تُترجم وقت العرض، وأسماؤك كما كتبتها لا تُلمس.
• versionCode 12، بلا صلاحيات جديدة ولا جمع بيانات.
```

**Measured: → / 500 characters.** Mirrors `docs/03-decisions.md` → «قرارات إصدار `v3.7.2` — الإصلاح
الجذري» clause by clause: §(أ) PIN independent of biometrics, §(ب) `dir: 'ltr'` and ordering from
`flexDirection` alone, §(ج) the entry counter is cancelled, §(د) the language sheet appears once per
install, §(هـ) default names translated at render time, §(و) `versionCode 12`. The v3.7.0 note («a
store release with no code change») is history and stays only in `docs/03-decisions.md`.

### 1.6 الجديد في 3.8.0 — What's new (أرشيف)

<!-- field: whatsnew.ar -->
```
ما الجديد في 3.8.0
• مساعد إحصائي محلي 100% بلا إنترنت: تدفق الفئات، الحرق اليومي، مسار الكفاية، وكشف الشذوذات.
• نسخ احتياطي ذرّي عبر منتقي النظام مع تذكير ذكي محلي لا يُظهر إلا مجلداً قابلاً للكتابة.
• منع النقل بالكابل والنسخ السحابي على أندرويد 12 فأحدث (قواعد استخراج بيانات).
• مغلّف مفاتيح اختياري صريح لقاعدة البيانات (رمز الدخول + مفتاح جهاز).
• كاش جلسة ذاكري وبحث عربي مُطبَّع، ومنسّق أسعار متعدد المصادر لا يطبق إعادة التقييم تلقائياً.
• versionCode 13، بلا صلاحيات جديدة ولا جمع بيانات.
```

**Measured: 432 / 500 characters.** Every line is backed by shipped code (`src/insights/`,
`src/backup/`, `plugins/withDataExtractionRules.js`, `src/security/envelope/keyEnvelope.ts`,
`src/cache/` + `src/search/`, `src/fx/`) and by `docs/03-decisions.md` → «قرارات إصدار `v3.8.0`».
**Data safety is unchanged:** all six capabilities are local-only — nothing is collected, shared or
transmitted — so the CSV answers in §4/§7 stay exactly as they are.

### 1.7 الجديد في 4.6.9

<!-- field: whatsnew.ar -->
```
تعتمد التقارير والمتكرّرات توقيت جهازك. إذا غاب سعر صرف، نوضّح أن الإجمالي جزئي أو غير متاح بدلاً من احتساب المبلغ صفراً. يحجب إخفاء المبالغ الأسماء في التذكيرات المعلّقة، ولا تعيد المزامنة جدولة تنبيه دين فات موعده. حسّنّا توزيع النسب وقراءة المخططات.
```

**Measured: 252 / 500 characters.**

---

## 2 · English listing (locale `en-US`)

### 2.1 App name

<!-- field: title.en -->
```
محفظتي — Mahfazati
```

**Measured: 18 / 30 characters.** Kept identical to the Arabic locale so the brand is one string
across the store; English readers get "Mahfazati" first when the Latin part is rendered LTR.

### 2.2 Short description

<!-- field: short.en -->
```
Encrypted offline expense ledger: budgets, debts, 5 currencies, PDF receipts.
```

**Measured: 77 / 80 characters.** Opens with the two facts that differentiate the app (encrypted,
offline) and ends with the five concrete nouns a searcher uses.

### 2.3 Full description

<!-- field: full.en -->
```
Mahfazati is a personal, encrypted ledger that works fully offline.

Everything you enter stays inside an encrypted database on your own phone — no account, no sign-in, no server. The app contains no ads, no tracking, no analytics SDK and no crash-reporting SDK.

■ Who is it for?
• Anyone who records expenses and income on a phone and wants the numbers to stay away from any server.
• Anyone who deals in more than one currency at the same time.
• Anyone who wants a clear record of debts, budgets and savings.

■ What it does
• Transactions: expense, income and transfers between accounts, with automatic currency conversion.
• Five built-in currencies: Syrian pound, Turkish lira, US dollar, euro, Chinese yuan.
• Frozen exchange rate: every foreign-currency transaction keeps the rate that applied when it was recorded, so old statements never drift.
• Rate card and instant converter, with a fresh/stale badge and last-update time.
• Accounts: cash, bank or e-wallet, in any currency, with archiving instead of deleting.
• Budgets: a monthly cap per category with overspend tracking.
• Savings goals with progress bars.
• Debts: "owed to me" and "I owe", paid tracking, and a net position per person.
• Recurring rules and local notifications that work offline.
• Receipts: a photo is compressed and encrypted locally, and deleted together with the transaction.
• Reports: category breakdown and a per-category comparison of this month against the previous one.
• Export: PDF documents (receipt, payment and transfer notes, a monthly statement, a per-person debt statement) and CSV.
• CSV import with column mapping, a per-row preview and duplicate detection.
• Arabic-aware search (hamza and diacritics normalised) plus filters by account, category, currency, kind and date.
• A 100% offline local statistical assistant that analyses your spending (categories, daily burn, runway, anomalies) — your data never leaves your device.
• Full Arabic and English UI, each with the correct text direction, and a tablet layout.

■ How your data is protected
• AES-256 protects the live ledger payload stored locally in AsyncStorage; SQLite infrastructure is separate from the UI ledger.
• Dual lock: a 4–6 digit PIN stored only as a hash (PBKDF2-HMAC-SHA256), plus optional fingerprint or face unlock.
• An escalating lockout after five wrong attempts: 30 seconds, then 2 minutes, then 10 minutes.
• Screenshot blocking, a hidden-amounts mode, and a guard that refuses to export real figures without explicit confirmation.
• Encrypted backups in a single .mfz file, protected by a passphrase that is separate from the app PIN.
• The "Mahfazati" folder is granted through the system folder picker (SAF) and needs no broad storage permission; the app never requests MANAGE_EXTERNAL_STORAGE.
• Android cloud backup is disabled, so your data is not uploaded to any server.

■ What it does not do
• It is not a bank, a lender, a payment wallet or a money-transfer service.
• It does not connect to a bank account and gives no financial or investment advice.
• It collects nothing, transmits nothing, and has no user account.

■ Network (optional)
• It reads a public market rate page only when you ask, with a plain HTTPS request carrying no account and no identifier.
• An optional update check reads the public GitHub API; it can be disabled in Settings and never downloads or installs an APK.
• You can enter rates manually and never use the network at all.

■ Permissions
• Internet, local notifications, vibration and biometric unlock — that is the whole list. Camera, microphone, location, contacts, call log and external storage are not requested and are removed at build time.

Privacy policy: https://qusaykhadour.github.io/mahfazati/
Source code: https://github.com/qusaykhadour/mahfazati
Contact: qusay.khadoor@gmail.com
```

**Measured: 3824 / 4 000 characters** (re-measured from the fenced block by Unicode code point on 2026-12-19; the earlier 3 684 figure was stale). Same facts as the Arabic text; no sentence was added for
the English version that the Arabic version does not carry.

### 2.4 Keyword line (internal only)

<!-- field: keywords.en -->
```
expense tracker, ledger, personal finance, offline, multi-currency, SYP, budgets, debts, savings, encrypted, receipt PDF, no ads
```

**Measured: 128 characters.** For planning only — Play has no keyword field.

### 2.5 What's new in 3.7.0 (history) — الأرشيف

<!-- field: whatsnew.en (superseded by §2.6) -->
```
First release on Google Play.
• No new features compared with 3.6.0: Royal Emerald identity, tablet layout, four launcher shortcuts, encrypted SQLite store.
• No new permissions, no new network scope, no data collection.
• Store preparation: matching Data safety answers, a published privacy policy, store icon and feature graphic.
```

**Measured: 331 / 500 characters.**

### 2.6 What's new in 3.8.0 — archive

<!-- archive: whatsnew.en.3.8.0 -->
```
What's new in 3.8.0
• A 100% offline statistical assistant: category flow, daily burn, runway, anomalies.
• Atomic backups via the system folder picker, with a smart local nudge.
• Cable transfer and cloud backup blocked on Android 12+ (extraction rules).
• Optional key envelope for the database (PIN + a device key).
• Memory-only session cache, normalised Arabic search, and multi-source rates that never auto-apply a currency change.
• versionCode 13 — no new permissions, no data collection.
```

**Measured: 496 / 500 characters.** Same facts as the Arabic §1.6, line by line; **Data safety is
unchanged** — every capability is local-only, so the CSV answers stay exactly as they are.

### 2.7 What's new in 4.6.9

<!-- field: whatsnew.en -->
```
Reports and recurring entries use your local calendar. Missing exchange rates now produce a partial or unavailable total instead of counting an amount as zero. Hiding amounts masks names in pending reminders. Automatic sync no longer reschedules expired debt reminders. We also improved percentage rounding and chart labels.
```

**Measured: 324 / 500 characters.**

---

## 3 · Declarations — exact wordings

These are the strings Play Console's declarations expect. Paste them **verbatim**; do not
capitalise, reword or translate them inside the Play form (the form itself is translated).

**App content → Financial features** (financial-features declaration):

```
Financial Features: My app doesn't provide any financial features
```

**Ads declaration:**

```
Ads: No
```

**Target audience declaration:**

```
Target audience: 18+
```

Why each is true, in one line each:

| Declaration | Justification from the code and the policies |
|---|---|
| `My app doesn't provide any financial features` | Play's financial-features list means banking, lending, payments, money transmission, wallets, insurance, crypto trading, investment or credit scoring. The app records entries the user types, on the device. There is no backend, no transfer, no payment API, no account with a financial institution, no credit decision and no stored card/bank credential. It prints and shares files the user asks for. |
| `Ads: No` | No ads SDK is bundled; `PRIVACY_POLICY.md` §2 and §10 state there are no ads, no tracking and no analytics, and the app declares no advertising-ID permission. Nothing in the dependency set is an ad network. |
| `Target audience: 18+` | The app handles real personal financial records, opens with a lock, and is not designed, marketed or rated for children. `PRIVACY_POLICY.md` §11/§12 states it collects no data from anyone, children included, and contains no ads or in-app purchases. Declaring 18+ keeps it out of the Designed for Families programme, which it does not belong to. |

---

## 4 · Data safety summary (what the CSV encodes)

| Console question | Our answer |
|---|---|
| Does your app collect or share any of the required user data types? | **No** |
| Data collected | **No data collected** |
| Data shared with third parties | **No data shared** |
| Account creation | **No account creation** — there is no sign-in, no credential that leaves the device and no server-side identity. The on-device "spaces" are local profiles, opened by an optional local PIN/biometric lock; uninstalling the app or the in-app full wipe removes them |
| Is all collected user data encrypted in transit? | Not applicable — nothing is transmitted off the device |
| Data deletion request route | Not applicable — there is no server-side data; the user deletes everything in-app ("مسح شامل") or by uninstalling |

The form's narrative version of the same answers is already published in `PRIVACY_POLICY.md`
("Data safety — quick answers for the Play Console form"). **The CSV and the policy must never
disagree**; if the owner changes one, the other changes in the same commit.

---

## 5 · Content rating notes (IARC questionnaire)

Answer honestly, all "No" except where noted:

| IARC topic | Answer |
|---|---|
| Violence, blood, sexual content, nudity, language, drugs, alcohol, tobacco, gambling | **No** to all |
| Horror/fear elements | **No** |
| User-generated content shared with other users | **No** — there is no in-app user-to-user interaction; PDF/CSV export goes through the OS share sheet to a destination the user picks |
| Users can interact / share location / share personal info with other users | **No** |
| Digital purchases / in-app purchases | **No** — there is no billing code and no paid content |
| Ads | **No** |
| Miscellaneous: does the app share the user's current location? | **No** |
| Miscellaneous: does the app allow users to communicate? | **No** |

Expected outcome: the lowest band (Everyone / 3+ on content grounds). The age declaration in §3 is
**18+ for target audience**, which is a distribution decision (financial records), not a content
rating. Keep the two separate in the console: content rating = lowest band, target audience = 18+.

---

## 6 · Do not claim — phrases that must never appear in a Play field

Nothing in this list is an opinion about the app; each line is either a Play metadata-policy
violation or a statement that `PRIVACY_POLICY.md` / `SECURITY.md` would contradict.

**Security over-claims**

- ❌ "bank-level", "bank-grade", "banking-grade", "military-grade", "NSA-grade".
  `README.md` line 214 still says *"Bank-grade security"* — that is a repo marketing phrase; do not
  carry it into the store. Say **"AES-256 encryption with an Android Keystore key"** instead.
- ❌ "unhackable", "100% secure", "unbreakable", "impossible to decrypt", "zero risk".
- ❌ "military-grade encryption", "enterprise-grade".
- ❌ "GDPR compliant", "GDPR certified", "PCI DSS", "HIPAA", "ISO 27001" — none has been audited.
- ❌ "your PIN protects the database" — the PIN guards the app door; the database key is separate
  (`PRIVACY_POLICY.md` §4, "حدود هذا القفل").
- ❌ "encrypted PDF" — exported PDFs are plaintext by design and the policy says so (§8/§9).
- ❌ "we cannot see your data" *if it implies a server we own*. The true sentence is **"we never
  receive your data — the project has no server"**.
- ❌ "no permissions" — four are declared (internet, notifications, vibration, biometric). The true
  sentence is **"no broad storage access"**.

**Ranking and endorsement claims (metadata policy: no misleading claims)**

- ❌ "best", "#1", "the most secure", "top-rated", "the only app that…", "world's first".
- ❌ Any invented award, badge, score, "Editor's Choice", "featured by Google", "Google-approved",
  "Play Store verified".
- ❌ Invented testimonials, star counts, user numbers ("millions of users").
- ❌ Fake scarcity or urgency ("download now before…", "limited time").
- ❌ Competitor or third-party brand names as keywords (other finance apps, bank names, "Excel",
  "WhatsApp") — trademark abuse and keyword stuffing.
- ❌ Prices, discounts or "free forever" promises (the app is free today; a promise is a liability).

**Financial-claim over-reach (would turn a ledger into a financial service)**

- ❌ "manage your bank account", "connect your bank", "sync with your bank", "works with banks".
- ❌ "send money", "receive money", "pay bills", "transfer funds", "wallet", "card", "IBAN", "SWIFT".
- ❌ "investment advice", "portfolio", "trading", "credit score", "loan", "interest rate calculator
  that earns".
- ❌ "guarantees your savings", "protects your money from theft", "recovers lost money".

**Functional falsehoods**

- ❌ "cloud backup", "cloud sync", "multi-device sync", "account recovery" — there is no server and
  no key escrow (`PRIVACY_POLICY.md` §5: "لا يوجد خادم، ولا استعادة مفاتيح").
- ❌ "available on iOS" — Android only (`README.md` badge: Android 7+).
- ❌ "zero crashes", "bug-free", "ANR-free".
- ❌ "supports all currencies" — five are built in; others are entered manually.

**Ratings manipulation**

- ❌ "rate 5 stars to unlock…", "leave a review and get…", any in-app prompt that gates a feature on
  a rating, or any request that asks only happy users. Play forbids incentivised or selective
  ratings. (The app currently ships no rating prompt at all — keep it that way, or use Play's
  in-app review API without any reward.)

**Screenshots**

- ❌ Edited UI, invented balances presented as real data, fake bank logos or partner marks,
  device frames that show a different app, "coming soon" screens, before/after claims, or text
  overlaid in a way that describes a feature the build does not have. Screenshots must be the real
  UI — which is why §8 below pins them to real captures.

---

## 7 · The Data safety CSV — what was done, and what Play may still flag

**File:** `docs/play-store/data-safety-mahfazati.csv` — 178 636 bytes, 783 lines (header + 782 data
rows), 5 columns, UTF-8 **without BOM**, **LF** only, no trailing newline, no comment lines.

### 7.1 Template provenance

| Check | Result |
|---|---|
| Source | `https://raw.githubusercontent.com/guyluz11/privacy_policy/refs/heads/main/simpe_hub/data_safety_export.csv` |
| Size / lines | 174 967 bytes · 783 lines (`split('\n')`) · 782 data rows |
| Header | byte-identical to `Question ID (machine readable),Response ID (machine readable),Response value,Answer requirement,Human-friendly question label` |
| Columns | 5 on every row |
| Encoding | UTF-8, no BOM · LF only · no trailing newline |
| Rejected candidate | `https://raw.githubusercontent.com/M66B/FairEmail/master/data_safety_export.csv` — 765 lines / 764 data rows, not 782 (kept only as dialect evidence) |
| Distinct question ids | 217 |

### 7.2 Answer policy actually applied

| Row kind | Rule | Result |
|---|---|---|
| `PSL_DATA_COLLECTION_COLLECTS_PERSONAL_DATA` (the only `REQUIRED` row) | No data collected or shared | `false` |
| `PSL_SUPPORTED_ACCOUNT_CREATION_METHODS` (6 options) | "My app does not allow users to create an account" | `PSL_ACM_NONE = true`, other 5 `false` |
| 38 option rows under `PSL_DATA_TYPES_*` | Not collected, not shared | all `false` |
| 76 "Collected"/"Shared" option rows (`…:PSL_DATA_USAGE_COLLECTION_AND_SHARING`) | Neither | all `false` |
| Purpose, ephemeral and user-control option rows | Inactive branch | all `false` |
| Free-text rows (URLs, "specify…") and `PSL_DATA_COLLECTION_ENCRYPTED_IN_TRANSIT` | Not applicable | blank (as in the template) |

Totals: **1 `true`**, 734 `false`, 47 blank = 782 rows.

### 7.3 Validation output (all assertions passed)

```
PASS  no UTF-8 BOM                                [178636 bytes]
PASS  no CR bytes (LF only)
PASS  no trailing newline (matches template)
PASS  line count = 783                            [783]
PASS  parsed rows = 783 = 1 header + 782 data
PASS  every row has exactly 5 columns
PASS  header byte-identical to template
PASS  row count identical to template
PASS  every question id+response id comes from the template, same order
PASS  columns 4 and 5 (requirement, label) untouched
PASS  no invented ids (set of question ids identical)
PASS  all values are true/false/blank
PASS  no value carries a comma/quote (no quoting hazard)
PASS  collect/share answer = false
PASS  all 38 data-type rows are false
PASS  account creation: only PSL_ACM_NONE = true
PASS  exactly one TRUE data row in the file
PASS  no "Collected"/"Shared" branch TRUE
```

The CSV was parsed twice by two independently written CSV parsers (one quote-aware scanner, one
strict RFC-4180 state machine) and once by line/field-span arithmetic — no quoting error, no field
count drift.

### 7.4 Ambiguities Play may flag on import — re-check every one in the console

1. **Value dialect is lowercase `true`/`false`.** Play's own exports write lowercase (verified on
   two real Play Console exports, including this 782-row sample and FairEmail's 764-row export),
   so this file matches Play's dialect rather than the uppercase used in some documentation. If the
   importer ever rejects it, the fix is a whole-word case swap of the third column only —
   `false`→`FALSE`, `true`→`TRUE` — with no other change.
2. **The 39 `SINGLE_CHOICE` questions carry zero `true`, not exactly one.** 38 of them are the
   per-data-type "can users choose whether this is collected" radios, and the 39th is
   "do you provide a way for users to request deletion?". Every one of them lives *inside* a branch
   that only opens when a data type is selected, and no data type is selected. Marking either radio
   `true` would assert a collection fact we do not have. Play's own 782-row sample leaves all of
   them blank. **If Play renders the deletion question as required after import** (possible, it is
   the only one that could appear without a selected data type), set `PSL_SUPPORT_DATA_DELETION_BY_USER`
   → `DATA_DELETION_YES = true` and fill `PSL_DATA_DELETION_URL` with
   `https://qusaykhadour.github.io/mahfazati/` (the Pages site documents the in-app full wipe and
   the uninstall path). Both rows are already identified — it is a two-cell edit, nothing else.
3. **"Account creation = none" while the app has local user profiles.** The app can hold several
   on-device "spaces" and an optional PIN, but there is no sign-in, no credential, no server and no
   identifier that leaves the device. Play's account-creation question is about accounts that give
   access to data across devices/sessions; a local profile is not one. If a reviewer disagrees, the
   answer becomes "no account creation, no data collected" in the appeal text (§ review template),
   not a different CSV.
4. **`PSL_DATA_COLLECTION_ENCRYPTED_IN_TRANSIT` left blank.** Nothing is transmitted, so "yes" and
   "no" would both be wrong. Blank is the only honest answer; Play normally hides the question once
   collection is answered "No".
5. **Explicit `false` versus blank on option rows.** Play accepts either for an unselected option.
   `false` was chosen so the file states the negative explicitly instead of leaving 734 rows silent.
6. **The file is an import, not a substitute for the form.** Play validates and then re-renders the
   form; the rendered summary — not this CSV — is what the reviewer reads. After import, compare
   the rendered summary against §4 of this document. If they differ, the form wins and this CSV
   must be corrected in the same commit.

**Honest limit of this exercise:** this file mirrors Google's own 782-row sample structure and
applies declared answers to it. It cannot prove that Play's current importer still expects exactly
those 782 rows — Google changes the form without notice. If the console rejects the file, the
correct move is to fill the form by hand from §4 and then **export** it again and diff against this
file; do not hand-edit ids.

---

## 8 · Store assets — measured and normalized

Measured from the bytes of each file (PNG IHDR / JPEG SOF), not from the filename. The three blocking defects found on 2026-12-09 were fixed in the same release (originals remain in git history):

| Asset | Path | Measured | Play requirement | Status |
|---|---|---|---|---|
| Store icon | `docs/store-assets/play-store-icon-512.png` | **512 × 512**, 32-bit RGBA, 90 KB | exactly 512 × 512 PNG with alpha, ≤ 1 MB | ✅ re-sized and given an alpha channel |
| App icon (source) | `docs/store-assets/app-icon-1024.png` | 1024 × 1024 | not uploaded to Play as-is | ✅ source art only |
| Feature graphic | `docs/store-assets/feature-graphic-1024x500.png` | **1024 × 500**, 24-bit, 263 KB | exactly 1024 × 500 PNG/JPEG, no alpha | ✅ centre-cropped from 1536 × 1024 |
| Phone screenshot | `docs/screenshots-v3/home.jpg` | **1356 × 2712** (ratio 1 : 2.000) | 320–3840 px per side, ratio no taller than 2:1 | ✅ padded on the sides with `#0B1914`, no UI cropped |
| Phone screenshot | `docs/screenshots-v3/welcome.jpg` | 1356 × 2712 (ratio 1 : 2.000) | as above | ✅ same |
| Phone screenshot | `docs/screenshots-v3/reports.jpg` | 1356 × 2712 (ratio 1 : 2.000) | as above | ✅ same |

What Play asks for, and what is still missing:

- **Icon:** 512 × 512, 32-bit PNG with alpha, ≤ 1 MB — satisfied; no rounded corners baked in.
- **Feature graphic:** 1024 × 500, PNG or JPEG, no alpha — satisfied. The artwork is 3:2 in the repo, so it is centre-cropped to the required 2.048:1; if the owner prefers, re-export the original composition at 1024 × 500 instead of cropping.
- **Phone screenshots:** 2–8 images, 16:9 or 9:16, 320–3840 px per side. The captures are 1220 × 2712 (≈1:2.22) natively, so they are centred on a 1356 × 2712 canvas whose side bars use the app background `#0B1914` — exact 1:2 ratio without cutting the tab bar. Re-shooting at 1080 × 1920 from the device remains the cleaner long-term option.
- **Tablet screenshots:** recommended, not required — two 7"/10" frames at 16:9 or 9:16 would show the `Navigation Rail` and Master-Detail layouts that 3.6.0 added.
- Screenshots must show the real UI (see §6: no mock-ups). The app blocks screenshots with
  `FLAG_SECURE` at runtime, so captures come from the debug-signed CI APK, where screenshots are
  allowed.

---

## 9 · Pre-upload checklist for the owner

1. **Version gate — already satisfied, do not edit from here:** `app.json` / `package.json` are
   `4.6.9` with `versionCode 42`, and `scripts/verify-docs-sync.cjs` pins the current `versionCode` and
   reports this folder when it is present. Run `npm run check:docs` and keep it green.
2. Upload the AAB to **internal testing** first, then a production release on the same versionCode.
3. Data safety → **Import from CSV** → `data-safety-mahfazati.csv` → read Play's report → compare the
   rendered summary with §4 → save.
4. App content: `Financial Features: My app doesn't provide any financial features` · `Ads: No` ·
   `Target audience: 18+` · content rating per §5.
5. App access: **all functionality available without special access** — a fresh install has no PIN;
   the lock is optional and set by the user, so no test credentials are needed.
6. Privacy policy URL: `https://qusaykhadour.github.io/mahfazati/` (live, 200, contains the policy).
7. Store listing: paste §1 (ar) and §2 (en-US); default language **ar**.
8. Fix the icon, feature graphic and screenshot dimensions in §8 **before** the first upload attempt.
9. Keep the reviewer reply from `REVIEWER_APPEAL_TEMPLATE.md` ready — it is the answer to a
   financial-features rejection, which is the most likely rejection for this app category.
