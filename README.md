<div align="center">

<img src="docs/assets/hero-banner.svg" alt="Mahfazati · محفظتي — Offline-first encrypted multi-currency personal finance for Android" width="900" />

<br/>

![Version](https://img.shields.io/badge/version-3.2.1-D4AF37?style=flat-square&labelColor=0B0F17)
![Platform](https://img.shields.io/badge/Android-7%2B-3DDC84?style=flat-square&labelColor=0B0F17)
![React Native](https://img.shields.io/badge/React_Native-0.88-61DAFB?style=flat-square&labelColor=0B0F17)
![Expo](https://img.shields.io/badge/Expo_SDK-58-000020?style=flat-square&labelColor=0B0F17)
![Encryption](https://img.shields.io/badge/AES--256-Keystore-D4AF37?style=flat-square&labelColor=0B0F17)
![Tests](https://img.shields.io/badge/tests-369%2B_passing-3FCE7E?style=flat-square&labelColor=0B0F17)
![Privacy](https://img.shields.io/badge/data_collected-none-3FCE7E?style=flat-square&labelColor=0B0F17)
![License](https://img.shields.io/badge/license-MIT-D4AF37?style=flat-square&labelColor=0B0F17)

[![CI](https://img.shields.io/github/actions/workflow/status/qusaykhadour/mahfazati/ci.yml?branch=main&style=flat-square&labelColor=0B0F17&label=CI)](https://github.com/qusaykhadour/mahfazati/actions/workflows/ci.yml)
[![Release](https://img.shields.io/badge/release-v3.2.1-D4AF37?style=flat-square&labelColor=0B0F17)](https://github.com/qusaykhadour/mahfazati/releases/latest)
[![Stars](https://img.shields.io/github/stars/qusaykhadour/mahfazati?style=flat-square&labelColor=0B0F17&color=D4AF37)](https://github.com/qusaykhadour/mahfazati/stargazers)

<br/>

**🌐 [العربية](#ar)** &nbsp;·&nbsp; **🌐 [English](#en)** &nbsp;·&nbsp; **[✨ Features](#ar-features)** &nbsp;·&nbsp; **[📸 Screenshots](#shots)** &nbsp;·&nbsp; **[🔒 Privacy Policy](PRIVACY_POLICY.md)** &nbsp;·&nbsp; **[📥 Download](https://github.com/qusaykhadour/mahfazati/releases/latest)** &nbsp;·&nbsp; **[📄 Changelog](CHANGELOG.md)**

</div>

<br/>

<img src="docs/assets/highlights-cards.svg" alt="Highlights: AES-256 encryption, 100% offline, 221 passing tests, multi-currency" width="900" />

<br/>

<img src="docs/assets/architecture-flow.svg" alt="Encrypted data flow: transaction with frozen FX rate, receipt compression and AES-256, Android Keystore vault, offline PDF and CSV reports" width="900" />
<br/>

<div align="center">

<a id="shots"></a>

### 📸 Screenshots · لقطات من التطبيق

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots-v3/welcome.jpg" width="240" alt="Welcome screen · شاشة الترحيب"/>
      <br/><b>👋 Welcome · الترحيب</b>
      <br/>The dark-gold banking identity · الهوية المصرفية الداكنة الذهبية
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots-v3/home.jpg" width="240" alt="Home screen · الشاشة الرئيسية"/>
      <br/><b>🏠 Home · الرئيسية</b>
      <br/>Balance, quick actions, currency exposure · الرصيد ومؤشر التعرض
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots-v3/reports.jpg" width="240" alt="Reports screen · شاشة التقارير والمقارنة"/>
      <br/><b>📊 Reports · التقارير والمقارنة</b>
      <br/>Monthly comparison and exposure per currency · المقارنة الشهرية والتعرض لكل عملة
    </td>
  </tr>
</table>

</div>

---

<div dir="rtl">

<a id="ar"></a>

## 💰 محفظتي — دفتر حساباتك المشفّر على هاتفك، بلا إنترنت وبلا خوادم

تطبيق أندرويد مفتوح المصدر لإدارة المال الشخصي، مصمّم لواقع السوق السوري: يعمل **بالكامل دون إنترنت**، ويحفظ كل بياناتك **مشفّرة على جهازك وحده**، ويفهم التعامل بعملات متعددة مع أسعار صرف متغيّرة.

> **المبدأ المقدّس:** بياناتك لا تغادر جهازك أبداً. لا حساب، لا تسجيل دخول، لا خادم، لا تتبّع.

<a id="ar-features"></a>

### ✨ المزايا

| | الميزة | الوصف |
|:--:|---|---|
| 🎨 | **أيقونة وهوية** | أيقونة درع ومحفظة ذهبية على خلفية زمردية `#0B1914`، والشعار داخل الواجهة وملفات PDF مرسوم من الأصل البصري نفسه |
| 🏠 | **الرئيسية** | إجمالي الثروة بكل العملات، موازنات الشهر، مؤشر التعرض للعملة، وآخر الحركات |
| 💳 | **الحسابات** | نقداً · مصرف · محافظ إلكترونية، بعملات مختلفة، مع أرشفة بدل الحذف |
| ➖➕ | **الحركات** | مصروف / دخل / تحويل بين الحسابات مع تحويل عملات تلقائي |
| 🔒 | **تجميد سعر الصرف** | كل حركة بعملة أجنبية تحمل لقطة السعر لحظة تسجيلها، فلا تتغيّر التقارير القديمة بأثر رجعي |
| 📈 | **سجل أسعار الصرف** | رسم خطي تفاعلي لتطور السعر خلال ٧ و٣٠ يوماً، يُحفظ محلياً مع كل تحديث |
| 🧾 | **إيصالات مشفّرة** | إرفاق صورة فاتورة أو إيصال مع الحركة: تُضغط وتُشفّر محلياً وتُحذف مع الحركة |
| 🔍 | **بحث وفلترة متقدمة** | بحث عربي ذكي (يتجاوز الهمزات والتشكيل) + فلترة بالحساب والتصنيف والعملة والنوع والتاريخ |
| 📅 | **مقارنة شهرية** | تحليل التدفق النقدي: الشهر الحالي مقابل السابق مع نسبة التغيّر لكل تصنيف |
| 📥 | **استيراد من CSV** | استيراد حركات من ملف خارجي مع ربط الأعمدة ومعاينة لكل سطر ورفض المكرّر تلقائياً |
| 🔔 | **تنبيهات محلية** | تذكير بالديون قريبة الاستحقاق والمعاملات المتكررة — يعمل بلا إنترنت |
| 🔁 | **معاملات متكررة** | قوالب دخل ومصروف دورية مع تتبّع الاستحقاق |
| 🎯 | **ميزانيات ومدخرات** | سقف شهري لكل تصنيف مع تتبّع التجاوز، وأهداف ادخار بشريط تقدّم |
| 🤝 | **الديون والمقاصة** | «لي عند الناس» و«عليّ للناس» مع تتبّع المسدَّد ومقاصة صافية لكل شخص |
| 📊 | **تقارير وتصدير** | توزيع بالتصنيفات ورسوم بيانية، وتصدير PDF/CSV للمشاركة |
| 📄 | **سندات وكشوفات PDF** | سند قبض/دفع/تحويل لكل حركة، كشف شهري، وكشف ديون لكل شخص — بتصميم مصرفي داكن ذهبي يتبع لغة الواجهة |
| ☑️ | **تحديد متعدد وتصدير مجمّع** | ضغط مطوّل لاختيار مجموعة حركات (حتى ٣٠٠) ثم تصديرها في ملف واحد |
| 💱 | **بطاقة الأسعار والحاسبة** | كل عملة مقابل الليرة مع شارة «حديث/قديم» ووقت آخر تحديث وتحديث يومي صامت، وحاسبة تحويل فورية تُسجّل النتيجة كحركة |
| 👤 | **مستخدم ← مساحات** | المستخدم يملك عدة مساحات مستقلة تماماً (بيانات ومفاتيح منفصلة)؛ أول مستخدم هو المدير، وعند تعدد المستخدمين تظهر شاشة اختيار المستخدم قبل الدخول |
| 🔐 | **قفل مزدوج: رمز + بصمة** | رمز ٤–٦ أرقام تُخزَّن تجزئته فقط (PBKDF2-HMAC-SHA256 داخل SecureStore) مع بصمة/وجه اختيارية، وقفل ٣٠ ثانية بعد ٥ محاولات خاطئة |
| 💾 | **نسخ `.mfz` شاملة للمستخدم** | ملف واحد مشفّر بمفتاح رمزك (AES-256-CTR + HMAC-SHA256) يحتوي كل مساحاتك، ويُفكّ على هاتف آخر أو بعد تغيير الرمز — وحدّه الصادق: رمز قصير يُخمَّن بلا إنترنت |
| 📁 | **مجلد «محفظتي»** | مجلد تختاره مرة عبر SAF، تُحفظ فيه النسخ المشفّرة وملفات PDF — بلا `MANAGE_EXTERNAL_STORAGE` وبلا أي صلاحية تخزين |
| 🛡️ | **أمان مصرفي** | تشفير AES-256 بمفتاح داخل Android Keystore، منع لقطات الشاشة، إخفاء المبالغ، وحارس يمنع إخراج أرقام حقيقية في PDF بلا تأكيد صريح |
| 📱 | **لوحي وشاشات كبيرة** | اتجاه الشاشة `default` يدعم اللوحي والوضع الأفقي، والعتاد (بصمة/كاميرا/هاتف) مُعلَن اختيارياً `required="false"` فلا يُستبعد جهاز من Google Play |
| ⌨️ | **لوحة المفاتيح** | `softwareKeyboardLayoutMode: resize` مع نوافذ تراعي لوحة المفاتيح فلا تحجب الحقول |
| 🌍 | **عربية وإنجليزية** | واجهة كاملة باللغتين باتجاه صحيح RTL/LTR، وتسميات عملات وأشهر تتبع لغتك |


### 🔨 البناء من المصدر

المشروع يعتمد **الجيل المستمر الأصلي (CNG)**: مجلد `android/` غير مرفوع ويُولَّد عبر `expo prebuild`.

```bash
git clone https://github.com/qusaykhadour/mahfazati.git
cd mahfazati
npm install
npx expo prebuild -p android --no-install
cd android && ./gradlew assembleRelease bundleRelease --no-daemon
# APK للتجربة:  android/app/build/outputs/apk/release/app-release.apk
# حزمة المتجر:   android/app/build/outputs/bundle/release/app-release.aab
# خريطة R8:      android/app/build/outputs/mapping/release/mapping.txt
```

أسهل طريقة: **CI يبني تلقائياً** — كل دفعة إلى `main` تُنتج APK وAAB في تبويب Actions. وعند توفّر أسرار التوقيع الأربعة تكون الحزمة موقّعة بمفتاح الإصدار الرسمي ومعها ملف `mapping.txt` لفك رموز الأعطال. وقبل أي بناء تتحقق خطوة `Verify generated Android config` من ثلاثة شروط وتُفشل التشغيل عند فقدانها: وجود `arm64-v8a` ضمن المعماريات، وغياب `MANAGE_EXTERNAL_STORAGE` من المانيفست المولّد، وأن تكون البصمة مُعلنة `android:required="false"` إن وُجدت.

### 🔒 الخصوصية والأمان

- **لا تجميع ولا مشاركة ولا تتبّع** — لا يوجد خادم أصلاً، ولا حزم تحليلات.
- **تشفير كامل قبل الكتابة** بمعيار AES-256 (وضع CTR مع مصادقة HMAC-SHA256)، والمفتاح داخل Android Keystore.
- **قفل مزدوج**: رمز ٤–٦ أرقام (تجزئته فقط في SecureStore) وبصمة/وجه اختيارية — وبلا رمز يبقى القفل البصري كما كان.
- **نسخ `.mfz` مشفّرة بمفتاح رمزك** — ملف واحد لكل مستخدم، ترويسته مقروءة وحمولته مشفّرة، ولا خادم ولا استعادة مفاتيح.
- **لا وصول شامل للملفات**: `MANAGE_EXTERNAL_STORAGE` غير موجود إطلاقاً، ومجلد «محفظتي» يعمل عبر SAF وحده (لا صلاحية في المانيفست)، وصلاحيتا التخزين القديمتان محجوبتان وقت البناء.
- **الشبكة اختيارية**: تُستخدم فقط لقراءة أسعار السوق عند طلبك، ويمكنك إدخالها يدوياً.
- **الصلاحيات محجوبة**: الكاميرا · الميكروفون · التخزين الخارجي · النافذة العائمة — غير موجودة في التطبيق، والعتاد يُعلَن `required="false"` فلا يُقصى جهاز لوحي.
- **نسخ أندرويد السحابية معطّلة** (`allowBackup=false`).
- التفاصيل الكاملة: **[سياسة الخصوصية](PRIVACY_POLICY.md)** · **[سياسة الأمان](SECURITY.md)**

</div>

---

<div dir="ltr">

<a id="en"></a>

## 💰 Mahfazati — Your encrypted ledger, on your phone, fully offline

An open-source Android personal-finance app built for the Syrian context: it works **completely offline**, keeps every bit of your data **encrypted on your own device**, and understands multi-currency money with shifting exchange rates.

> **Non-negotiable:** your data never leaves your phone. No account, no sign-in, no server, no tracking.

### ✨ Features

| | Feature | Description |
|:--:|---|---|
| 🎨 | **Icon & identity** | A gold shield-and-wallet icon on the `#0B1914` emerald background, with the in-app and PDF logo drawn from the same artwork |
| 🏠 | **Home** | Total wealth across currencies, monthly budgets, currency-exposure indicator, recent activity |
| 💳 | **Accounts** | Cash · bank · e-wallets in different currencies, with archiving instead of deleting |
| ➖➕ | **Transactions** | Expense / income / transfers with automatic currency conversion |
| 🔒 | **Frozen FX rate** | Every foreign-currency transaction stores the rate that applied when it was recorded, so old reports never drift |
| 📈 | **Rate history** | Interactive 7/30-day line chart of the exchange rate, saved locally on every update |
| 🧾 | **Encrypted receipts** | Attach an invoice or receipt photo: compressed, encrypted locally, deleted together with the transaction |
| 🔍 | **Advanced search** | Arabic-aware search (diacritics, hamza and Arabic-Indic digits normalized) plus filters by account, category, currency, kind and date range |
| 📅 | **Monthly comparison** | Cash-flow analysis of the current month versus the previous one, with a percentage change per category |
| 📥 | **CSV import** | Import external transactions with column mapping, per-row preview, explicit rejection reasons and duplicate detection |
| 🔔 | **Local notifications** | Reminders for debts due soon and recurring transactions — no internet, no servers |
| 🔁 | **Recurring rules** | Repeating income/expense templates with due tracking |
| 🎯 | **Budgets & savings** | Monthly per-category caps with overspend tracking, and savings goals with progress bars |
| 🤝 | **Debts & netting** | "Owed to me" and "I owe", paid tracking, and a net position per person |
| 📊 | **Reports & export** | Category breakdown with charts, plus shareable PDF/CSV exports |
| 📄 | **PDF receipts & statements** | Per-transaction receipt/payment/transfer note, monthly statement, and a per-person debt statement — in the dark-gold banking design, following the UI language |
| ☑️ | **Multi-select export** | Long-press to pick a set of transactions (up to 300) and export them into one document |
| 💱 | **Rate card & converter** | Every currency against the SYP with a fresh/stale badge, last-update time and a silent once-a-day refresh; the instant converter can record its result as a transaction |
| 👤 | **User → spaces** | A user owns several fully isolated spaces (own data, own keys); the first user is the admin, and with more than one user a start-up picker asks who is entering |
| 🔐 | **Dual lock: PIN + biometric** | 4–6 digit PIN with only its PBKDF2-HMAC-SHA256 hash kept in SecureStore, plus optional fingerprint/face, and a 30-second lockout after 5 wrong attempts |
| 💾 | **`.mfz` user-wide backups** | One file encrypted with your PIN (AES-256-CTR + HMAC-SHA256) covering every space you own; it restores on another phone or after a PIN change — with its honest limit: a short PIN is offline-guessable |
| 📁 | **Mahfazati folder** | A folder you grant once through SAF where encrypted backups and exported PDFs are written — with **no** `MANAGE_EXTERNAL_STORAGE` and no storage permission |
| 🛡️ | **Bank-grade security** | AES-256 with an Android Keystore key, screenshot blocking, hidden amounts, and a guard that refuses to emit real numbers into a PDF without explicit confirmation |
| 📱 | **Tablets & large screens** | Screen orientation is `default`, so tablets and landscape work, and hardware (biometrics/camera/telephony) is declared optional `required="false"` so no device is excluded on Google Play |
| ⌨️ | **Keyboard handling** | `softwareKeyboardLayoutMode: resize` plus keyboard-aware modals, so the keyboard never hides the field you are typing in |
| 🌍 | **Arabic & English** | Fully localized UI with correct RTL/LTR direction, and currency/month names that follow your language |


### 🔨 Building from source

<details>
<summary><b>Local build (CNG · Expo prebuild + Gradle)</b></summary>

<br/>

The project uses **Continuous Native Generation**: the `android/` folder is not committed and is generated by `expo prebuild`.

```bash
git clone https://github.com/qusaykhadour/mahfazati.git
cd mahfazati
npm install
npx expo prebuild -p android --no-install
cd android && ./gradlew assembleRelease bundleRelease --no-daemon

# Test APK:    android/app/build/outputs/apk/release/app-release.apk
# Play bundle: android/app/build/outputs/bundle/release/app-release.aab
# R8 mapping:  android/app/build/outputs/mapping/release/mapping.txt
```

</details>

<details>
<summary><b>CI build &amp; signing secrets</b></summary>

<br/>

Every push to `main` produces an APK **and** a store `.aab` in the Actions tab. Release signing is applied only when these repository secrets exist:

| Secret | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | `base64 -w0 signing/mahfazati.keystore` |
| `ANDROID_STORE_PASSWORD` | keystore password |
| `ANDROID_KEY_ALIAS` | key alias |
| `ANDROID_KEY_PASSWORD` | key password |

Without them the build falls back to the debug key (testing only). R8 minification and resource shrinking are enabled in release, so `mapping.txt` is uploaded as the `mahfazati-r8-mapping` artifact for Play Console deobfuscation.

Before any Gradle work, the `Verify generated Android config` step fails the run if `arm64-v8a` is missing from the configured ABIs, if `MANAGE_EXTERNAL_STORAGE` appears in the generated manifest, or if `android.hardware.fingerprint` is declared without `android:required="false"`.

</details>

<details>
<summary><b>Project documentation</b></summary>

<br/>

| Document | Purpose |
|---|---|
| [`PRIVACY_POLICY.md`](PRIVACY_POLICY.md) | Store-ready privacy policy (Arabic & English) + Data-safety answers |
| [`SECURITY.md`](SECURITY.md) | Encryption architecture and responsible disclosure |
| [`CHANGELOG.md`](CHANGELOG.md) | Version-by-version history |
| [`PROJECT_HANDOVER.md`](PROJECT_HANDOVER.md) | Full engineering handover for any future maintainer |
| [`docs/`](docs/) | Workplan, decisions, progress log, file map, AI-agent system prompts |

</details>

### 🔒 Privacy & Security

- **No collection, no sharing, no tracking** — there is no server and no analytics SDK in the app.
- **Everything is encrypted before it touches disk** with AES-256 (CTR + HMAC-SHA256 authentication), keyed from the Android Keystore.
- **Dual lock**: a 4–6 digit PIN whose hash alone lives in SecureStore, plus optional fingerprint/face — with no PIN set, the biometric lock behaves as before.
- **`.mfz` backups are encrypted with your PIN** — one file per user, readable header, encrypted payload, no server and no key recovery.
- **No broad storage access**: `MANAGE_EXTERNAL_STORAGE` is absent from the app entirely; the Mahfazati folder works through SAF only (no manifest permission), and the legacy storage permissions are removed at build time.
- **Networking is optional**: it only reads a public exchange-rate page when you ask, and you can enter rates manually.
- **Blocked permissions**: camera · microphone · external storage · overlay windows — not present in the app, and optional hardware is declared `required="false"` so tablets are not excluded.
- **Android cloud backup is disabled** (`allowBackup=false`).
- Read the full **[Privacy Policy](PRIVACY_POLICY.md)** and **[Security Policy](SECURITY.md)**.

</div>

---

<div align="center">

<img src="assets/icon.png" alt="Mahfazati" width="64" height="64" />

<br/><b>Mahfazati · محفظتي</b> — Data stays on your device. Always.

<br/>MIT licensed · Built with React Native 0.88 + Expo SDK 58

</div>
