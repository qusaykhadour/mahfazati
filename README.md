# محفظتي · Mahfazati

<div align="center">

![Version](https://img.shields.io/badge/الإصدار-v3.1.0-0B6B63?style=for-the-badge&logo=shield-check&logoColor=white)
![Platform](https://img.shields.io/badge/Android-7%2B·APK-3DDC84?style=for-the-badge&logo=android&logoColor=white)
![React Native](https://img.shields.io/badge/React_Native-0.88-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![Expo](https://img.shields.io/badge/Expo_SDK-58-000020?style=for-the-badge&logo=expo&logoColor=white)
![License](https://img.shields.io/badge/الترخيص-MIT-green?style=for-the-badge)
[![CI](https://github.com/qusaykhadour/mahfazati/actions/workflows/ci.yml/badge.svg)](https://github.com/qusaykhadour/mahfazati/actions/workflows/ci.yml)
[![Download](https://img.shields.io/badge/⬇️_تحميل_مباشر-Releases-0B6B63?style=for-the-badge&logo=github)](https://github.com/qusaykhadour/mahfazati/releases/latest)

</div>

<div dir="rtl">

## 💰 محفظتي — دفتر حساباتك الشخصي على هاتفك، بلا إنترنت وبلا خوادم

تطبيق أندرويد مفتوح المصدر لإدارة المال الشخصي مصمم للسياق السوري: يعمل **بشكل كامل دون إنترنت**، يحفظ كل بياناتك **مشفّرة محلياً على جهازك فقط**، ويفهم واقع التعامل بعملات متعددة مع أسعار صرف متغيرة.

### لماذا محفظتي؟
- **بلا إنترنت أولاً**: كل شيء يعمل أوفلاين — لا حسابات، لا تسجيل دخول، لا خوادم. بياناتك لا تغادر جهازك أبداً.
- **مستخدمون متعددون**: شخصيات مستقلة على نفس الهاتف — لكل مستخدم بياناته وقفله بالبصمة الخاص به، مع انتقال آمن بين الشخصيات.
- **عملات متعددة بأسعار واقعية**: ليرة سورية (سوق سودا ورسمي)، دولار، يورو، ليرة تركية، يوان — مع أسعار شراء/بيع منفصلة كما في السوق الفعلية.
- **عربية وإنجليزية بالكامل**: واجهة كاملة باللغتين مع اتجاه صحيح RTL/LTR، وتسميات عملات وأسماء أشهر تتبع لغتك.
- **أسعار تلقائية أو يدوية**: حدّث أسعار السوق السودا (دمشق) بضغطة زر من مصدر sp-today، أو أدخلها يدوياً.
- **حماية بالبصمة/الوجه**: قفل التطبيق مع قفل تلقائي بعد ربع ساعة غياب، ووضع إخفاء الأرقام، ومنع لقطات الشاشة.
- **تشفير كامل**: البيانات المالية والنسخ الاحتياطية الداخلية محفوظة مشفّرة AES-256 ومفتاحها داخل Android Keystore.
- **نسخ احتياطي ذكي**: نسخة تلقائية يومية (آخر ٧ أيام) + تصدير/استيراد كامل بصيغة JSON + نسخة أمان قبل أي استرجاع.
- **هوية مصرفية داكنة فخمة**: ثيم داكن افتراضي بلمسات ذهبية عبر كل الشاشات.
- **إيصالات وفواتير محفوظة مع الحركة**: صورة الإيصال تُضغط وتُشفّر محلياً وتُربط بالحركة وتُحذف معها.
- **جاهز للنشر على Google Play**: حزمة .aab موقّعة تُبنى تلقائياً في CI، مع R8 وتقليص الموارد وملف تعيين mapping.txt لتتبّع الأعطال.

### المميزات
| الميزة | الوصف |
|---|---|
| 👥 المستخدمون | شخصيات مستقلة على نفس الهاتف، لكل واحدة قفلها وبياناتها |
| 🏠 الرئيسية | إجمالي الثروة بجميع العملات، موازنات شهرية، ومؤشر التعرض للعملة |
| 💳 الحسابات | نقداً، مصرف، محافظ إلكترونية — بعملات مختلفة، مع أرشفة |
| ➖➕ المعاملات | مصروف/دخل/تحويل بين حسابات مع تحويل عملات تلقائي |
| 🔁 المعاملات المتكررة | قوالب دخل/مصروف دورية مع تتبع الاستحقاق |
| 🎯 الموازنات | ميزانية شهرية لكل تصنيف مع تتبع التجاوز |
| 🤝 الديون | «لي عند الناس» و«عليّ للناس» مع تتبع المسدَّد ومقاصة الديون |
| 🎯 المدخرات | أهداف ادخار مع شريط تقدم، مع أرشفة |
| 📊 التقارير | توزيع المصاريف بالتصنيفات ورسوم بيانية، وتصدير PDF/CSV |
| 📈 سجل أسعار الصرف | رسم خطي تفاعلي لتطور السعر خلال ٧/٣٠ يوماً، يُحفظ محلياً مع كل تحديث |
| 🔒 تجميد السعر | كل حركة بعملة أجنبية تحمل لقطة سعر الصرف لحظة تسجيلها — التقارير القديمة لا تتغيّر رجعياً |
| 🧾 إيصالات مشفّرة | إرفاق صورة فاتورة/إيصال مع الحركة، مضغوطة ومشفّرة محلياً، وتُحذف مع الحركة |
| 🔍 بحث وفلترة | بحث عربي ذكي في الملاحظات والتصنيفات والحسابات + فلترة بالحساب/التصنيف/العملة/النوع/التاريخ |
| 📅 مقارنة شهرية | تحليل التدفق النقدي: الشهر الحالي مقابل السابق مع نسبة التغيّر لكل تصنيف |
| 📥 استيراد من CSV | استيراد حركات من ملف CSV مع ربط الأعمدة ومعاينة ورفض المكرّر |
| 🔔 تنبيهات محلية | تنبيهات مجدولة للديون قريبة الاستحقاق والمعاملات المتكررة — بلا إنترنت ولا خوادم |
| ⚙️ الإعدادات | ثيم داكن/فاتح، عربية/إنجليزية، تصنيفات مخصصة، أسعار صرف، أمان، استيراد وتنبيهات |

### التقنيات
React Native 0.88 · Expo SDK 58 · expo-router · TypeScript · Hermes · AES-256 (aes-js) + Android Keystore

---

## 📱 لقطات من التطبيق · Screenshots

<div align="center">

<table>
  <tr>
    <td align="center"><img src="docs/screenshots-v3/splash.png" width="220"/><br/><b>👋 الترحيب</b><br/><sub>الثيم المصرفي الداكن الذهبي</sub></td>
    <td align="center"><img src="docs/screenshots-v3/home.png" width="220"/><br/><b>🏠 الرئيسية</b><br/><sub>الرصيد، الإجراءات السريعة، مؤشر التعرض</sub></td>
  </tr>
</table>

<div dir="rtl">

بقية الشاشات (الحسابات، الديون، المدخرات، التقارير، الإعدادات) بنفس الهوية الداكنة الذهبية — جرّبها مباشرة من ملف APK في قسم [Releases](../../releases).

</div>

</div>

---

</div>

## 💰 Mahfazati — Your Personal Wallet, Fully Offline, Fully Yours

An open-source Android personal finance app built for the Syrian context: works **completely offline**, stores all your data **encrypted locally on your device only**, and understands the reality of multi-currency money with shifting exchange rates.

### Why Mahfazati?
- **Offline-first**: Everything works without internet — no accounts, no sign-in, no servers. Your data never leaves your device.
- **Multiple profiles**: Independent profiles on one phone — each with its own data and its own biometric lock, with safe profile switching.
- **Multi-currency with realistic rates**: Syrian Pound (parallel "souq" & official market), USD, EUR, TRY, CNY — with separate buy/sell rates, just like the real market.
- **Full Arabic & English**: A fully localized interface in both languages with correct RTL/LTR direction — currency labels, default names and month/day names all follow your language.
- **Auto or manual rates**: Refresh Damascus parallel-market rates with one tap (source: sp-today), or enter them manually.
- **Biometric lock**: Fingerprint/face lock with auto-lock after 15 minutes away, hidden-amounts mode, and screenshot blocking.
- **Full encryption**: Financial data and internal backups are stored AES-256-encrypted with the key protected by Android Keystore.
- **Smart backups**: Automatic daily backups (last 7 days) + full JSON export/import + a safety snapshot before any restore.
- **Premium dark banking identity**: dark theme by default with gold accents across every screen.
- **Receipts stored with the transaction**: receipt photos are compressed, encrypted locally, attached to their transaction, and deleted with it.
- **Google Play ready**: a signed .aab is built automatically in CI with R8 + resource shrinking, and an R8 mapping.txt deobfuscation file is uploaded as an artifact.

### Features
| Feature | Description |
|---|---|
| 👥 Profiles | Independent profiles on one phone, each with its own lock and data |
| 🏠 Home | Total wealth across all currencies, monthly budgets, currency-exposure indicator |
| 💳 Accounts | Cash, bank, e-wallets — in different currencies, with archiving |
| ➖➕ Transactions | Expense / income / transfers with automatic currency conversion |
| 🔁 Recurring | Repeating income/expense templates with due tracking |
| 🎯 Budgets | Monthly per-category budgets with overspend tracking |
| 🤝 Debts | "owed to me" & "I owe" with paid tracking and debt netting |
| 🎯 Savings | Savings goals with progress bars, with archiving |
| 📊 Reports | Expense breakdown by category with charts, plus PDF/CSV export |
| 📈 Rate history | Interactive 7/30-day exchange-rate chart, saved locally on every rate update |
| 🔒 Frozen rate | Every foreign-currency transaction keeps the rate snapshot from when it was recorded — old reports never change retroactively |
| 🧾 Encrypted receipts | Attach an invoice/receipt photo to a transaction: compressed, encrypted locally, deleted with the transaction |
| 🔍 Search & filters | Smart Arabic-aware search across notes/categories/accounts + filters by account, category, currency, kind and date range |
| 📅 Monthly comparison | Cash-flow analysis: current month vs. previous, with a percentage change per category |
| 📥 CSV import | Import transactions from a CSV file with column mapping, preview and duplicate rejection |
| 🔔 Local notifications | Scheduled reminders for due debts and recurring transactions — no internet, no servers |
| ⚙️ Settings | Dark/light theme, Arabic/English, custom categories, exchange rates, security, import & notifications |

### Tech Stack
React Native 0.88 · Expo SDK 58 · expo-router · TypeScript · Hermes · AES-256 (aes-js) + Android Keystore

---

## 📥 Installation · التحميل

<div dir="rtl">

حمّل `Mahfazati-3.1.0.apk` من قسم [Releases](../../releases)، فعّل «التثبيت من مصادر غير معروفة»، ثم ثبّت الملف. التطبيق مجاني وبلا إعلانات وبلا أي صلاحيات إلا اللازم.

</div>

Download `Mahfazati-3.1.0.apk` from the [Releases](../../releases) section, allow "Install from unknown sources", and install. Free, no ads, and requests only the permissions it truly needs.

## 🔨 Building from source · البناء من المصدر

<div dir="rtl">

المشروع يعتمد **الجيل المستمر الأصلي (CNG)**: مجلد `android/` غير مرفوع ويُولَّد عبر `npx expo prebuild`. لذلك الطريقة الصحيحة للبناء محلياً:

```bash
git clone <repo-url> && cd <repo>
npm install
npx expo prebuild -p android --no-install
cd android && ./gradlew assembleRelease bundleRelease --no-daemon
# APK: android/app/build/outputs/apk/release/app-release.apk
# AAB (Play): android/app/build/outputs/bundle/release/app-release.aab
# R8 mapping: android/app/build/outputs/mapping/release/mapping.txt
```

أو ببساطة: CI يبني تلقائياً — كل دفعة إلى main أو وسم إصدار تُنتج APK و AAB في تبويب Actions (workflow: ci.yml). عند توفّر أسرار التوقيع الأربعة (ANDROID_KEYSTORE_BASE64, ANDROID_STORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD) تكون الحزمة موقّعة بمفتاح الإصدار الرسمي ومعها mapping.txt؛ وبدونها يبقى البناء بمفتاح debug للتجربة فقط.

</div>

The project uses **Continuous Native Generation (CNG)**: the `android/` folder is not committed and is generated by `npx expo prebuild`. To build locally:

```bash
git clone <repo-url> && cd <repo>
npm install
npx expo prebuild -p android --no-install
cd android && ./gradlew assembleRelease bundleRelease --no-daemon
# APK: android/app/build/outputs/apk/release/app-release.apk
# AAB (Play): android/app/build/outputs/bundle/release/app-release.aab
# R8 mapping: android/app/build/outputs/mapping/release/mapping.txt
```

Or simply let CI do it — every push to main (or a version tag) produces an APK **and** a store .aab in the Actions tab (workflow ci.yml). With the four signing secrets set (ANDROID_KEYSTORE_BASE64, ANDROID_STORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD) the bundle is signed with the real release key and ships with mapping.txt; without them the build stays on the debug key (testing only).

## 🔒 Privacy & Security · الخصوصية والأمان

<div dir="rtl">

**لا يجمع التطبيق ولا يرسل أي بيانات** — الشبكة تُستخدم فقط لجلب أسعار الصرف عند طلبك. البيانات محفوظة مشفّرة على جهازك، ولا يمكن استخراجها إلا من داخل التطبيق. لا تُنسخ البيانات مع نسخ أندرويد السحابية (allowBackup=false). إن مسحت التطبيق تُمسح البيانات معه — صدّر نسخة احتياطية أولاً.

</div>

The app **collects and sends nothing** — the network is used only to fetch exchange rates when you ask. Data is stored encrypted on your device and cannot be read outside the app. Android cloud backup is disabled (`allowBackup=false`). Uninstalling the app deletes its data — export a backup first.

## 📄 Privacy Policy · سياسة الخصوصية

النص الكامل الرسمي المعتمد للمتجر: **[PRIVACY_POLICY.md](PRIVACY_POLICY.md)** — بالعربية والإنجليزية.

The full, store-ready privacy policy (Arabic & English): **[PRIVACY_POLICY.md](PRIVACY_POLICY.md)**.

## 📄 License

MIT — see [LICENSE](LICENSE).
