<div align="center">

<a href="https://qusaykhadour.github.io/mahfazati/demo.html">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/banners/hero-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/banners/hero-light.svg">
  <img src="assets/banners/hero-light.svg" alt="Mahfazati · محفظتي — Your finances. Your device. Offline first, encrypted locally." width="100%">
</picture>
</a>

# محفظتي · Mahfazati

**الحبر واليشم · Ink & Jade**
Offline-first personal finance for Android · Local AES-256 encryption

### [الموقع الرسمي والمعاينة الكاملة · Official Website](https://qusaykhadour.github.io/mahfazati)

**[جرّب محفظتي الآن](https://qusaykhadour.github.io/mahfazati/demo.html?lang=ar) · [Try the live demo](https://qusaykhadour.github.io/mahfazati/demo.html?lang=en)**

تجوّل في محفظة تجريبية قبل التنزيل. لا تحتاج إلى تسجيل أو بيانات مالية حقيقية.

Explore a sample wallet in your browser. No sign-up or installation.

[الرئيسية](https://qusaykhadour.github.io/mahfazati/demo.html?lang=ar&screen=home) · [الحركات](https://qusaykhadour.github.io/mahfazati/demo.html?lang=ar&screen=tx) · [الحسابات](https://qusaykhadour.github.io/mahfazati/demo.html?lang=ar&screen=accounts) · [الديون](https://qusaykhadour.github.io/mahfazati/demo.html?lang=ar&screen=debts) · [التقارير](https://qusaykhadour.github.io/mahfazati/demo.html?lang=ar&screen=reports)

![v4.3.1](https://img.shields.io/badge/Version-v4.3.1-09675E?style=flat-square)
![AES-256 Offline-First](https://img.shields.io/badge/AES--256-Offline--First-115e59?style=flat-square)
![Tests](https://img.shields.io/badge/Tests-1%2C724_passed-09675E?style=flat-square)
![Build 28](https://img.shields.io/badge/Android-Build_27-103843?style=flat-square)
![Zero Trackers](https://img.shields.io/badge/Zero-Trackers-0f766e?style=flat-square)
![Android 16KB Ready](https://img.shields.io/badge/Android-16KB_Ready-103843?style=flat-square)
[![Proprietary](https://img.shields.io/badge/License-Proprietary-334155?style=flat-square)](LICENSE)

[العربية](#arabic) · [English](#english) · [الموقع الرسمي / Website](https://qusaykhadour.github.io/mahfazati/) · [تنزيل / Download](https://github.com/qusaykhadour/mahfazati/releases/tag/v4.3.1)

</div>

---

<a id="arabic"></a>
<div dir="rtl">

## إدارة مالية شخصية، بخصوصية محلية

**محفظتي** تطبيق أندرويد لتنظيم الحسابات والحركات والديون والادخار والموازنات، يعمل دون إنترنت ويحفظ بياناتك مشفّرة على جهازك. لا حساب على خادم، ولا إعلانات، ولا أدوات تتبّع. يدعم العربية والإنجليزية والهاتف والتابلت، وخمس عملات: الليرة السورية والتركية والدولار واليورو واليوان.

**الإصدار 4.3.1 · versionCode 28.** [ملاحظات الإصدار وسجل الإصدارات السابقة](CHANGELOG.md).

### التنزيل والبدء

[تنزيل حزمة أندرويد ٤.٣.١](https://github.com/qusaykhadour/mahfazati/releases/download/v4.3.1/mahfazati-4.3.1.apk) · [جميع ملفات الإصدار](https://github.com/qusaykhadour/mahfazati/releases/tag/v4.3.1)

يعمل الرابط المباشر عند نشر ملف `mahfazati-4.3.1.apk` ضمن [إصدارات المشروع](https://github.com/qusaykhadour/mahfazati/releases).

> **خصوصية التجربة** — استخدم بيانات وهمية فقط. تعود المحفظة التجريبية إلى حالتها الأولى عند إعادة تحميل الصفحة. النسخ والتشفير والبصمة محاكاة للواجهة.

1. نزّل الحزمة من المستودع الرسمي وثبّتها على أندرويد ٧ أو أحدث.
2. أنشئ حسابك الأول، ثم اضبط رمز الدخول إن رغبت.
3. احفظ نسخة احتياطية مشفّرة ومفتاح الطوارئ في مكان آمن خارج الهاتف.

حزمة المتجر متاحة في صفحة الإصدار أيضاً، لكنها ليست ملف تثبيت مباشر. تشير شارة **Android 16KB Ready** إلى تهيئة توافق صفحات الذاكرة الموثّقة؛ لا تعني اعتماداً من متجر أو ضماناً لكل جهاز.

### ما الذي يقدّمه الإصدار 4.3.1؟

| المجال | ما تغيّر في ٤.٣.١ | الأثر |
|---|---|---|
| البصمة | قراءة مستوى أندرويد الرقمي بدقة وتمييز بصمة الإصبع من بصمة الوجه | تعرض شاشة القفل الوسيلة الصحيحة وتطلب المستوى الضعيف لبصمة الوجه الضعيفة مع بقاء رمز التطبيق احتياطياً وحده |
| تفضيل الفتح الحيوي | اختيار تلقائي أو بصمة إصبع أو بصمة وجه داخل بطاقة الأمان | يُطبَّق فقط عند تفعيل رمز الدخول والفتح الحيوي، والوسائل غير المسجلة تظهر معطّلة |
| مغلّف المفاتيح | إزالة رمز الدخول تفكّ `S3_COMMITTED` أولاً، وفشل إعادة التغليف بعد تغيير الرمز يعرض زر إعادة المحاولة فوراً | لا يُحذف الرمز قبل استعادة المفاتيح، ولا يبقى رمز جديد بلا مغلّف متزامن |
| النسخ والـCI | مهلة النسخ السريع 45 ثانية، وكسر الاستيراد الدائري، وفحص `zipalign -c -P 16 -v 4` لكل ملف APK مبني | انتظار أطول على الأجهزة البطيئة وتحقق آلي من محاذاة صفحات 16KB |
| الحقول | يتحرك الحقل مع عنوانه عند التركيز | يمكنك مراجعة اسم الحقل وأنت تكتب |
| الحفظ | تبقى أزرار الإجراء فوق لوحة المفاتيح | يستجيب الزر من الضغطة الأولى |
| التوقيع | تفعيل مخططات V1 وV2 وV3 صراحةً في بناء الإصدار | تحسين توافق التثبيت مع أجهزة أندرويد ومنها HyperOS |
| التحقق قبل النشر | فحص وجود `META-INF/MANIFEST.MF` وتوقيع V1 وV2 قبل نشر الإصدار | لا يُنشر ملف موقّع بـV2 وحده |
| الدفتر | حسابات وحركات المستخدم في عرض واحد | تبقى السجلات السابقة محفوظة دون مبدّل مساحات |
| الرصيد | اختيار عملتين مختلفتين وتحديث الأسعار من البطاقة | يُحفظ الاختيار دون تغيير عملة الحساب |
| التحويل | إدخال السعر الفعلي أو الصافي المستلم | يُسجّل الفرق بعملة الوجهة دون خصم ثانٍ |
| القفل | مفتاح للرمز وآخر للبصمة أو الوجه | العودة للرمز عند الإلغاء أو بعد ثلاثة إخفاقات |
| الحفظ | إزالة اقتطاع السجل عند إعادة التحميل | تنبيه وإعادة محاولة عند تعذّر الحفظ |
| الاتصال | تثبيت مفاتيح شهادات مصدر الأسعار على أندرويد | لا يتغير آخر سعر صالح عند فشل الاتصال |
| اشتقاق الرمز | حساب الرمز في مهمة أصلية خارج خيط الواجهة | لا تتجمّد الواجهة أثناء التحقق، ويبقى المحرك المفسح بديلاً عند غياب الوحدة |
| قيود التحويل | قيدان مستقلان لفرق التصريف والعمولة ضمن مجموعة التحويل | وسم `affectsBalance: false` يمنع الخصم المزدوج ويحفظ اتساق التراجع والدمج |
| التابلت والواجهة | توسيع الشريط الجانبي الإنجليزي وتنبيه الويب وحصر تظليل بطاقة الحسابات | مساحة أوسع للتسميات، وتنبيه حفظ واضح، وتحديد نظيف داخل حدود البطاقة |


### اختر طريقة التجربة

| جرّب | ما يمكنك استكشافه |
| --- | --- |
| [هاتف بالمظهر الداكن](https://qusaykhadour.github.io/mahfazati/demo.html?lang=ar&theme=dark&screen=accounts) | تنقّل بين الحسابات وجرّب إخفاء المبالغ. |
| [تابلت عمودي](https://qusaykhadour.github.io/mahfazati/demo.html?lang=ar&device=portrait&screen=reports) | راجع توزيعات المصروف واتجاه الإنفاق. |
| [تابلت أفقي](https://qusaykhadour.github.io/mahfazati/demo.html?lang=ar&device=landscape&screen=tx) | اختر حركة من القائمة واقرأ تفاصيلها بجانبها. |

من شريط المعاينة يمكنك تبديل اللغة والمظهر وحالة البيانات. [نزّل ملف التجربة للعمل دون اتصال](https://raw.githubusercontent.com/qusaykhadour/mahfazati/main/docs/demo.html) واحفظه بامتداد الصفحة الأصلي.

### ضوابط الأمان في الإصدار ٤.٣.١

نتيجة الاختبارات للإصدار ٤.٣.١: **١٬٧٤٣ اختبارًا** في ١٠٤ مجموعة، وتُخطّيت ٤ اختبارات. شمل التحقق محاكاة دمج ٥٠٬٠٠٢ حركة في الذاكرة مع مطابقة المبالغ وربط حسابات التحويل.

| الضابط | الممارسة المصرفية | التطبيق في محفظتي ٤.٣.١ |
|---|---|---|
| **سلامة الحزمة** | التحقق من التوقيع قبل التثبيت | تُفحص الحزمة المبنية بحثاً عن `META-INF/MANIFEST.MF` ونتيجة `apksigner` لمخططي V1 وV2 قبل الرفع. |
| **توافق صفحات 16KB** | التحقق من الحزم قبل الرفع | يفحص CI كل ملف `APK` مبني بالأمر `zipalign -c -P 16 -v 4` إضافة إلى مقاطع `LOAD` للمكتبات الأصلية. |
| **ضبط الجلسة** | إعادة التحقق بعد مغادرة التطبيق | تُصفّر حالة الفتح عند الانتقال إلى الخلفية إذا كان القفل مفعّلًا. |
| **عزل المستخدمين** | فحص ملكية البيانات | تُفحص ملكية المساحة قبل قراءة اللقطة أو كتابتها لحساب المستخدم الحالي. |
| **حماية الاسترجاع** | تفويض لكل عملية حساسة | بعد التحقق من رمز الدخول، يُستهلك التفويض مرة واحدة للعملية والمساحة المحدّدتين. |
| **اشتقاق الرمز** | إبعاد العمل الحسابي الثقيل عن خيط الواجهة | يُشتق رمز الدخول في مهمة أصلية على أندرويد، ويبقى المحرك المفسح بديلاً عند غياب الوحدة. |
| **سرّية السجلات** | تشفير حمولة الدفتر والتحقق من سلامتها | تُحمى حمولة الدفتر بواسطة AES-256-CTR وHMAC-SHA256. يتوقف الحفظ عند فشل التشفير. |
| **روابط التحديث** | تقييد وجهة التصفح | يُفتح الرابط الآمن ضمن النطاقات المسموحة فقط. عند الرفض يُفتح سجل الإصدارات الرسمي. |
| **أسعار الصرف** | التحقق من مصدر السعر | يُرفض الرد إذا انتقل إلى نطاق خارجي، ويبقى آخر سعر صالح متاحًا دون اتصال. |

مقارنة وظيفية مع ممارسات الحماية المصرفية. محفظتي أداة لإدارة السجلات الشخصية ولا تنفّذ تحويلات مصرفية. لا تعني المقارنة اعتمادًا مصرفيًا.

### الأمان وحدوده

- **الدفتر الحي:** المسار `store.tsx` → `storage.ts` يحفظ حمولة مشفّرة في `AsyncStorage` بواسطة AES-256-CTR وHMAC-SHA256. أما `expo-sqlite` وWAL وتشفير الحقول فهي بنية تهيئة ومخطط وهجرات ونواة المغلف؛ ليست الدفتر الحي. لا نستخدم SQLCipher، ووجود المخطط لا يثبت ترحيل سجلات الواجهة.
- **حماية المفاتيح:** تخزين مدعوم بـAndroid Keystore. رمز الدخول مستقل عن البصمة الاختيارية؛ التشفير يفشل مغلقاً ولا يتحول إلى نص صريح.
- **نسخ احتياطية:** حاوية مشفّرة تُشفَّر افتراضياً برمز `PIN` التطبيق (بعد التحقق منه فعلياً عبر `verifyPin`) مع خيار عبارة مرور مستقلة؛ تغيير الرمز لاحقاً لا يعيد تشفير النسخ القديمة فاحتفظ بالرمز السابق أو أنشئ نسخة جديدة. ملفات التقارير PDF وCSV صريحة، وتصبح حمايتها مسؤوليتك بعد تصديرها. الحد الأقصى لتصدير الحركات المحددة هو 300 حركة.
- **مفتاح الطوارئ:** ٤٠ محرفاً مع تدقيق إدخال، يُعرض لتكتبه وتحفظه. ليس نسخة احتياطية لدفترك، ولا يملك المطوّر مفتاحاً رئيسياً لاستعادته.
- **اتصال محدود:** قراءة أسعار عامة من sp-today.com وفحص إصدارات اختياري من api.github.com يمكن تعطيله. لا بيانات مالية في هذه الطلبات، ولا تنزيل أو تثبيت آلي للحزم.
- **حدود الحماية:** الأمان يعتمد أيضاً على نظام الجهاز وعبارة المرور وحفظ النسخة. المخطط التالي شرح للطبقات، وليس شهادة تدقيق مستقلة أو ادّعاء حصانة مطلقة.

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/banners/architecture-ar-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/banners/architecture-ar-light.svg">
  <img src="assets/banners/architecture-ar-light.svg" width="100%" alt="الدفتر الحي حمولة مشفّرة في AsyncStorage عبر store.tsx وstorage.ts. حلقة مفاتيح SQLite والاسترداد فرع مستقل عن حمولة الدفتر.">
</picture>

<div dir="rtl">

### الاستخدام والوثائق

تصدير التقارير يمر بمعاينة قبل المشاركة. اختصارات المشغّل الأربعة — مصروف ودخل وتحويل وبحث — تفتح الشاشة فقط، بلا مبلغ جاهز ولا حفظ تلقائي، وتبقى بوابة القفل أمامها. الوصول إلى ملفاتك عبر منتقي النظام فقط، ونسخ أندرويد السحابية معطّلة.

| المرجع | ما يوضّحه |
|---|---|
| [سياسة الخصوصية](PRIVACY_POLICY.md) | ما يبقى محلياً وحدود الاتصال الاختياري |
| [سياسة الأمان](SECURITY.md) | التشفير والنسخ والاسترداد والإبلاغ الخاص عن الثغرات |
| [البنية الحالية](docs/01-architecture.md) | فصل الواجهة والبيانات وطبقات الأمان |
| [دليل الوثائق](docs/README.md) | مراجع المشروع وقراراته |
| [خارطة الإصدارات وصمود البيانات](ROADMAP.md) | نتائج المراجعة وخطة حماية الدفاتر الكبيرة واختبارات الاستعادة المقترحة |
| [سجل التغييرات](CHANGELOG.md) | تفاصيل الإصدار الحالي وأرشيف الإصدارات السابقة |

للأعطال العامة: [قضايا المستودع](https://github.com/qusaykhadour/mahfazati/issues)، دون إرفاق بياناتك المالية أو مفاتيحك. للثغرات: اتبع مسار الإبلاغ الخاص في سياسة الأمان.

### الملكية

التطبيق والشيفرة والوثائق والرسوم ملكية حصرية. إتاحة المستودع للقراءة لا تمنح حق النسخ أو إعادة التوزيع أو التعديل. راجع [الرخصة الحصرية](LICENSE).

</div>

---

<a id="english"></a>

## Personal finance. Private by design.

**Mahfazati** is an offline-first Android app for accounts, transactions, debts, savings and budgets. Financial data stays encrypted on your device. No server account, advertising or trackers. Arabic and English, phones and tablets, and five currencies: SYP, TRY, USD, EUR and CNY.

**Version 4.3.1 · versionCode 28.** [Release notes and historical changelog](CHANGELOG.md).

### Download and get started

[Live Interactive Demo](https://qusaykhadour.github.io/mahfazati/demo.html?lang=en) · [Download the v4.3.1 APK](https://github.com/qusaykhadour/mahfazati/releases/download/v4.3.1/mahfazati-4.3.1.apk) · [All release assets](https://github.com/qusaykhadour/mahfazati/releases/tag/v4.3.1)

The direct link works once `mahfazati-4.3.1.apk` is published under [Releases](https://github.com/qusaykhadour/mahfazati/releases).

> **Demo privacy** — Use fictional data only. Reload to reset the sample wallet. Backups, encryption and biometrics are simulated.

1. Install the official APK on Android 7 or newer.
2. Create your first account and set an app PIN if desired.
3. Keep an encrypted backup and your Emergency Recovery Key somewhere safe outside the phone.

The release also contains the store bundle; it is not a directly installable APK. The **Android 16KB Ready** badge describes the documented page-size compatibility configuration, not store certification or a promise for every device.

### What is in 4.3.1?

| Area | What changed in 4.3.1 | Impact |
|---|---|---|
| Biometrics | Read Android’s numeric security level and distinguish fingerprint from face | The lock shows the real modality and requests the weak class for weak face unlock while the app PIN remains the only fallback |
| Biometric preference | Choose automatic, fingerprint or face inside the security card | Applied only when PIN lock and biometric unlock are both enabled; unenrolled methods are visibly disabled |
| Key envelope | PIN removal unwraps `S3_COMMITTED` first, and a failed re-wrap after a PIN change shows an immediate retry | The PIN is not cleared before keys are restored, and a new PIN is never left with an out-of-sync envelope |
| Backups & CI | A 45-second fast-backup timeout, a broken circular import and `zipalign -c -P 16 -v 4` on every built APK | Longer grace on slow devices and automated 16 KB page-alignment verification |
| Fields | Scroll the label and input together | Keep the field name in view as you type |
| Actions | Keep the active form’s controls above the keyboard | Save on the first tap |
| Signing | Explicitly enable V1, V2 and V3 schemes in the release build | Improved installer compatibility for Android devices including HyperOS |
| Pre-release verification | Check `META-INF/MANIFEST.MF` and V1/V2 signatures before publishing a release | A V2-only APK can no longer ship |
| Ledger | Accounts and activity in one view per user | Original records are retained |
| Balance | Two distinct display currencies and an in-card refresh | Saved independently of account currencies |
| Transfers | Enter the rate or the net amount received | The destination variance is recorded without a second debit |
| Lock | Separate PIN and biometric switches | PIN fallback on cancellation or after three failed prompts |
| Storage | No history cut-off on reload | Visible save failure with retry |
| Network | Android certificate key pins for the rate provider | Last valid rates survive connection failures |
| PIN derivation | Derive the PIN in a native background task | The UI thread stays responsive, with the software engine as fallback |
| Transfer entries | Separate FX spread and commission entries in one transfer group | `affectsBalance: false` prevents double debits and keeps undo and merge consistent |
| Tablet & UI | Wider English tablet rail, web alert and contained account-card highlight | More room for labels, a visible save alert and selection clipped to the card |


### Explore the wallet

[Home](https://qusaykhadour.github.io/mahfazati/demo.html?lang=en&screen=home) · [Transactions](https://qusaykhadour.github.io/mahfazati/demo.html?lang=en&screen=tx) · [Accounts](https://qusaykhadour.github.io/mahfazati/demo.html?lang=en&screen=accounts) · [Debts](https://qusaykhadour.github.io/mahfazati/demo.html?lang=en&screen=debts) · [Reports](https://qusaykhadour.github.io/mahfazati/demo.html?lang=en&screen=reports)

| Start with | What to try |
| --- | --- |
| [Dark mode on a phone](https://qusaykhadour.github.io/mahfazati/demo.html?lang=en&theme=dark&screen=accounts) | Switch accounts and hide balances. |
| [Portrait tablet](https://qusaykhadour.github.io/mahfazati/demo.html?lang=en&device=portrait&screen=reports) | Inspect spending categories and trends. |
| [Landscape tablet](https://qusaykhadour.github.io/mahfazati/demo.html?lang=en&device=landscape&screen=tx) | Open transaction details alongside the list. |

Use the toolbar to change language, appearance or sample data. [Save the standalone demo](https://raw.githubusercontent.com/qusaykhadour/mahfazati/main/docs/demo.html) as an HTML file for offline use.

### Security controls in v4.3.1

Test result for 4.3.1: **1,743 tests passed** across 104 suites, with 4 tests skipped. A separate in-memory simulation merged 50,002 transactions and checked totals and transfer endpoints.

| Control | Banking practice | Mahfazati v4.3.1 |
|---|---|---|
| **Package integrity** | Verify signatures before installation | The built package is checked for `META-INF/MANIFEST.MF` and V1/V2 `apksigner` results before upload. |
| **16 KB page alignment** | Verify packages before upload | CI runs `zipalign -c -P 16 -v 4` on every built `APK`, alongside the native-library `LOAD` segment check. |
| **Session control** | Recheck access after backgrounding | With the lock enabled, backgrounding clears the unlocked state. |
| **User isolation** | Verify ownership | Snapshot reads and writes check that the current user owns the space. |
| **Recovery** | Authorize each sensitive action | PIN verification grants one use for a specific action and space. |
| **PIN derivation** | Keep expensive key derivation off the UI thread | Android derives the PIN in a native task; the software engine remains available. |
| **Data at rest** | Encrypt and authenticate the ledger payload | AES-256-CTR and HMAC-SHA256 protect the ledger payload. An encryption failure blocks the write. |
| **Update links** | Restrict destinations | Only allowed HTTPS hosts can open. Rejected links lead to the official releases page. |
| **Exchange rates** | Check the response origin | Responses redirected off the approved origin are rejected. The last valid rates remain available offline. |

This comparison describes common banking controls. Mahfazati records personal finances and does not move funds or claim banking certification.

### Security and its boundaries

- **Live ledger:** `store.tsx` → `storage.ts` persists an encrypted payload in `AsyncStorage` with AES-256-CTR and HMAC-SHA256. Standard `expo-sqlite`, WAL and field-level encryption belong to initialization/schema, migrations and key-envelope infrastructure; SQLite is not the live ledger. No SQLCipher. A schema file alone does not prove migration of UI records.
- **Key protection:** Keystore-backed storage; PIN and optional biometrics are independent. Encryption fails closed instead of writing plaintext.
- **Backups:** encrypted containers default to the **app PIN** (verified with `verifyPin` before encryption), with an optional independent backup passphrase; changing the PIN does not re-encrypt old backups, so keep the previous PIN or create a new backup. PDF and CSV reports are plaintext; protect them after export. Selected-movement exports are capped at 300 movements.
- **Emergency recovery:** a 40-character printed secret with input checks. It is not a backup of your ledger; the developer holds no master key.
- **Two network scopes:** public rates from sp-today.com and an optional, disableable update check through api.github.com. No financial data is sent. Updates open in the browser, with no automatic download or installation.
- **Honest limits:** protection also depends on the device OS, passphrase and backup custody. The architecture diagram explains boundaries; it is not independent certification or an absolute security guarantee.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/banners/architecture-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/banners/architecture-light.svg">
  <img src="assets/banners/architecture-light.svg" width="100%" alt="v4.3.1 storage: store.tsx and storage.ts persist the live encrypted AsyncStorage payload; SQLite KeyRing and MFZREC01 recovery form a separate branch.">
</picture>

### Everyday use and documentation

Reports are previewed before sharing. The four launcher shortcuts — expense, income, transfer and search — only open a screen: no amount payload, no auto-save, and LockGate still protects entry. External files use the system picker; Android cloud backup is disabled.

| Reference | Purpose |
|---|---|
| [Privacy Policy](PRIVACY_POLICY.md) | On-device data and optional network access |
| [Security Policy](SECURITY.md) | Encryption, backups, recovery and private vulnerability reporting |
| [Architecture](docs/01-architecture.md) | UI, data and security boundaries |
| [Documentation guide](docs/README.md) | Project references and decisions |
| [Roadmap and data durability](ROADMAP.md) | Review findings, planned releases, and proposed large-ledger recovery tests |
| [Changelog](CHANGELOG.md) | Current release details and previous releases |

Report general bugs through [GitHub Issues](https://github.com/qusaykhadour/mahfazati/issues) without financial data or recovery secrets. Use the private reporting route in the Security Policy for vulnerabilities.

### Ownership

The app, source, documentation and graphics are **Proprietary**. Public readability grants no right to copy, redistribute or modify them. See the [exclusive proprietary license](LICENSE).

---

<div align="center">

**Copyright © 2026 Qusay Khadour. All Rights Reserved.**

Proprietary · [License](LICENSE) · [Release page](https://github.com/qusaykhadour/mahfazati/releases/tag/v4.3.1)

</div>
