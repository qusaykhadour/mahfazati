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

![v4.6.4](https://img.shields.io/badge/Version-v4.6.4-09675E?style=flat-square)
![AES-256 Offline-First](https://img.shields.io/badge/AES--256-Offline--First-115e59?style=flat-square)
![Tests](https://img.shields.io/badge/Tests-1%2C963_passed-09675E?style=flat-square)
![Build 37](https://img.shields.io/badge/Android-Build_37-103843?style=flat-square)
![Zero Trackers](https://img.shields.io/badge/Zero-Trackers-0f766e?style=flat-square)
![Android 16KB check](https://img.shields.io/badge/Android-16KB_Check-103843?style=flat-square)
[![Proprietary](https://img.shields.io/badge/License-Proprietary-334155?style=flat-square)](LICENSE)

[العربية](#arabic) · [English](#english) · [الموقع الرسمي / Website](https://qusaykhadour.github.io/mahfazati/) · [تنزيل / Download](https://github.com/qusaykhadour/mahfazati/releases)

</div>

---

<a id="arabic"></a>
<div dir="rtl">

## إدارة مالية شخصية، بخصوصية محلية

**محفظتي** تطبيق أندرويد لتنظيم الحسابات والحركات والديون والادخار والموازنات، يعمل دون إنترنت ويحفظ بياناتك مشفّرة على جهازك. لا حساب على خادم، ولا إعلانات، ولا أدوات تتبّع. يدعم العربية والإنجليزية والهاتف والتابلت، وخمس عملات: الليرة السورية والتركية والدولار واليورو واليوان.

**مرشّح للإصدار 4.6.4 · versionCode 37.** [ملاحظات الإصدار وسجل الإصدارات السابقة](CHANGELOG.md).

### التنزيل والبدء

[أحدث إصدار منشور لأندرويد](https://github.com/qusaykhadour/mahfazati/releases/latest) · [جميع ملفات الإصدار](https://github.com/qusaykhadour/mahfazati/releases)

آخر تحديث 25 ديسمبر 2026.

> **خصوصية التجربة** — استخدم بيانات وهمية فقط. تعود المحفظة التجريبية إلى حالتها الأولى عند إعادة تحميل الصفحة. النسخ والتشفير والبصمة محاكاة للواجهة.

1. نزّل الحزمة من المستودع الرسمي وثبّتها على أندرويد ٧ أو أحدث.
2. أنشئ حسابك الأول، ثم اضبط رمز الدخول إن رغبت.
3. احفظ نسخة احتياطية مشفّرة ومفتاح الطوارئ في مكان آمن خارج الهاتف.

تتعلق شارة **Android 16KB Check** بفحوص محاذاة الحزمة في مسار البناء. يتطلب تأكيد توافق النسخة المرشّحة فحص الحزمة الموقّعة.

### جديد في الإصدار 4.6.4

إصدار «ثبات الاختبارات وبوابات الجودة»: يحافظ على فيزياء الحركة الحريرية ويغلق فجوات ضمان الجودة — تشغيل `lint` و`check:headers` في CI، تثبيت مهلات الاختبارات الثقيلة وتنظيف المؤقّتات، وربط شاشة البداية بتقليل الحركة مع تدرّج «الحبر واليشم»، وتحديث تعليقات الهوية، وخطة تدوير شهادات خادم الأسعار مع إبقاء التثبيت الصارم.

| المجال | ما تغيّر في ٤.٦.٤ | الأثر |
|---|---|---|
| ثبات الاختبارات | مهلة 20 ثانية لاختبارات الدفتر الحي والتراجع الذرّي، وتنظيف المؤقّتات في `afterEach` | لا تجاوز لمهلة 5 ثوانٍ تحت التوازي ولا مؤقّتات مفتوحة |
| بوابات CI | تشغيل `npm run lint` و`npm run check:headers` في وظيفة `check` | نفس بوابات الجودة تعمل محلياً وعلى GitHub Actions |
| تقليل الحركة والتعليقات | `SplashIntro` يقرأ `useReducedMotionSetting` ويتوقف عن الحركة عند التفضيل، وتدرّجه من `jadeSurfaces.dark.hero`؛ تصحيح تعليقات `design-tokens` و`LockGate` و`legacy` | بداية باردة بلا حركة عند تقليل الحركة، وتوثيق يطابق الكود الفعلي |
| تدوير شهادات الأسعار | إبقاء تثبيت GTS WE1/WE2/WR1 الصارم وإضافة مفتاح GTS Root R4 الاحتياطي مع خطة التدوير ومراجعة 2027-03-25 | استمرارية أثناء تدوير CA مع توثيق تاريخ المراجعة |
| الإغلاق | رفع الإصدار إلى `4.6.4` (`versionCode 37`) وتحديث الوثائق | مرشّح إصدار جديد مدفوع وموسوم بموافقة المالك؛ بوابة الجهاز معلّقة |

### أساس الإصدار: فيزياء الحركة الحريرية

إصدار «الحركة الحريرية»: ترقية نظام الحركة الفيزيائية الشامل — تلاشي شاشة البداية الشعاعي، وصعود البطاقة الرئيسية والانضغاط النابضي المتتابع، وانسدال أقسام الإعدادات بنابض، وانتقال أفقي دلالي بين التبويبات وعمودي للإعدادات، واستجابة لمسية للأزرار والمبدّلات بمنحنى Flutter الحرج `Curves.easeOutCubic` — مع دفتر الحفظ الصفّي المحلي في SQLite خلف علم ميزة. المرجع الكامل هو [سجل التغييرات](CHANGELOG.md) و[تقرير القياس](REPORT.md).

| المجال | ما تغيّر في أساس الإصدار | الأثر |
|---|---|---|
| فيزياء الحركة | تلاشي خروج شاشة البداية (`scale 1→1.12` + `opacity 1→0` خلال `240ms`)، بطاقة رئيسية `16→0` خلال `200ms`، انضغاط ناعم للعناصر 1..5 (`-6→0` بنابض `310/26/0.85` وتدرّج `18ms`)، أقسام الإعدادات `22→0` بانسدال `-8→0` خلال `190ms` ودوران سهم `0→180°`، محور مشترك أفقي للتبويبات (`±10dp`، `200ms`) وعمق رأسي للإعدادات (`14→0`، `200ms`)، وضغط لمسي `0.97`؛ كل حركات `withTiming` بمنحنى `Easing.out(Easing.cubic)` | موجة حركة متصلة حريرية بلا ارتداد متقطّع، مع احترام تقليل الحركة وRTL/LTR |
| انتقالات التنقّل | `animation: 'fade'` و`animationTypeForReplace: 'push'` في `_layout.tsx`، تجاهل النقر على التبويب النشط، وتوحيد `/savings` مع `/accounts` | تنقّل بتلاشٍ هادئ من دون انزلاق أفقي أو حركة مزدوجة |
| إعادة التدرّج والنوافذ | جلسة تدرّج جديدة عند كل تركيز عبر `ScreenTransition`، وستارة `KeyboardAwareModal` `200ms` منفصلة عن الصفيحة النابضة | ظهور أكثر حيوية للشاشات ونوافذ أهدأ مع احترام تقليل الحركة |
| الحركة والإيماءات (M0–M1) | تفعيل `react-native-gesture-handler` و`expo-haptics`، رموز حركة موحّدة، سحب للتعديل/الحذف، إعادة ترتيب الحسابات بالمقبض، تراجع ذرّي، صفائح تفاعلية | تفاعل أسرع على خيط الواجهة مع احترام RTL/LTR وتقليل الحركة |
| الحركة البصرية (M2) | كبسولة تنقّل منزلقة، دخول متدرّج (18ms لأول 5 عناصر)، عدّاد رصيد جدولي، توحيد دخول النوافذ، زر إضافة عائم | تجربة أكثر هدوءاً مع بقاء تركيز القفل والطبقات محفوظاً |
| الحفظ الصفّي (M3) | دفتر `src/db/live-ledger.ts` في SQLite خلف علم `mahfazati.ledger.source.v1` (الافتراضي `async`)، ترحيل idempotent قابل للاستئناف بمطابقة مالية كاملة، ورجوع بقلب العلم | حفظ صفّي أسرع بعد الترحيل المتحقّق، مع بقاء مصدر `AsyncStorage` المشفّر دون تغيير |
| صقل المعاينة (M4) | سطح حبري موحّد بلا مستطيلات داخلية، هالة زمردية محيطية خفيفة، إزالة كتابة قيم الحركة أثناء التصيير، فصل الرقم عن «ل.س» بمسافة غير قابلة للكسر وعزل bidi | بطاقات رصيد أنظف في المظهرين، وكونسول بلا تحذيرات Reanimated، ومبالغ عربية أوضح |
| التنظيف والإغلاق | تحديث الوثائق، `REPORT.md`، وأرشفة ملفات التخطيط المؤقتة | أساس إصدار مكتمل محلياً وجاهز للبناء السحابي والتحقق على الأجهزة |


### اختر طريقة التجربة

| جرّب | ما يمكنك استكشافه |
| --- | --- |
| [هاتف بالمظهر الداكن](https://qusaykhadour.github.io/mahfazati/demo.html?lang=ar&theme=dark&screen=accounts) | تنقّل بين الحسابات وجرّب إخفاء المبالغ. |
| [تابلت عمودي](https://qusaykhadour.github.io/mahfazati/demo.html?lang=ar&device=portrait&screen=reports) | راجع توزيعات المصروف واتجاه الإنفاق. |
| [تابلت أفقي](https://qusaykhadour.github.io/mahfazati/demo.html?lang=ar&device=landscape&screen=tx) | اختر حركة من القائمة واقرأ تفاصيلها بجانبها. |

من شريط المعاينة يمكنك تبديل اللغة والمظهر وحالة البيانات. [نزّل ملف التجربة للعمل دون اتصال](https://raw.githubusercontent.com/qusaykhadour/mahfazati/main/docs/demo.html) واحفظه بامتداد الصفحة الأصلي.

### ضوابط الأمان في الإصدار ٤.٦.٤

نتيجة الاختبارات للإصدار ٤.٦.٤: **١٬٩٦٣ اختبارًا** في ١٣١ مجموعة، دون تخطّي أي اختبار. شمل التحقق محاكاة دمج ٥٠٬٠٠٢ حركة في الذاكرة مع مطابقة المبالغ وربط حسابات التحويل، وطبقة الحفظ الصفّي في SQLite (M3) خلف علم ميزة افتراضي `async`، واختبارات M4 للبطاقة الموحّدة وفصل العملة وسلامة التصيير، واختبارات فيزياء الحركة الحريرية، واختبارات v4.6.4 للثبات وبوابات الجودة.

| الضابط | الممارسة المصرفية | التطبيق في محفظتي ٤.٦.٤ |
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

- **الدفتر الحي:** المسار `store.tsx` → `storage.ts` يحفظ حمولة مشفّرة في `AsyncStorage` بواسطة AES-256-CTR وHMAC-SHA256، وهو الافتراضي. أضاف M3 دفتراً صفّياً محلياً في SQLite (`src/db/live-ledger.ts`) خلف علم ميزة لكل مساحة (`mahfazati.ledger.source.v1`، الافتراضي `async`) لا يُستعمل إلا بعد ترحيل idempotent قابل للاستئناف ومطابقة مالية كاملة، والرجوع بقلب العلم؛ لذلك بنية `expo-sqlite` وWAL وتشفير الحقول وحدها **ليست الدفتر الحي**، ولا نستخدم SQLCipher، ولم تُمسّ حمولة `AsyncStorage` المصدر.
- **إخفاء المبالغ:** عند `hideAmounts` يُستبدل كل مبلغ في شجرة العرض حرفياً بـ`•••••` قبل تركيب أي نص أو عدّاد رقمي، ويُستبعد الرقم الحقيقي من النصوص وخصائص الوصول ورسائل التراجع؛ لا يُعتمد على التمويه أو طبقة تغطية.
- **الملفات والعتاد:** الملفات عبر منتقي النظام و`SAF` فقط، بلا `MANAGE_EXTERNAL_STORAGE` ولا صلاحيات تخزين واسعة؛ والعتاد (البصمة/الوجه، الكاميرا، الهاتف) اختياري `android:required="false"`، و`PIN` مستقل عن البصمة.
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

**Release candidate 4.6.4 · versionCode 37.** [Release notes and historical changelog](CHANGELOG.md).

### Download and get started

[Live Interactive Demo](https://qusaykhadour.github.io/mahfazati/demo.html?lang=en) · [Latest published Android release](https://github.com/qusaykhadour/mahfazati/releases/latest) · [All release assets](https://github.com/qusaykhadour/mahfazati/releases)

Updated December 25, 2026.

> **Demo privacy** — Use fictional data only. Reload to reset the sample wallet. Backups, encryption and biometrics are simulated.

1. Install the official APK on Android 7 or newer.
2. Create your first account and set an app PIN if desired.
3. Keep an encrypted backup and your Emergency Recovery Key somewhere safe outside the phone.

The **Android 16KB Check** badge refers to alignment checks in the build workflow. Confirmation for this candidate requires the signed package.

### What's new in 4.6.4

The test-stability and quality-gate release: it keeps the silky motion physics and closes quality gaps — `lint` and `check:headers` now run in CI, heavy test files get explicit timeouts and timer cleanup, the splash screen honors Reduce Motion with an Ink & Jade gradient, stale identity comments are corrected, and the rate-server certificate rotation plan keeps strict pinning while adding a documented backup root pin.

| Area | What changed in 4.6.4 | Impact |
|---|---|---|
| Test stability | 20-second timeout for the live-ledger haptic and atomic-undo suites, plus timer cleanup in `afterEach` | No 5-second timeouts under parallel workers and no open-timer warnings |
| CI gates | `npm run lint` and `npm run check:headers` run in the `check` job | The same quality gates run locally and on GitHub Actions |
| Reduce Motion and comments | `SplashIntro` reads `useReducedMotionSetting` and stays still when reduced, with its gradient from `jadeSurfaces.dark.hero`; corrected comments in `design-tokens`, `LockGate` and `legacy` | A cold start without motion under Reduce Motion, and documentation that matches the code |
| Rate certificate rotation | The strict GTS WE1/WE2/WR1 pins stay; a backup GTS Root R4 pin is documented with a rotation plan and a 2027-03-25 review date | Continuity during CA rotation with the review date recorded |
| Closeout | Version `4.6.4` (`versionCode 37`), synchronized docs | A new release candidate pushed and tagged with owner approval; the device gate remains pending |

### Foundation: the silky motion physics

The silky-motion release: the full spring-cascade physics upgrade — radial splash exit, hero card lift with a smooth accordion cascade, spring settings unfold, semantic shared-axis tab and vertical settings transitions, and tactile press feedback with Flutter's `Curves.easeOutCubic` — alongside the feature-flagged row-level SQLite live ledger. Full detail lives in the [changelog](CHANGELOG.md) and [REPORT.md](REPORT.md).

| Area | What changed in the foundation | Impact |
|---|---|---|
| Motion physics | Radial splash exit (`scale 1→1.12` + `opacity 1→0`, 240 ms), hero entry `16→0` over 200 ms, accordion cascade for items 1..5 (`-6→0`, spring `310/26/0.85`, 18 ms step), settings sections `22→0` with options unfolding `-8→0` over 190 ms and a `0→180°` chevron, shared-axis X tabs (`±10dp`, 200 ms), vertical-depth settings (`14→0`, 200 ms) and tactile press `0.97`; every `withTiming` uses `Easing.out(Easing.cubic)` | One continuous silky motion wave with no choppy overshoot, honoring Reduce Motion and RTL/LTR |
| Navigation transitions | `animation: 'fade'` and `animationTypeForReplace: 'push'` in `_layout.tsx`, active-tab taps ignored, `/savings` normalized to `/accounts` | Calm cross-fade navigation with no horizontal slide or double animation |
| Focus stagger and sheets | A fresh reveal session on every focus through `ScreenTransition`, and a 200 ms `KeyboardAwareModal` backdrop separate from the spring-driven sheet | Livelier screen entry and calmer sheets while honoring Reduce Motion |
| Motion and gestures (M0–M1) | Enabled `react-native-gesture-handler` and `expo-haptics`, one motion token set, swipe to edit/delete, grip-based account reordering, atomic undo, interactive sheets | UI-thread interaction that respects RTL/LTR and system Reduce Motion |
| Motion polish (M2) | Sliding navigation capsule, staggered entry (18 ms for items 1..5), tabular balance counter, unified modal entrance, floating add button | Calmer motion with lock and layer ownership preserved |
| Row-level storage (M3) | `src/db/live-ledger.ts` in SQLite behind `mahfazati.ledger.source.v1` (default `async`), idempotent resumable migration with full financial parity, rollback by flag flip | Faster per-row saves after verified migration while the encrypted `AsyncStorage` source stays untouched |
| Preview polish (M4) | One solid hero-ink surface with no inner rectangles, a soft peripheral emerald glow, no shared-value access during render, and an NBSP + bidi isolation between the number and «ل.س» | Cleaner balance cards in both themes, a Reanimated-warning-free console, and clearer Arabic amounts |
| Cleanup and closeout | synchronized docs, `REPORT.md`, archived planning files | Foundation complete locally and ready for the cloud build/device gate |


### Explore the wallet

[Home](https://qusaykhadour.github.io/mahfazati/demo.html?lang=en&screen=home) · [Transactions](https://qusaykhadour.github.io/mahfazati/demo.html?lang=en&screen=tx) · [Accounts](https://qusaykhadour.github.io/mahfazati/demo.html?lang=en&screen=accounts) · [Debts](https://qusaykhadour.github.io/mahfazati/demo.html?lang=en&screen=debts) · [Reports](https://qusaykhadour.github.io/mahfazati/demo.html?lang=en&screen=reports)

| Start with | What to try |
| --- | --- |
| [Dark mode on a phone](https://qusaykhadour.github.io/mahfazati/demo.html?lang=en&theme=dark&screen=accounts) | Switch accounts and hide balances. |
| [Portrait tablet](https://qusaykhadour.github.io/mahfazati/demo.html?lang=en&device=portrait&screen=reports) | Inspect spending categories and trends. |
| [Landscape tablet](https://qusaykhadour.github.io/mahfazati/demo.html?lang=en&device=landscape&screen=tx) | Open transaction details alongside the list. |

Use the toolbar to change language, appearance or sample data. [Save the standalone demo](https://raw.githubusercontent.com/qusaykhadour/mahfazati/main/docs/demo.html) as an HTML file for offline use.

### Security controls in v4.6.4

Test result for 4.6.4: **1,963 tests passed** across 131 suites, with 0 tests skipped. A separate in-memory simulation merged 50,002 transactions and checked totals and transfer endpoints, the feature-flagged row-level SQLite live ledger (M3) is covered, M4 adds contracts for the unified hero surface, currency separation and render-time safety, the motion foundation adds the spring-cascade, shared-axis and Reduce-Motion contracts, and v4.6.4 adds the stability and quality-gate contracts.

| Control | Banking practice | Mahfazati v4.6.4 |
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

- **Live ledger:** `store.tsx` → `storage.ts` persists an encrypted payload in `AsyncStorage` with AES-256-CTR and HMAC-SHA256, and that remains the default. M3 adds a feature-flagged row-level SQLite live ledger (`src/db/live-ledger.ts`, flag `mahfazati.ledger.source.v1`, default `async`) used per space only after a verified, resumable and idempotent migration with full financial parity; rollback is a flag flip. Standard `expo-sqlite`, WAL and field-level encryption remain initialization/schema, migration and key-envelope infrastructure; taken alone they are **not the live ledger**. No SQLCipher, and the source `AsyncStorage` payload is never modified.
- **Hidden amounts:** when `hideAmounts` is true, every amount is replaced in the render tree with exactly `•••••` before any numeric text or counter mounts; the real value is excluded from text, accessibility props and undo messages. No blur or overlay is used.
- **Files and hardware:** files use the system picker and `SAF` only, with no `MANAGE_EXTERNAL_STORAGE` or broad storage permissions; hardware (biometrics, camera, telephony) stays optional with `android:required="false"`, and the PIN is independent of biometrics.
- **Key protection:** Keystore-backed storage; PIN and optional biometrics are independent. Encryption fails closed instead of writing plaintext.
- **Backups:** encrypted containers default to the **app PIN** (verified with `verifyPin` before encryption), with an optional independent backup passphrase; changing the PIN does not re-encrypt old backups, so keep the previous PIN or create a new backup. PDF and CSV reports are plaintext; protect them after export. Selected-movement exports are capped at 300 movements.
- **Emergency recovery:** a 40-character printed secret with input checks. It is not a backup of your ledger; the developer holds no master key.
- **Two network scopes:** public rates from sp-today.com and an optional, disableable update check through api.github.com. No financial data is sent. Updates open in the browser, with no automatic download or installation.
- **Honest limits:** protection also depends on the device OS, passphrase and backup custody. The architecture diagram explains boundaries; it is not independent certification or an absolute security guarantee.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/banners/architecture-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/banners/architecture-light.svg">
  <img src="assets/banners/architecture-light.svg" width="100%" alt="v4.6.4 storage: store.tsx and storage.ts persist the encrypted AsyncStorage payload by default, with a feature-flagged row-level SQLite live ledger; SQLite KeyRing and MFZREC01 recovery form a separate branch.">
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

Proprietary · [License](LICENSE) · [Release page](https://github.com/qusaykhadour/mahfazati/releases)

</div>
