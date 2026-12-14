<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/hero-banner-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/brand/hero-banner-light.svg">
  <img src="assets/brand/hero-banner-dark.svg" alt="Mahfazati · محفظتي — offline-first encrypted personal finance for Android, in Royal Emerald with gold accents" width="900">
</picture>

<br/>

![Version](https://img.shields.io/badge/version-3.9.3-D4AF37?style=flat-square&labelColor=0B0F17)
![Platform](https://img.shields.io/badge/Android-7%2B-3DDC84?style=flat-square&labelColor=0B0F17)
![React Native](https://img.shields.io/badge/React_Native-0.88-61DAFB?style=flat-square&labelColor=0B0F17)
![Expo](https://img.shields.io/badge/Expo_SDK-58-000020?style=flat-square&labelColor=0B0F17)
![Encryption](https://img.shields.io/badge/AES--256-Keystore-D4AF37?style=flat-square&labelColor=0B0F17)
![Storage](https://img.shields.io/badge/storage-encrypted_SQLite-D4AF37?style=flat-square&labelColor=0B0F17)
![Tests](https://img.shields.io/badge/tests-1%2C070%2B_passing-3FCE7E?style=flat-square&labelColor=0B0F17)
![Privacy](https://img.shields.io/badge/data_collected-none-3FCE7E?style=flat-square&labelColor=0B0F17)
![License](https://img.shields.io/badge/license-Proprietary_All_Rights_Reserved-D4AF37?style=flat-square&labelColor=0B0F17)

[![CI](https://img.shields.io/github/actions/workflow/status/qusaykhadour/mahfazati/ci.yml?branch=main&style=flat-square&labelColor=0B0F17&label=CI)](https://github.com/qusaykhadour/mahfazati/actions/workflows/ci.yml)
[![Release](https://img.shields.io/badge/release-v3.9.3-D4AF37?style=flat-square&labelColor=0B0F17)](https://github.com/qusaykhadour/mahfazati/releases/latest)
[![Stars](https://img.shields.io/github/stars/qusaykhadour/mahfazati?style=flat-square&labelColor=0B0F17&color=D4AF37)](https://github.com/qusaykhadour/mahfazati/stargazers)

<br/>

**🌐 [العربية](#ar)** &nbsp;·&nbsp; **🌐 [English](#en)** &nbsp;·&nbsp; **[✨ Features](#ar-features)** &nbsp;·&nbsp; **[📸 Screenshots](#shots)** &nbsp;·&nbsp; **[🔒 Privacy Policy](PRIVACY_POLICY.md)** &nbsp;·&nbsp; **[🌐 Official site](docs/index.html)** &nbsp;·&nbsp; **[📥 Download](https://github.com/qusaykhadour/mahfazati/releases/latest)** &nbsp;·&nbsp; **[📄 Changelog](CHANGELOG.md)**

</div>

<br/>

<img src="docs/assets/highlights-cards.svg" alt="Highlights: AES-256 encryption, 100% offline, 1,070+ passing tests, multi-currency" width="900" />

<br/>

<img src="assets/brand/security-architecture.svg" alt="Security architecture: a 4–6 digit PIN hashed with PBKDF2-HMAC-SHA256 over 100,000 rounds → an Android Keystore key that is never exported → field-level AES-256-CTR + HMAC-SHA256 with a per-row MAC → an encrypted expo-sqlite database in WAL mode inside the app sandbox; LockGate in front of every screen, no cloud backup, no broad storage access" width="900" />
<br/>

<div align="center">

<a id="shots"></a>

### 📸 Screenshots · لقطات التطبيق — `v3.9.3`

<sub>The gallery below is the only screenshot set in this page: the newest real captures (cloud QA run <code>48800091535</code>). The older <code>docs/screenshots-v3/</code> set is no longer shown.</sub>

<br/>

### 🖼️ Device gallery · معرض الأجهزة

<table>
  <tr>
    <td align="center" width="25%">
      <img src="assets/showcase/phone-dark-home.png" width="180" alt="Home screen in the dark Royal Emerald theme on a phone · الرئيسية بالوضع الداكن"/>
      <br/><b>📱 Phone · Royal Emerald</b>
      <br/><sub>Home, Arabic RTL · الرئيسية</sub>
    </td>
    <td align="center" width="25%">
      <img src="assets/showcase/phone-light-home.png" width="180" alt="Home screen in the light Royal Ivory theme with a 475,000 SYP balance on a phone · الرئيسية بالوضع الفاتح"/>
      <br/><b>📱 Phone · Royal Ivory</b>
      <br/><sub>Home, Arabic RTL · الرئيسية</sub>
    </td>
    <td align="center" width="50%" colspan="2">
      <img src="assets/showcase/tablet-dark-accounts.png" width="420" alt="Tablet account list in the dark theme with the master-detail pane · الحسابات على اللوحي"/>
      <br/><b>💻 Tablet · Royal Emerald (landscape)</b>
      <br/><sub>Accounts, master-detail · الحسابات</sub>
    </td>
  </tr>
  <tr>
    <td align="center" colspan="4">
      <img src="assets/showcase/tablet-light-home.png" width="640" alt="Tablet home screen in the light theme with the navigation rail, English LTR · الرئيسية على اللوحي بالوضع الفاتح"/>
      <br/><b>💻 Tablet · Royal Ivory (landscape)</b>
      <br/><sub>Home with navigation rail, English LTR · الرئيسية</sub>
    </td>
  </tr>
</table>

<sub>Real captures from the cloud QA emulators (run <code>48800091535</code>), with dummy test data only — <code>QA User</code> · <code>Test Wallet</code>. The dark phone was a fresh space (0 balance); the light phone carried 475,000 SYP of test movements. No real account, name or amount appears in any image.</sub>

</div>

---

<div dir="rtl">

<a id="ar"></a>

## 💰 محفظتي — دفتر حساباتك المشفّر على هاتفك، بلا إنترنت وبلا خوادم

تطبيق أندرويد **مملوك ملكيةً حصرية** لإدارة المال الشخصي، مصمّم لواقع السوق السوري: يعمل **بالكامل دون إنترنت**، ويحفظ كل بياناتك **مشفّرة على جهازك وحده**، ويفهم التعامل بعملات متعددة مع أسعار صرف متغيّرة.

> **المبدأ المقدّس:** بياناتك لا تغادر جهازك أبداً. لا حساب، لا تسجيل دخول، لا خادم، لا تتبّع.

<a id="ar-features"></a>

### ✨ المزايا

<details>
<summary><b>جدول المزايا الكامل — اضغط للتوسيع</b></summary>

<br/>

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
| 🔐 | **قفل مزدوج: رمز + بصمة** | رمز ٤–٦ أرقام تُخزَّن تجزئته فقط (PBKDF2-HMAC-SHA256 بـ100,000 دورة داخل SecureStore) مع بصمة/وجه اختيارية، وقفل **تصاعدي** ٣٠ ثانية ← دقيقتان ← ١٠ دقائق بعد ٥ محاولات خاطئة |
| 💾 | **نسخ `.mfz` شاملة للمستخدم** | ملف واحد مشفّر بعبارة مرور للنسخ (AES-256-CTR + HMAC-SHA256، PBKDF2 بـ150,000 دورة) يحتوي كل مساحاتك، ويُفكّ على هاتف آخر أو بعد تغيير العبارة — وحدّه الصادق: عبارة مرور قصيرة تُخمَّن بلا إنترنت |
| 📁 | **مجلد «محفظتي»** | مجلد تختاره مرة عبر SAF، تُحفظ فيه النسخ المشفّرة وملفات PDF — بلا `MANAGE_EXTERNAL_STORAGE` وبلا أي صلاحية تخزين |
| 🛡️ | **أمان مصرفي** | تشفير AES-256 بمفتاح داخل Android Keystore، منع لقطات الشاشة، إخفاء المبالغ، وحارس يمنع إخراج أرقام حقيقية في PDF بلا تأكيد صريح |
| 🧬 | **معيار KDF مرفوع (3.4.0)** | نسخ `.mfz` الجديدة تُشتق بـ`PBKDF2-HMAC-SHA256` بـ**150,000 دورة** (`formatVersion: 2`)، ورمز الدخول بـ**100,000 دورة** مع ترقية شفافة للسجلّات القديمة (4000 دورة) — وملفات 3.2.x / 3.3.0 تبقى مقروءة |
| 🔑 | **عبارة مرور للنسخ منفصلة عن الرمز** | ٨ أحرف على الأقل، حروف وأرقام (والرموز مستحسنة)؛ استخدام رمز التطبيق للنسخة **اختياري صراحةً** ومعه تحذير أن رمزاً قصيراً يُخمَّن بلا إنترنت |
| 🚨 | **قفل تصاعدي** | ٥ محاولات خاطئة ← ٣٠ ثانية ← دقيقتان ← ١٠ دقائق، والعدّاد محفوظ في `SecureStore` بلا أي سرّ داخله |
| 🛡️ | **حارس تصدير بإثبات** | أي PDF أو CSV يحمل أرقاماً حقيقية أثناء وضع إخفاء المبالغ يطلب **إثباتاً بالرمز أو البصمة** أولاً، والمبالغ تبقى مخفية في المعاينة — والحارس وطبقة الخصوصية على الجهاز فقط |
| 💱 | **تقوية جلب الأسعار** | سقف ٢ ميغابايت للاستجابة، فحص `Content-Type`، رفض القفزة الشاذة، والرجوع إلى **آخر سعر صحيح** عند أي فشل |
| ⬆️ | **فحص تحديث اختياري** | قراءة HTTPS عامة لـ`api.github.com` قابلة للتعطيل من الإعدادات، ولا ينزّل ولا يثبّت أي `APK` — يفتح صفحة الإصدار في المتصفح فقط |
| 📱 | **لوحي وشاشات كبيرة** | اتجاه الشاشة `default` يدعم اللوحي والوضع الأفقي، والعتاد (بصمة/كاميرا/هاتف) مُعلَن اختيارياً `required="false"` فلا يُستبعد جهاز من Google Play |
| ⌨️ | **لوحة المفاتيح** | `softwareKeyboardLayoutMode: resize` مع نوافذ تراعي لوحة المفاتيح فلا تحجب الحقول |
| 🌍 | **عربية وإنجليزية** | واجهة كاملة باللغتين باتجاه صحيح RTL/LTR، وتسميات عملات وأشهر تتبع لغتك |

</details>

### ✨ جديد 3.6.0 — نظام Royal Emerald واللوحي وأربعة اختصارات

<details>
<summary><b>تفاصيل هجرة الهوية والتخطيط اللوحي والاختصارات</b></summary>

<br/>

| | الجديد | التفصيل |
|:--:|---|---|
| 🟢 | **هوية Royal Emerald** | لوحة زمردية واحدة (`#0B1914`) بذهبي `#F5D061`، ورموز تصميم موحّدة (`src/theme/design-tokens.ts`) تسكن فيها الألوان والمساحات والطباعة والتخطيط — فلا لون خارج نظام |
| 📱 | **تخطيط لوحي حقيقي** | `useResponsiveLayout` يصنّف الشاشة إلى **compact / medium / expanded**: شريط سفلي على الهاتف، و**Navigation Rail** على اللوحي (‏600dp فأكثر)، وتخطيط **Master-Detail** على الشاشات العريضة (‏768dp فأكثر) — مع RTL/LTR صحيحين بلا `forceRTL` |
| ⚡ | **أربعة اختصارات للمشغّل** | ضغط مطوّل على أيقونة «محفظتي»: **مصروف · دخل · تحويل · بحث**. كل اختصار رابط عميق إلى شاشة داخلية فقط (`mahfazati://`)، **بلا مبلغ في الرابط وبلا حفظ تلقائي وبلا أي صلاحية جديدة**، و**LockGate** يبقى بوابة قبل كل شاشة |

</details>

### 📦 الإصدار الحالي — 3.9.3 (`versionCode` 18)

`3.9.3` هو **إصدار إصلاح أعطال الفحص السحابي**: جولة `49306713509` شغّلت خمس شخصيات على محاكيات أجهزة وأصدرت ٢٩ ملاحظة، وهذا الإصدار يعالج كل عطل ثبت سببه في الكود — بلا تغيير في التشفير أو صيغة البيانات أو الصلاحيات، والملفات المجمّدة الثلاثة (`crypt.ts` · `pin-crypto.ts` · `sqlite-crypto.ts`) **لم تُمسّ**، وصفر تبعية جديدة وصفر نطاق شبكة جديد.

- **ثغرة القفل التلقائي (P0):** فترة السماح بعد المصادقة كانت تُهمل حدث الخروج الحقيقي كلياً، فلا يُسجَّل غياب وتعود شاشة المحفظة بلا رمز. القرار `transient` في `lock-guard.ts` يسجّل الخروج داخل الفترة ويقفل عند العودة بعدها — مع إبقاء علاج حلقة البصمة على MIUI.
- **قفل بلا تفعيل (P0):** حفظ رمز `PIN` صار **يُفعّل** قفل التطبيق، وسطر الحالة في الإعدادات يقرأ القيمة الفعلية بدل «معطّل» مع رمز فعّال.
- **مفتاح استرداد الطوارئ (P0):** `ensureSpaceKeyRing` تُهيّئ مفاتيح المساحة إن لم تكن موجودة، فلا يفشل الإنشاء على أي تثبيت جديد قبل بوابة `PIN`.
- **التحويل (P0):** زر «حفظ الحركة» في شريط ثابت خارج التمرير (`Screen.footer`) — قابل للوصول على كل المقاسات.
- **الموازنات (P1):** بطاقة الموازنات ظاهرة دائماً في الرئيسية وتفتح `/budgets` مباشرة؛ لم تعد مخفية حتى توجد موازنة.
- **الدين والحركة المقسمة والملاحظات (P1/P2):** تجاهل محارف الاتجاه صفرية العرض في المبالغ، زر «+ جزء» بهدف لمس 48dp، حارس نقرة مزدوجة لبطاقة «تفاصيل إضافية»، إشارة `+` صريحة لصافي التقرير، وتحديث هيدر الرئيسية فوراً بعد حذف مساحة.

### 📦 الإصدار السابق — 3.9.2 (`versionCode` 17)

`3.9.2` هو **إصدار إصلاحات القفل والتخطيط**: قفل تلقائي صارم عند الخلفية والإقلاع البارد، ونافذة رمز `PIN` مركّزة فوق لوحة الأرقام، وبوابة معاينة موحّدة لكل مسارات التصدير والمشاركة، وهوية موحّدة لنوافذ التأكيد، وشاشة رئيسية أهدأ. بلا تغيير في التشفير أو صيغة البيانات أو الصلاحيات، والملفات المجمّدة الثلاثة (`crypt.ts` · `pin-crypto.ts` · `sqlite-crypto.ts`) **لم تُمسّ**، وصفر تبعية جديدة وصفر نطاق شبكة جديد.

- **قفل تلقائي صارم:** `settings.autoLockMode` جديد («فوري عند الخلفية» هو الافتراضي، مع ٣٠ ثانية/دقيقة/٥ دقائق)، والخروج يُصفّر جلسة التحقق فوراً، وفتحٌ برمز `PIN` **لا يُستأنف** عند الإقلاع البارد أبداً.
- **نافذة رمز مركّزة:** `PINSetupModal` تُظهر «الرمز الجديد» و«تأكيد الرمز» وزر «حفظ الرمز» كاملةً فوق لوحة الأرقام على الهاتف والتابلت.
- **معاينة قبل كل تصدير:** كشف الديون، والحركات المحددة، وتقرير الشهر، و`CSV` كل الحركات تمرّ عبر `ReportPreviewModal` — الاستثناء الوحيد النسخة المشفّرة `.mfz` عبر `SAF`.
- **هوية نوافذ التأكيد:** `ThemedConfirmDialog` يقرأ لوحة `confirmDialog` المعتمدة (زمردي داكن/عاجي فاتح) بحدود ذهبية خفيفة وأزرار متناسقة.
- **رئيسية أهدأ:** الأقسام الثانوية مطويّة افتراضياً وتُحفظ حالتها، وعدّاد الحسابات يعرض العدد الحقيقي (`٠` عند عدم وجود حسابات)، وأهداف اللمس 48dp.

- **المظهر واللغة تلقائيان:** التثبيت الجديد يبدأ بمظهر «حسب النظام» (فاتح/داكن تلقائياً) ولغة مكتشفة من الجهاز، العربية إذا كانت لغة النظام عربية وإلا الإنجليزية، بلا أي سؤال، وكلاهما يُحفظ في التخزين الدائم ويُطبَّق عالمياً بعد الإغلاق الكامل.
- **زرّا رأس سريعان:** زر الشمس والقمر لتبديل المظهر بجانب زر ع/EN لتبديل اللغة في رأس الرئيسية، بهدف لمس 48×48dp وحفظ فوري.

### 📦 الإصدار السابق — 3.9.1 (`versionCode` 16)

`3.9.1` هو **إصدار الإصلاحات النظامية**: ثمانية إصلاحات تمسّ تجربة الاستخدام اليومية بلا أي تغيير في التشفير أو صيغة البيانات أو الصلاحيات، والملفات المجمّدة الثلاثة (`crypt.ts` · `pin-crypto.ts` · `sqlite-crypto.ts`) **لم تُمسّ**، وصفر تبعية جديدة وصفر نطاق شبكة جديد.

- **اللغة تُسأل مرة واحدة في عمر التثبيت:** العلم والعلم صارا **عالميين** (`mahfazati.locale.chosen.v1` + `src/lib/language-prefs.ts`)، والمساحة الجديدة **ترث** لغة المستخدم، فلا نافذة لغة عند إنشاء أول مستخدم ولا عند «إضافة مساحة».
- **جلسة بصمة واحدة لكل مستخدم:** التحقق يُحفظ في الذاكرة على مستوى **المستخدم** لا المساحة، فالتنقل بين مساحاته لا يطلب بصمة جديدة، ويُصفَّر فوراً عند الخمول أو الخلفية أو تبديل المستخدم أو تعطيل القفل.
- **غلاف لوحة مفاتيح واحد:** `AppKeyboardContainer` يجمع `KeyboardAvoidingView` + `ScrollView` + المنطقة الآمنة + تمرير الحقل المركَّز، وتستعمله **كل** شاشات الإدخال (بما فيها `Screen` نفسها).
- **تقويم تفاعلي موحّد:** `UnifiedDateTimePicker` — شبكة شهر للتاريخ + ساعة/دقيقة + زر **«الآن»** للحركات، وشرائح سنوات سريعة (2026/2027/2028) لمواعيد الديون، بلا أي تبعية أصلية جديدة.
- **ديون المستخدم كلها في مكان واحد:** تُقرأ من كل مساحاته وتُعرض باسم مساحتها، والدفعة تُسجَّل على **حساب مختار**.
- **إجمالي ثروة المستخدم:** Σ(أرصدة كل مساحاته) + صافي ديونه **مرة واحدة** — بتمييز بصري عن رصيد المساحة الحالية.
- **معاينة تقرير قبل المشاركة:** `ReportPreviewModal` أولاً (باحترام إخفاء المبالغ)، والمشاركة بزر صريح وحده.
- **نوافذ بهوية التطبيق:** `ThemedConfirmDialog` بدل كل نوافذ `Alert` النظامية السوداء.

### 📦 الإصدار السابق — 3.9.0 (`versionCode` 15)

`3.9.0` هو **إصدار مفتاح الاسترداد الطوارئ**: أول طبقة استعادة حقيقية في التطبيق — **مفتاح مطبوع على الورق** يعيد **نفس `KeyRing` (٦٤ بايت)** على هاتف بديل، ومعه **مسار استعادة رمز `PIN` المنسي** (بطاقة في الإعدادات + دليل على شاشة القفل). صفر تبعية جديدة، صفر صلاحية جديدة، صفر نطاق شبكة جديد، والملفات المجمّدة الثلاثة (`crypt.ts` · `pin-crypto.ts` · `sqlite-crypto.ts`) **لم تُمسّ**.

**المفتاح في سطور:** ٤٠ محرفاً من `Base32 Crockford` في **٨ مجموعات × ٥ محارف** (٤ بيانات + ١ تدقيق `mod-37` مربوط برقم المجموعة)، مع تطبيع تلقائي للأرقام العربية-الهندية والفارسية ومحارف الاتجاه عند الإدخال، ورفض الحرف `U` دائماً. التغليف `MFZREC01` = `PBKDF2-HMAC-SHA256` (100,000 دورة) ← `HKDF-SHA256` ← `AES-256-CTR` + `HMAC-SHA256`، والفتحة **مستقلة تماماً عن `K_dev`**. التوليد والتدوير والإبطال خلف **بوابة `PIN` فقط**، والتدوير يستبدل الفتحة **ذرّياً** فيموت الورق القديم فوراً.

<details>
<summary><b>بند-ببند: ما الذي دخل 3.9.0</b></summary>

<br/>

| البند | الحالة |
|---|---|
| رقم الإصدار | `3.9.0` مع `versionCode` **15** (كان `3.8.1` / `14`) — بلا تغيير في صيغة البيانات ولا في تشفير الحقول |
| مفتاح الاسترداد الطوارئ | `src/security/recovery/` — ترميز وتدقيق وتغليف `MFZREC01` + تخزين ذرّي في `SecureStore` + تدفّق كامل (توليد · تحقّق · تدوير · إبطال) |
| مسار `PIN` المنسي | المفتاح الورقي ← استعادة `KeyRing` ← رمز `PIN` جديد، ثم التحقّق من تطابق الحلقة مع المساحة الحالية قبل أي كتابة (‏fail-closed) |
| بوابة `PIN` فقط (`القرار ٤`) | التوليد والتدوير والإبطال **تُرفض** بلا `PIN` صحيح صريح، والبصمة **غائبة** عن مسار المفتاح كله (يعمل على أي جهاز بلا مستشعر) |
| تذكير سنوي `opt-in` (`القرار ٢`) | مطفأ افتراضياً، ولا يظهر إلا بطلب صريح؛ لا إشعارات نظام خارجية إطلاقاً |
| لا كاميرا ولا `QR` (`القرار ٣`) | مؤجَّل إلى `v4.0` — لا صلاحية كاميرا ولا مسح ولا صورة للمفتاح |
| `Base32 Crockford` وحدها (`القرار ١`) | لا `Base58` ولا `Hex` ولا `Base64` في هذا المسار، و`I`/`L`/`O`/`U` خارج الأبجدية |
| إصلاح فشل `CI #108` | اختبار تبديل المحرفين صار **حتمياً 100%**: تبديل محرفين متشابهين ليس خطأً، فالاختبار يثبت أولاً أنهما مختلفان ثم يبدّلهما |
| الوثائق والموقع | `README` · `docs/index.html` (تبويبات تفاعلية) · `CHANGELOG` · قرارات الإصدار · سجل التقدّم · خريطة الملفات · سياسات الخصوصية والأمان — كلها على `3.9.0` |
| ما لا يفعله هذا الإصدار | لا صلاحية جديدة، لا نطاق شبكة جديد، لا جمع بيانات، ولا لمس للملفات المجمّدة |
| الحدّ الصادق | المفتاح المطبوع **سرّ مادي على الورق**: من يقرأه يستطيع محاولة الفك على أي جهاز يملكه — لا استعادة من خادم ولا من المطوّر، والحماية الحقيقية هي حفظ الورقة في مكان خاص |

</details>

### 📦 الإصدار السابق — 3.8.1 (`versionCode` 14)

<details>
<summary><b>تفصيل 3.8.1 — ضبط وإثبات، ونتائج الجولة السحابية</b></summary>

<br/>

`3.8.1` هو **إصدار ضبط وإثبات**: صفر ميزة جديدة وصفر صلاحية وصفر نطاق شبكة. ما تغيّر في الواجهة: بطاقة الرصيد تأخذ بهوية **الذهب الطارئ** في الوضع الفاتح وحدها (`Royal Ivory`) بتدرّج `#EBF3EF ← #E3ECE6 ← #F7F1E1` وإطار ذهبي `#C9A449` وتباين **AAA** حسب WCAG — والوضع الداكن `Royal Emerald` **لم يتغير**؛ وأُصلح تخطيط اللوحي على `1280×800` (نماذج تتفادى لوحة المفاتيح، وحواف آمنة لشريط الإيماءات حول أزرار النسخ والاستعادة)، ورُفع كل هدف لمسي إلى **48dp** في `Chip` و`Segmented`. وأُضيفت الوثيقة المجمّدة **`docs/09-recovery-key.md`** (مفتاح الاسترداد الطوارئ) كمواصفة معيارية لإصدار `3.9.0` القادم — **مواصفة فقط، بلا أي كود**.

**عن التحقّق السحابي — بالحقيقة الموثّقة:** الجولة `48800091535` شغّلت **ثماني شخصيات** على محاكيات أجهزة. **الشخصيات العربية الأربع** (`ar-phone-dark` · `ar-phone-light` · `ar-tablet-dark` · `ar-tablet-light`) **نفّذت مسار الأجهزة فعلياً** وجمعت لقطات وأفعالاً حقيقية، وأكملت واحدة منها (`ar-phone-light`) تقريراً كاملاً بدرجة **5/10**؛ أما **الشخصيات الإنجليزية الأربع فلم تبدأ**، والثلاث العربية التي نفّذت ولم تُخرِج تقريراً انقطعت في **مرحلة كتابة التقرير**. **والسبب واحد في الجميع:** مزوّد `OpenRouter` المجاني رفض معرّف الموديل (`unrecognized_model` على `nvidia/nemotron-3.5-super-vl:free`). و**الحزمة المفحوصة فعلياً هي `v3.8.0` / `5320ad8`** (`versionCode` 13) لا `v3.8.1`: الـ workflow أخذ أحدث artifact متاح، ولم يكن هناك artifact جديد لهذا الكوميت. لذلك **لا ندّعي تغطية كاملة ولا اجتيازاً لفحص بصري شامل**، والأعطال المسجّلة في الجولة (منها قفل لا يعود بعد المهلة) **مفتوحة** ومسجّلة في `docs/02-progress-log.md` و`CHANGELOG.md`.

| البند | الحالة |
|---|---|
| رقم الإصدار | `3.8.1` مع `versionCode` **14** (كان `3.8.0` / `13`) — بلا تغيير في صيغة البيانات ولا في التشفير |
| تحقّق سحابي (٨ شخصيات) | **الأربع العربية نفّذت فعلياً** على محاكيات أجهزة، وتقرير كامل واحد (`ar-phone-light`، 5/10) · **الأربع الإنجليزية لم تبدأ** · السبب الموحّد: `unrecognized_model` من مزوّد `OpenRouter` المجاني · **الحزمة المفحوصة `v3.8.0` / `5320ad8`** لا `v3.8.1` — التفصيل في `CHANGELOG.md` |
| بطاقة الرصيد — ذهب طارئ (فاتح) | تدرّج `#EBF3EF ← #E3ECE6 ← #F7F1E1` وإطار `#C9A449` وتباين **AAA**؛ الوضع الداكن `Royal Emerald` **بلا تغيير** |
| اللوحي `1280×800` | نماذج لا تحجبها لوحة المفاتيح، وحواف آمنة لشريط الإيماءات على أزرار النسخ/الاستعادة |
| أهداف لمس 48dp | `Chip` و`Segmented` صارا بحدّ أدنى 48dp في البعد الأصغر — لا هدف أصغر من إصبع على اللوحي |
| المواصفة المجمّدة | `docs/09-recovery-key.md` — مفتاح الاسترداد الطوارئ لإصدار `3.9.0` (توثيق فقط) |
| ما لا يفعله هذا الإصدار | لا صلاحية جديدة، لا نطاق شبكة جديد، لا جمع بيانات، ولا لمس للملفات المجمّدة (`crypt.ts` و`pin-crypto.ts` و`sqlite-crypto.ts`) |

</details>

### 📦 الإصدار الأسبق — 3.8.0 (`versionCode` 13)

<details>
<summary><b>تفصيل 3.8.0 — إصدار القدرات الستّ</b></summary>

<br/>

`3.8.0` هو **إصدار القدرات**: ستّ ميزات جديدة كلها على جهازك وحده — مغلّف مفاتيح لقاعدة `SQLite` بمفتاح `PIN` وعامل جهاز (اختياري صريح عبر `keyEnvelopeV1`)، وقواعد استخراج بيانات تمنع النسخ السحابي والنقل بالكابل على أندرويد 12 فأحدث (`dataExtractionRules`)، ونسخ احتياطي ذرّي عبر `SAF` مع تذكير ذكي، وكاش جلسة ذاكري مع بحث عربي مُطبَّع وفهرس معكوس، ومنسّق أسعار صرف متعدد المصادر مع حارس إعادة التقييم/حذف الأصفار (بلا تطبيق تلقائي)، ومساعد إحصائي محلي 100% بلا إنترنت. صفر تبعيات وصلاحيات ونطاقات شبكة جديدة. أما `3.7.2` فكان الإصلاح الجذري (قفل `PIN` أولاً على كل جهاز، دخول فوري، عقد اتجاه `dir: 'ltr'`)، و`3.7.1` الإصلاح البصري والهندسي، و`3.7.0` أول إصدار موجّه إلى Play Console (رقم الحزمة `10`) ومادته الكاملة داخل [`docs/play-store/`](docs/play-store/).

| البند | الحالة |
|---|---|
| رقم الإصدار | `3.8.0` مع `versionCode` **13** — بلا تغيير في صيغة البيانات القائمة ولا في التشفير الأساسي |
| مغلّف المفاتيح (WS-A) | `keyEnvelope.ts`: لفّ مفتاح القاعدة بمفتاح مشتق من `PIN` + مفتاح جهاز في `SecureStore` — **opt-in** والعلم مطفأ افتراضاً، والمفاتيح الأصلية لا تتغير أبداً فيبقى التراجع ممكناً |
| منع النقل بالكابل (WS-B) | `plugins/withDataExtractionRules.js`: استثناء النطاقات الخمسة صراحةً من `<cloud-backup>` و`<device-transfer>` — صفر بيانات تُنسخ أو تُنقل، مع بقاء `allowBackup=false` |
| النسخ الذرّي (WS-C) | `safAtomicWriter.ts`: `.tmp` ← تحقّق بعد الكتابة ← إعادة تسمية ذرّية ← تقليم فقط بعد النجاح؛ و`nudgePolicy` نقية حتمية بتراجع ٣ ← ٧ ← ١٤ يوماً |
| الكاش والبحث (WS-D) | كاش ذاكرة فقط (‏LRU 5000/~8MB) يُفرغ مزامنةً عند القفل، وفهرس معكوس مع تطبيع عربي نقي (تشكيل/همزات/أرقام/فواصل) |
| أسعار الصرف (WS-E) | إجماع وسيط ≥ مصدرين، حساب `BigInt` فقط، آخر سعر صالح عند الفشل بلا اختلاق، وحارس ×100/×1000 بتأكيد صريح من المستخدم |
| المساعد الإحصائي (WS-F) | ستّ تحليلات حتمية (تدفق، فئات، حرق وRunway، متكرر، شذوذ `μ + 3σ`، ميزانيات) بلا إنترنت وبلا أي رفع |
| نص صفحة المتجر | العربية لغة افتراضية والإنجليزية لغة ثانية، في [`docs/play-store/`](docs/play-store/) |
| إجابات «أمان البيانات» | «لا جمع ولا مشاركة ولا حساب»، ملف `CSV` مطابق لنموذج Play Console |
| الصفحة العامة | **[https://qusaykhadour.github.io/mahfazati/](https://qusaykhadour.github.io/mahfazati/)** — سياسة الخصوصية وحذف البيانات ودليل الاستعادة |
| ما لا يفعله هذا الإصدار | لا صلاحية جديدة، لا نطاق شبكة جديد، لا جمع بيانات، ولا لمس للملفات المجمّدة (`crypt.ts` و`pin-crypto.ts` و`sqlite-crypto.ts`) |

</details>

### 🏛️ البنية والتخزين — قاعدة SQLite مشفّرة (3.5.0)

<details>
<summary><b>كيف صار المخزون قاعدة SQLite مشفّرة بدل كتلة JSON</b></summary>

<br/>

منذ **3.5.0** (`versionCode` 8) لم يبقَ المخزون كتلة JSON واحدة داخل `AsyncStorage`، بل **قاعدة `SQLite` مشفّرة** داخل صندوق التطبيق الخاص:

| البند | القرار |
|---|---|
| المحرّك | **`expo-sqlite` القياسي** — بلا SQLCipher وبلا أي مكتبة قاعدة بيانات أصلية إضافية |
| وضع السجل | `PRAGMA journal_mode = WAL`، والمفاتيح الأجنبية مفعّلة على كل اتصال |
| التشفير | **على مستوى الحقل (column-level)**: `AES-256-CTR` + `HMAC-SHA256` لكل قيمة حسّاسة (مبلغ، اسم، ملاحظة) |
| حماية التلاعب | `row_mac` لكل صف، يُتحقق منه قبل إعادة أي قيمة |
| المفاتيح | `mahfazati.profile.<spaceId>.sqlite.enc.v1` و`.mac.v1` و`.keyid.v1` في `SecureStore` — لا تغادر الجهاز ولا تُكتب داخل الملف |
| المقايضة المعلنة | عمود `amount_sort_minor` يحمل قيمة قابلة للفرز، محمية بـ`row_mac` (تعديلها يُكتشف ويُرفض) |
| الترحيل | معاملة واحدة ذرّية، تحقق أرصدة بـ`BigInt`، وJSON القديم يبقى **للقراءة فقط** في 3.5.0 |
| الحزمة | `arm64-v8a` مع بقية المعماريات، ومتوافقة مع صفحات الذاكرة 16 كيلوبايت (CI يتحقق من الحزمة المبنية) |

الشاشات لا تعرف المحرّك: الطبقة الجديدة تعيش تحت واجهات Repository، وكل المبالغ تبقى **وحدات صغرى صحيحة (integer minor units)** بلا حساب عائم. التفاصيل الكاملة في [`SECURITY.md`](SECURITY.md) القسمين ١١ و١٢، و[`docs/08-sqlite-architecture.md`](docs/08-sqlite-architecture.md).

</details>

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

أسهل طريقة: **CI يبني تلقائياً** — كل دفعة إلى `main` تُنتج **APK اختباري** (بمفتاح debug، ولقطات الشاشة مسموحة عليه) في تبويب Actions. أما حزمة المتجر `AAB` فلا تُبنى ولا تُرفع **إلا عند وجود سرّ التوقيع** `ANDROID_KEYSTORE_BASE64`، ومعه ملف `mapping.txt` لفك رموز الأعطال — فلا تخرج حزمة متجر موقّعة بمفتاح debug إطلاقاً، وإن غاب السرّ يُتخطّى البناء مع تحذير لا مع فشل. وقبل أي بناء تتحقق خطوة `Verify generated Android config` من ثلاثة شروط وتُفشل التشغيل عند فقدانها: وجود `arm64-v8a` ضمن المعماريات، وغياب `MANAGE_EXTERNAL_STORAGE` من المانيفست المولّد، وأن تكون البصمة مُعلنة `android:required="false"` إن وُجدت.

### 🔒 الخصوصية والأمان

- **لا تجميع ولا مشاركة ولا تتبّع** — لا يوجد خادم أصلاً، ولا حزم تحليلات.
- **إصدار 3.9.0 (`versionCode` 15)**: **مفتاح الاسترداد الطوارئ** — المفتاح المطبوع **سرّ مادي على الورق** لا يُرسل ولا يُخزَّن كصورة ولا يُمسح بـ`QR`، وفتحة الاسترداد `MFZREC01` تُحفظ **على الجهاز وحده** (‏`PBKDF2-HMAC-SHA256` بـ100,000 دورة ← `HKDF-SHA256` ← `AES-256-CTR` + `HMAC-SHA256`)، والفتحة **مستقلة عن `K_dev`** فتعمل على هاتف بديل، والتوليد والتدوير والإبطال خلف **بوابة `PIN` فقط** بلا بصمة — لا كاميرا، لا صلاحية جديدة، لا نطاق شبكة جديد، ولا جمع بيانات.

<details>
<summary><b>سجل الإصدارات الأمنية 3.5.0 ← 3.8.1 (تاريخ فقط)</b></summary>

<br/>

- **إصدار 3.5.0 (`versionCode` 8)**: المخزون قاعدة `SQLite` مشفّرة على **`expo-sqlite` القياسي** بوضع `WAL`، بتشفير **على مستوى الحقل** (`AES-256-CTR` + `HMAC-SHA256` + `row_mac`) و**بلا SQLCipher**؛ المفاتيح في `SecureStore` **لا تغادر الجهاز**، وملف القاعدة يبقى في صندوق التطبيق الخاص بلا مزامنة سحابية ولا خادم.
- **إصدار 3.6.0 (`versionCode` 9)**: هوية **Royal Emerald** وتخطيط لوحي (‏Navigation Rail ثم Master-Detail)، و**أربعة اختصارات مشغّل** (مصروف · دخل · تحويل · بحث) لا تفعل شيئاً أكثر من فتح شاشة داخلية عبر رابط عميق `mahfazati://`: **لا مبلغ في الرابط، ولا ملاحظة، ولا أمر حفظ، ولا صلاحية إضافية**، و**LockGate** يبقى قبل كل شاشة — الوجهة المعلّقة تُحفظ في الذاكرة فقط وتُستهلك مرّة واحدة بعد نجاح الفتح. لا نطاق شبكة جديد ولا جمع بيانات.
- **إصدار 3.7.0 (`versionCode` 10)**: إصدار متجر فقط — حزمة نشر Play Console (`docs/play-store/`) وترقيم الإصدار، **بلا أي تغيير في الكود** ولا صلاحية جديدة ولا نطاق شبكة جديد ولا جمع بيانات.
- **إصدار 3.7.1 (`versionCode` 11)**: إصلاح بصري وهندسي فقط — لوحة فاتحة جديدة إلى جانب الداكنة، وشعار `BrandLogo` موحّد في كل الشاشات، ونافذة اختيار لغة تظهر **عند أول تشغيل مرة واحدة فقط** (تُحفظ في الإعدادات ولا تظهر ثانياً)، واتجاه `RTL/LTR` مفروض برمجياً في كل شاشة ونافذة — لا صلاحية جديدة، لا نطاق شبكة جديد، لا جمع بيانات، ولا تغيير في التشفير أو التخزين.
- **إصدار 3.7.2 (`versionCode` 12)**: إصلاح جذري — **قفل التطبيق برمز PIN لا يشترط وجود بصمة على الجهاز** (البصمة خيار ثانوي يظهر فقط إن توفّرت وكانت مسجّلة)، وإلغاء شاشة عدّاد الدخول (مستخدم واحد يدخل فوراً)، وتثبيت نافذة اللغة مرة واحدة، وترجمة الأسماء الافتراضية **وقت العرض** بمعرّفها دون المساس بأي اسم عدّله المستخدم — لا صلاحية جديدة، لا نطاق شبكة جديد، لا جمع بيانات، ولا تغيير في صيغة التخزين أو التشفير.
- **إصدار 3.8.0 (`versionCode` 13)**: إصدار القدرات — **مغلّف مفاتيح `SQLite` بمفتاح `PIN` وعامل جهاز (اختياري صريح** عبر العلم `keyEnvelopeV1` المطفأ افتراضاً، والمفاتيح الأصلية لا تُبدَّل أبداً)، و**قواعد استخراج بيانات** (`plugins/withDataExtractionRules.js`) تمنع النسخ السحابي والنقل بالكابل على أندرويد 12 فأحدث باستثناء النطاقات الخمسة صراحةً، و**نسخ احتياطي ذرّي عبر `SAF`** بتذكير محلي حتمي، و**كاش جلسة ذاكري** يُفرغ مزامنةً عند القفل مع **بحث عربي مُطبَّع** وفهرس معكوس، و**منسّق أسعار متعدد المصادر** بإجماع وسيط وحارس إعادة تقييم **بلا تطبيق تلقائي**، و**مساعد إحصائي محلي 100%** (لا شبكة ولا رفع ولا خدمة خارجية) — لا صلاحية جديدة، لا نطاق شبكة جديد، لا جمع بيانات، ولا لمس للملفات المجمّدة.
- **إصدار 3.8.1 (`versionCode` 14)**: إصدار ضبط وإثبات — بطاقة رصيد بهوية **الذهب الطارئ** في **الوضع الفاتح وحده** (تدرّج `#EBF3EF ← #E3ECE6 ← #F7F1E1` وإطار `#C9A449` وتباين **AAA** حسب WCAG) مع بقاء الوضع الداكن `Royal Emerald` **بلا تغيير**، وإصلاحات تخطيط اللوحي على `1280×800` (نماذج تتفادى لوحة المفاتيح، وحواف آمنة لشريط الإيماءات حول أزرار النسخ/الاستعادة)، و**48dp** كحدّ أدنى لأهداف اللمس في `Chip` و`Segmented`، والوثيقة المجمّدة `docs/09-recovery-key.md` (مفتاح الاسترداد الطوارئ، `3.9.0` — توثيق فقط بلا كود) — لا صلاحية جديدة، لا نطاق شبكة جديد، لا جمع بيانات، ولا لمس للملفات المجمّدة. **أما جولة التحقّق السحابي فلم تكتمل**: أربع شخصيات عربية نفّذت على المحاكيات وتقرير كامل واحد وصل، وأربع إنجليزية لم تبدأ، والسبب `unrecognized_model` من مزوّد مجاني — والحزمة المفحوصة كانت `3.8.0` لا هذا الإصدار.

</details>

- **تشفير كامل قبل الكتابة** بمعيار AES-256 (وضع CTR مع مصادقة HMAC-SHA256)، والمفتاح داخل Android Keystore.
- **قفل مزدوج**: رمز ٤–٦ أرقام (تجزئته فقط في SecureStore بـ`PBKDF2-HMAC-SHA256` و**100,000 دورة**) — **يُضبط ويعمل على أي جهاز بلا اشتراط بصمة** — وبصمة/وجه **اختيارية** كطبقة ثانية، وقفل **تصاعدي** ٣٠ ثانية ← دقيقتان ← ١٠ دقائق بعد ٥ محاولات.
- **نسخ `.mfz` مشفّرة بعبارة مرور منفصلة عن الرمز** — ملف واحد لكل مستخدم، ترويسته مقروءة (`formatVersion: 2` و`kdfIterations: 150000`) وحمولته مشفّرة AES-256-CTR + HMAC-SHA256، ولا خادم ولا استعادة مفاتيح؛ وملفات 3.2.x / 3.3.0 بـ12000 دورة تبقى مقروءة.
- **حارس تصدير**: أي PDF أو CSV يحمل أرقاماً حقيقية أثناء وضع إخفاء المبالغ يحتاج **إثباتاً بالرمز أو البصمة** أولاً، والمبالغ تبقى مخفية في المعاينة؛ والحارس وطبقة الخصوصية يعملان **على الجهاز فقط**.
- **لا وصول شامل للملفات**: `MANAGE_EXTERNAL_STORAGE` غير موجود إطلاقاً، ومجلد «محفظتي» يعمل عبر SAF وحده (لا صلاحية في المانيفست)، وصلاحيتا التخزين القديمتان محجوبتان وقت البناء.
- **الشبكة اختيارية**: نطاقان فقط — قراءة أسعار السوق عند طلبك (بسقف ٢ ميغابايت، وفحص `Content-Type`، ورفض القفزة الشاذة، والرجوع لآخر سعر صحيح)، وفحص تحديث اختياري عبر `api.github.com` يمكن تعطيله من الإعدادات ولا ينزّل أو يثبّت أي `APK`. ويمكنك إدخال الأسعار يدوياً والاستغناء عن الشبكة نهائياً.
- **وضع توافق المفاتيح** اختياري للأجهزة التي تفقد Keystore بعد إعادة التشغيل، مع تحذير صريح أن الحماية أقل من الـ Keystore.
- **الصلاحيات محجوبة**: الكاميرا · الميكروفون · التخزين الخارجي · النافذة العائمة — غير موجودة في التطبيق، والعتاد يُعلَن `required="false"` فلا يُقصى جهاز لوحي.
- **نسخ أندرويد السحابية معطّلة** (`allowBackup=false`).
- التفاصيل الكاملة: **[سياسة الخصوصية](PRIVACY_POLICY.md)** · **[سياسة الأمان](SECURITY.md)**

</div>

---

<div dir="ltr">

<a id="en"></a>

## 💰 Mahfazati — Your encrypted ledger, on your phone, fully offline

An **proprietary** Android personal-finance app built for the Syrian context: it works **completely offline**, keeps every bit of your data **encrypted on your own device**, and understands multi-currency money with shifting exchange rates.

> **Non-negotiable:** your data never leaves your phone. No account, no sign-in, no server, no tracking.

### ✨ Features

<details>
<summary><b>Full feature table — click to expand</b></summary>

<br/>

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
| 🔐 | **Dual lock: PIN + biometric** | 4–6 digit PIN with only its PBKDF2-HMAC-SHA256 hash (100,000 rounds) kept in SecureStore, plus optional fingerprint/face, and an **escalating lockout** (30 s → 2 min → 10 min after 5 wrong attempts) |
| 💾 | **`.mfz` user-wide backups** | One file encrypted with a backup passphrase (AES-256-CTR + HMAC-SHA256, PBKDF2 at 150,000 iterations) covering every space you own; it restores on another phone or after a passphrase change — with its honest limit: a short passphrase is offline-guessable |
| 📁 | **Mahfazati folder** | A folder you grant once through SAF where encrypted backups and exported PDFs are written — with **no** `MANAGE_EXTERNAL_STORAGE` and no storage permission |
| 🛡️ | **Bank-grade security** | AES-256 with an Android Keystore key, screenshot blocking, hidden amounts, and a guard that refuses to emit real numbers into a PDF without explicit confirmation |
| 🧬 | **Higher KDF standard (3.4.0)** | New `.mfz` files derive with `PBKDF2-HMAC-SHA256` at **150,000 iterations** (`formatVersion: 2`), the PIN record uses **100,000 rounds** with a transparent upgrade of old 4,000-round records — and 3.2.x / 3.3.0 files stay readable |
| 🔑 | **Backup passphrase, separate from the PIN** | At least 8 characters, letters and digits (symbols recommended); reusing the app PIN is an **explicit opt-in behind a warning** that a short PIN is offline-guessable |
| 🚨 | **Escalating lockout** | 5 wrong attempts → 30 seconds → 2 minutes → 10 minutes, with the counter in `SecureStore` and no secret inside it |
| 🛡️ | **Export guard with proof** | A PDF or CSV carrying real figures while hidden-amounts mode is on requires **PIN or biometric proof** first, with amounts masked in the preview — the guard and the privacy overlay run on-device only |
| 💱 | **Rate-fetch hardening** | 2 MB response cap, `Content-Type` check, anomalous-jump rejection, and a fallback to the **last valid price** on any failure |
| ⬆️ | **Optional update check** | A plain HTTPS read of `api.github.com` that can be disabled in Settings and **never downloads or installs an APK** — it only opens the release page in the browser |
| 📱 | **Tablets & large screens** | Screen orientation is `default`, so tablets and landscape work, and hardware (biometrics/camera/telephony) is declared optional `required="false"` so no device is excluded on Google Play |
| ⌨️ | **Keyboard handling** | `softwareKeyboardLayoutMode: resize` plus keyboard-aware modals, so the keyboard never hides the field you are typing in |
| 🌍 | **Arabic & English** | Fully localized UI with correct RTL/LTR direction, and currency/month names that follow your language |

</details>

### ✨ What's new in 3.6.0 — Royal Emerald, tablet layout, four shortcuts

<details>
<summary><b>Identity migration, tablet layout and shortcut details</b></summary>

<br/>

| | New | Detail |
|:--:|---|---|
| 🟢 | **Royal Emerald identity** | One emerald palette (`#0B1914`) with gold `#F5D061`, and shared design tokens (`src/theme/design-tokens.ts`) holding colors, spacing, typography and layout — no color lives outside the system |
| 📱 | **Real tablet layout** | `useResponsiveLayout` classifies the screen as **compact / medium / expanded**: a bottom tab bar on phones, a **Navigation Rail** on tablets (600dp and up), and a **Master-Detail** split on wide screens (768dp and up) — with correct RTL/LTR and no `forceRTL` |
| ⚡ | **Four launcher shortcuts** | Long-press the Mahfazati icon: **expense · income · transfer · search**. Each one is only a deep link into an in-app screen (`mahfazati://`) — **no amount in the link, no auto-save, no new permission** — and **LockGate** still stands in front of every screen |

</details>

### 📦 Current release — 3.9.3 (`versionCode` 18)

`3.9.3` is the **cloud-QA fixes release**: run `49306713509` launched five personas on device emulators and produced 29 findings; this release fixes every one whose root cause was proven in the code — with no change to encryption, the data format or permissions. The three frozen files (`crypt.ts` · `pin-crypto.ts` · `sqlite-crypto.ts`) stay **untouched**, with zero new dependency and zero new network scope.

- **Auto-lock leak (P0):** the post-authentication grace window used to ignore the real background event entirely, so no absence was recorded and the wallet came back with no PIN. The new `transient` decision in `lock-guard.ts` records an exit that happens inside the window and relocks on return after it, while the MIUI late-transition pair stays ignored.
- **Lock without enabling (P0):** saving a `PIN` now **enables** the app lock, and the settings row reads the real stored value instead of "Disabled" next to an active PIN.
- **Emergency recovery key (P0):** `ensureSpaceKeyRing` provisions the space keys when they do not exist yet, so creation no longer fails on a fresh install before the `PIN` gate.
- **Transfer (P0):** the "Save movement" button lives in a fixed footer outside the scroll area (`Screen.footer`) and is reachable at every size.
- **Budgets (P1):** the budgets card is always on the home screen and opens `/budgets` directly; it is no longer hidden until a budget exists.
- **Debts, split transactions and polish (P1/P2):** zero-width direction marks are stripped from amounts, "+ part" gets a 48dp target, the "More details" card ignores double taps, the report net carries an explicit `+`, and the home header refreshes immediately after a space is deleted.

### 📦 Previous release — 3.9.2 (`versionCode` 17)

`3.9.2` is the **lock-and-layout fixes release**: strict auto-lock on background and cold start, a centred PIN window above the keypad, one preview gate for every export and share path, a unified confirmation-dialog identity, and a calmer home screen. No change to encryption, the data format or permissions; the three frozen files (`crypt.ts` · `pin-crypto.ts` · `sqlite-crypto.ts`) stay **untouched**, with zero new dependency and zero new network scope.

- **Strict auto-lock:** new `settings.autoLockMode` (default **immediately on background**, plus 30 s / 1 min / 5 min); leaving the app clears the verification session, and a **PIN** unlock is **never** restored on cold start.
- **Centred PIN window:** `PINSetupModal` keeps "new PIN", "confirm PIN" and the "Save PIN" button fully above the keypad on phone and tablet.
- **Preview before every export:** the debts statement, selected movements, the monthly report and the all-movements `CSV` all pass through `ReportPreviewModal` — the only exception is the encrypted `.mfz` backup through `SAF`.
- **Confirmation identity:** `ThemedConfirmDialog` reads the approved `confirmDialog` palette (dark emerald / light ivory) with soft gold borders and matching buttons.
- **Calmer home screen:** secondary sections are collapsed by default and remembered, the accounts counter shows the real number (`0` when there are no accounts), and touch targets are 48dp.

- **Theme and language are automatic:** a new install starts on system appearance, following the device light/dark mode, and a device-detected language, Arabic when the system language is Arabic and English otherwise, with no prompt; both are stored durably and applied app-wide after a full close.
- **Two quick header toggles:** sun/moon for appearance next to an ar/EN language toggle in the home header, both with 48x48dp touch targets and immediate persistence.

### 📦 Previous release — 3.9.1 (`versionCode` 16)

`3.9.1` is the **systemic-fixes release**: eight fixes to everyday use with no change to encryption, the data format or permissions, the three frozen files (`crypt.ts` · `pin-crypto.ts` · `sqlite-crypto.ts`) **untouched**, zero new dependency and zero new network scope.

- **The language is asked once per install:** the flag is now **app-wide** (`mahfazati.locale.chosen.v1` + `src/lib/language-prefs.ts`), and a new space **inherits** the user's language — no prompt when the first user is created or when a space is added.
- **One biometric session per user:** verification lives in memory at the **user** level, so moving between that user's spaces never re-prompts, and it is cleared on idle, background, user switch or disabling the lock.
- **One keyboard container:** `AppKeyboardContainer` combines `KeyboardAvoidingView` + `ScrollView` + safe-area insets + auto-scroll to the focused field, and every input screen uses it (including `Screen` itself).
- **One unified calendar:** `UnifiedDateTimePicker` — a month grid plus hour/minute and a **Now** button for movements, and quick year chips (2026/2027/2028) for debt due dates, with no new native dependency.
- **All of the user's debts in one place:** read from every space, labelled with its space, and a payment is posted to a **chosen account**.
- **User total wealth:** Σ(balances of all spaces) + the user's net debts **once** — visually distinct from the current space balance.
- **Preview before sharing:** `ReportPreviewModal` first (respecting `hideAmounts`), sharing only through an explicit button.
- **Themed dialogs:** `ThemedConfirmDialog` replaces every black system `Alert`.

### 📦 Previous release — 3.9.0 (`versionCode` 15)

`3.9.0` is the **Emergency Recovery Key release**: the first real recovery layer in the app — a **paper key** that restores the **same `KeyRing` (64 bytes)** on a replacement phone, together with a **forgotten-PIN recovery path** (a card in Settings plus guidance on the lock screen). Zero new dependency, zero new permission, zero new network scope, and the three frozen files (`crypt.ts` · `pin-crypto.ts` · `sqlite-crypto.ts`) **untouched**.

**The key in one breath:** 40 characters of `Base32 Crockford` in **8 groups × 5 characters** (4 data + 1 `mod-37` check bound to the group number), with automatic normalization of Arabic-Indic and Persian digits and bidi marks on input, and `U` always refused. The `MFZREC01` seal = `PBKDF2-HMAC-SHA256` (100,000 rounds) → `HKDF-SHA256` → `AES-256-CTR` + `HMAC-SHA256`, and the slot is **fully independent of `K_dev`**. Provisioning, rotation and revocation sit behind a **PIN-only gate**, and rotation replaces the slot **atomically**, so the old paper dies immediately.

<details>
<summary><b>Item by item: what landed in 3.9.0</b></summary>

<br/>

| Item | Status |
|---|---|
| Version | `3.9.0` with `versionCode` **15** (was `3.8.1` / `14`) — no change to the data format or to field encryption |
| Emergency Recovery Key | `src/security/recovery/`: encoding, `mod-37` checking, the `MFZREC01` seal, atomic `SecureStore` storage and the full flow (provision · verify · rotate · revoke) |
| Forgotten-PIN path | paper key → `KeyRing` → a new `PIN`, after proving the recovered ring matches the current space before any write (fail closed) |
| PIN-only gate (decision 4) | provisioning, rotation and revocation are **refused** without an explicit correct `PIN`; biometrics are **absent** from every path of the key (works on any device with no sensor) |
| Opt-in annual reminder (decision 2) | off by default; only shown when the user explicitly asks, and never through an external system notification |
| No camera, no `QR` (decision 3) | deferred to `v4.0` — no camera permission, no scanning, no photo of the key |
| `Base32 Crockford` only (decision 1) | no `Base58`, `Hex` or `Base64` on this path; `I`/`L`/`O`/`U` are outside the alphabet |
| `CI #108` flake fixed | the transposition test is now **100% deterministic**: swapping two equal characters is not an error, so the test first proves the two positions differ, then swaps them |
| Docs and site | `README` · `docs/index.html` (interactive tabs) · `CHANGELOG` · release decisions · progress log · file map · privacy and security policies — all on `3.9.0` |
| What this release does not do | no new permission, no new network scope, no data collection, and no touch on the frozen files |
| Stated honest limit | a printed key is a **physical secret on paper**: anyone who reads it can try to unwrap it on any device they own — there is no server-side and no developer recovery, and the real protection is keeping the paper private |

</details>

### 📦 Previous release — 3.8.1 (`versionCode` 14)

<details>
<summary><b>Detail: 3.8.1 — hardening and proof, plus the cloud-QA results</b></summary>

<br/>

`3.8.1` is a **hardening and proof release**: no new feature, no new permission and no new network scope. In the UI: the balance card now carries the **emergency-gold** identity in **light mode only** (`Royal Ivory`) — a `#EBF3EF → #E3ECE6 → #F7F1E1` gradient with a `#C9A449` gold border and **WCAG AAA** contrast — while the dark `Royal Emerald` palette is **unchanged**; the `1280×800` tablet layout was corrected (forms that avoid the keyboard, gesture-bar-safe padding around the backup/restore buttons); and every `Chip` and `Segmented` touch target is now at least **48dp**. The frozen specification **`docs/09-recovery-key.md`** (the Emergency Recovery Key) also landed — **documentation only, no code**.

**About the cloud QA pass — the documented truth:** run `48800091535` launched **eight personas** on device emulators. **The four Arabic personas** (`ar-phone-dark` · `ar-phone-light` · `ar-tablet-dark` · `ar-tablet-light`) **did run the device walk-through** and collected real screenshots and actions, and one of them (`ar-phone-light`) produced a complete report scoring **5/10**. **The four English personas never started**, and the three Arabic personas that ran without producing a report stopped at the **report-writing step**. **One cause behind all of it:** the free `OpenRouter` provider rejected the model id (`unrecognized_model` on `nvidia/nemotron-3.5-super-vl:free`). And **the package actually audited was `v3.8.0` / `5320ad8`** (`versionCode` 13), **not** `v3.8.1`, because the workflow picked the newest available artifact and no artifact existed yet for this commit. So this release **makes no claim of full coverage or of passing a complete visual audit**; the findings recorded by that run (including a lock that does not re-engage after the grace period) are **open** and logged in `docs/02-progress-log.md` and `CHANGELOG.md`.

| Item | Status |
|---|---|
| Version | `3.8.1` with `versionCode` **14** (was `3.8.0` / `13`) — no change to the data format or the base encryption |
| Cloud QA (8 personas) | **The four Arabic personas did run**; one complete report (`ar-phone-light`, 5/10) · **the four English personas never started** · single cause: `unrecognized_model` from the free `OpenRouter` provider · **audited package `v3.8.0` / `5320ad8`**, not `v3.8.1` — detail in `CHANGELOG.md` |
| Balance card — emergency gold (light) | `#EBF3EF → #E3ECE6 → #F7F1E1` gradient, `#C9A449` border, **AAA** contrast; the dark `Royal Emerald` mode is **unchanged** |
| Tablet `1280×800` | Keyboard-avoiding forms, and gesture-bar-safe padding on the backup/restore buttons |
| 48dp touch targets | `Chip` and `Segmented` now have a 48dp minimum on their smaller axis — no target smaller than a fingertip on a tablet |
| Frozen spec | `docs/09-recovery-key.md` — the Emergency Recovery Key for `3.9.0` (documentation only) |
| What this release does not do | no new permission, no new network scope, no data collection, and no touch on the frozen files (`crypt.ts`, `pin-crypto.ts`, `sqlite-crypto.ts`) |

</details>

### 📦 Older release — 3.8.0 (`versionCode` 13)

<details>
<summary><b>Detail: 3.8.0 — the six-capability release</b></summary>

<br/>

`3.8.0` is the **capabilities release**: six new features, all on your device alone — an optional two-factor **key envelope** for the `SQLite` database key (`PIN` + a device key in `SecureStore`, off by default behind `keyEnvelopeV1`), **data-extraction rules** that block cloud backup and cable device-transfer on Android 12+ (`dataExtractionRules`), an **atomic SAF backup** writer with a deterministic local nudge, a **memory-only session cache** with a **normalised Arabic search** over an inverted index, a **multi-source rate orchestrator** with median consensus and a currency-reform guard that never applies anything automatically, and a **100% offline statistical assistant**. Zero new dependencies, permissions or network scopes. `3.7.2` was the root-cause release (PIN-first lock on every device, instant entry, `dir: 'ltr'` contract); `3.7.1` the visual overhaul; `3.7.0` the first Play-Console-ready release (bundle number `10`), with its full material under [`docs/play-store/`](docs/play-store/).

| Item | Status |
|---|---|
| Version | `3.8.0` with `versionCode` **13** — no change to the existing data format or the base encryption |
| Key envelope (WS-A) | `keyEnvelope.ts`: the database key is wrapped under a key derived from the `PIN` plus a device key — **opt-in**, the flag is off by default, and the original keys never change, so a rollback stays possible |
| No cable transfer (WS-B) | `plugins/withDataExtractionRules.js`: all five domains are explicitly excluded from `<cloud-backup>` and `<device-transfer>` — zero data copied or transferred, with `allowBackup=false` still the first barrier |
| Atomic backup (WS-C) | `safAtomicWriter.ts`: `.tmp` → verify-after-write → atomic rename → trim only after success; `nudgePolicy` is a pure deterministic function with a 3 → 7 → 14-day backoff |
| Cache and search (WS-D) | Memory-only LRU cache (5000 records / ~8 MB) flushed synchronously on lock, plus a pure Arabic normaliser and an inverted index with binary prefix search |
| Exchange rates (WS-E) | Median consensus over ≥ 2 sources, `BigInt`-only arithmetic, last-valid-price fallback that never invents a rate, and a ×100/×1000 reform guard that requires explicit user confirmation |
| Statistical assistant (WS-F) | Six deterministic analyses (flow, categories, burn and Runway, recurring, `μ + 3σ` anomalies, budgets) — offline, with no upload and no external service |
| Store listing copy | Arabic as the default language and English as the second, under [`docs/play-store/`](docs/play-store/) |
| Data-safety answers | “Nothing collected, nothing shared, no account”, as a CSV that matches the Play Console form |
| Public site | **[https://qusaykhadour.github.io/mahfazati/](https://qusaykhadour.github.io/mahfazati/)** — privacy policy, data deletion and the recovery guide |
| What this release does not do | no new permission, no new network scope, no data collection, and no touch on the frozen files (`crypt.ts`, `pin-crypto.ts`, `sqlite-crypto.ts`) |

</details>

### 🏛️ Architecture and storage — encrypted SQLite (3.5.0)

<details>
<summary><b>How the store became encrypted SQLite instead of one JSON blob</b></summary>

<br/>

Since **3.5.0** (`versionCode` 8) the store is no longer one JSON blob in `AsyncStorage`; it is an **encrypted `SQLite` database** inside the private app sandbox:

| Item | Decision |
|---|---|
| Engine | **standard `expo-sqlite`** — no SQLCipher and no additional native database library |
| Journal | `PRAGMA journal_mode = WAL`, with foreign keys enabled on every connection |
| Encryption | **column-level**: `AES-256-CTR` + `HMAC-SHA256` for every sensitive value (amount, name, note) |
| Tamper protection | a `row_mac` per row, verified before any value is returned |
| Keys | `mahfazati.profile.<spaceId>.sqlite.enc.v1`, `.mac.v1` and `.keyid.v1` in `SecureStore` — never exported, never written inside the file |
| Disclosed trade-off | `amount_sort_minor` keeps a sortable numeric value protected by `row_mac` (edits are detected and rejected) |
| Migration | one atomic transaction, `BigInt` balance verification, and the legacy JSON kept **read-only** in 3.5.0 |
| Bundle | `arm64-v8a` alongside the other ABIs, compatible with 16 KB memory pages (CI verifies the built artifact) |

Screens never know the engine: the new layer sits **under** Repository interfaces, and every amount stays an **integer in minor units** with no floating-point balance math. Full detail in [`SECURITY.md`](SECURITY.md) sections 11 and 12, and in [`docs/08-sqlite-architecture.md`](docs/08-sqlite-architecture.md).

</details>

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

Every push to `main` produces a **test APK** (debug-signed, screenshots allowed) in the Actions tab. The Play Store `.aab` is built and uploaded **only when the `ANDROID_KEYSTORE_BASE64` signing secret exists** — a store bundle is never shipped debug-signed; without the secret the step is skipped with a warning, not a failure. Release signing is applied when these repository secrets exist:

| Secret | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | `base64 -w0 signing/mahfazati.keystore` |
| `ANDROID_STORE_PASSWORD` | keystore password |
| `ANDROID_KEY_ALIAS` | key alias |
| `ANDROID_KEY_PASSWORD` | key password |

Without them the test APK stays debug-signed (testing only) and the store AAB step is skipped instead of uploading an unsigned bundle. R8 minification and resource shrinking are enabled in release, so `mapping.txt` is uploaded as the `mahfazati-r8-mapping` artifact for Play Console deobfuscation.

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
| [`docs/09-recovery-key.md`](docs/09-recovery-key.md) | Frozen `v3.9.0` spec of the printed **Emergency Recovery Key** (Base32 Crockford · 8 groups × 5 characters · an independent `MFZREC01` Recovery Slot) — implemented in [`src/security/recovery/`](src/security/recovery/) |
| [`docs/play-store/`](docs/play-store/) | Google Play package: bilingual listing copy, data-safety CSV, reviewer appeal template |
| [`docs/index.html`](docs/index.html) | Official GitHub Pages site (privacy policy, data deletion and recovery guide, Arabic) |

</details>

### 🔒 Privacy & Security

- **No collection, no sharing, no tracking** — there is no server and no analytics SDK in the app.
- **3.9.0 (`versionCode` 15)**: the **Emergency Recovery Key** — the printed key is a **physical secret on paper** that is never sent, never stored as an image and never scanned by `QR`, and the `MFZREC01` recovery slot lives **on the device alone** (`PBKDF2-HMAC-SHA256` at 100,000 rounds → `HKDF-SHA256` → `AES-256-CTR` + `HMAC-SHA256`). The slot is **independent of `K_dev`**, so it opens on a replacement phone, and provisioning, rotation and revocation sit behind a **PIN-only gate** with no biometrics — no camera, no new permission, no new network scope, no data collection.

<details>
<summary><b>Security history 3.5.0 ← 3.8.1 (for the record)</b></summary>

<br/>

- **3.5.0 (`versionCode` 8)**: the store is an encrypted `SQLite` database on **standard `expo-sqlite`** (`WAL` journaling, **column-level** `AES-256-CTR` + `HMAC-SHA256` plus a per-row MAC, **no SQLCipher**); the keys live in `SecureStore` and **never leave the device**, and the database file stays in the private app sandbox with no cloud sync and no server.
- **3.6.0 (`versionCode` 9)**: the **Royal Emerald** identity and a tablet layout (Navigation Rail, then Master-Detail), plus **four launcher shortcuts** (expense · income · transfer · search) that do nothing more than open an in-app screen through a `mahfazati://` deep link: **no amount in the link, no note, no save command, no extra permission**, and **LockGate** still stands in front of every screen — the pending destination is kept in memory only and consumed once, after a successful unlock. No new network scope and no data collection.
- **3.7.0 (`versionCode` 10)**: a store-only release — the Play Console package (`docs/play-store/`) and the version bump, with **no code change**, no new permission, no new network scope and no data collection.
- **3.7.1 (`versionCode` 11)**: a visual and layout release only — a new light palette beside the dark one, one `BrandLogo` across every screen, a language chooser shown **once on the very first launch** (stored in settings and never shown again), and `RTL/LTR` forced in code on every screen and modal. No new permission, no new network scope, no data collection, no change to encryption or storage.
- **3.7.2 (`versionCode` 12)**: a root-cause release — **the app lock is PIN-based and does not require a biometric sensor on the device** (the fingerprint/face row appears only when the hardware exists and is enrolled), the entry countdown screen is gone (one user enters instantly), the language chooser is persisted once per installation, and the default account/category names are translated at display time without touching any name the user edited. No new permission, no new network scope, no data collection, and no change to the storage format or the encryption.
- **3.8.0 (`versionCode` 13)**: the capabilities release — an **optional two-factor key envelope** for the database key (`PIN` + a device key, off by default behind `keyEnvelopeV1`; the original keys are never replaced), **data-extraction rules** (`plugins/withDataExtractionRules.js`) that exclude all five domains from cloud backup and device transfer on Android 12+, an **atomic SAF backup** writer with a deterministic local nudge, a **memory-only session cache** flushed synchronously on lock plus a **normalised Arabic search** over an inverted index, a **multi-source rate orchestrator** with median consensus and a reform guard that never applies automatically, and a **100% offline statistical assistant** (no network, no upload, no external service). No new permission, no new network scope, no data collection, and no touch on the frozen files.
- **3.8.1 (`versionCode` 14)**: a hardening and proof release — a balance card with the **emergency-gold** identity in **light mode only** (a `#EBF3EF → #E3ECE6 → #F7F1E1` gradient, a `#C9A449` border and **AAA** WCAG contrast) with the dark `Royal Emerald` mode **unchanged**, `1280×800` tablet fixes (keyboard-avoiding forms, gesture-bar-safe padding around the backup/restore buttons), a **48dp** minimum for `Chip` and `Segmented` touch targets, and the frozen `docs/09-recovery-key.md` spec (the Emergency Recovery Key for `3.9.0` — documentation only, no code). No new permission, no new network scope, no data collection, and no touch on the frozen files. **The cloud QA pass did not complete**: four Arabic personas ran on emulators and only one complete report landed, the four English personas never started because the free provider returned `unrecognized_model`, and the audited package was `3.8.0`, not this release.

</details>

- **Everything is encrypted before it touches disk** with AES-256 (CTR + HMAC-SHA256 authentication), keyed from the Android Keystore.
- **Dual lock**: a 4–6 digit PIN whose hash alone lives in SecureStore (`PBKDF2-HMAC-SHA256`, **100,000 rounds**) — **set and used on any device, with no biometric requirement** — plus **optional** fingerprint/face as a second layer, and an **escalating lockout** (30 s → 2 min → 10 min after 5 failures).
- **`.mfz` backups are encrypted with a passphrase separate from the PIN** — one file per user (`formatVersion: 2`, `kdfIterations: 150000`), readable header, AES-256-CTR + HMAC-SHA256 payload, no server and no key recovery; 3.2.x / 3.3.0 files with 12000 iterations still restore.
- **Export guard**: a PDF or CSV carrying real figures while hidden-amounts mode is on requires **PIN or biometric proof** first, with the amounts masked in the preview; the guard and the privacy overlay run **on-device only**.
- **No broad storage access**: `MANAGE_EXTERNAL_STORAGE` is absent from the app entirely; the Mahfazati folder works through SAF only (no manifest permission), and the legacy storage permissions are removed at build time.
- **Networking is optional and narrow**: exactly two scopes — reading the market rates you asked for (2 MB cap, `Content-Type` check, anomalous-jump rejection, last-valid-price fallback) and an optional update check over `api.github.com` that can be disabled and **never downloads or installs an APK**. You can also enter rates manually and skip the network entirely.
- **Optional device-compatibility key mode** for ROMs that lose Keystore access after a restart, shipped with an explicit warning that it is weaker than the Keystore.
- **Blocked permissions**: camera · microphone · external storage · overlay windows — not present in the app, and optional hardware is declared `required="false"` so tablets are not excluded.
- **Android cloud backup is disabled** (`allowBackup=false`).
- Read the full **[Privacy Policy](PRIVACY_POLICY.md)** and **[Security Policy](SECURITY.md)**.

</div>

---

<div align="center">

<img src="assets/icon.png" alt="Mahfazati" width="64" height="64" />

<br/><b>Mahfazati · محفظتي</b> — Data stays on your device. Always.

<br/>Proprietary · All Rights Reserved · Built with React Native 0.88 + Expo SDK 58

</div>
