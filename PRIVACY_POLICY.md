# سياسة الخصوصية · Privacy Policy

**التطبيق · Application:** محفظتي (Mahfazati) — `com.mahfazati.app`
**الإصدار · Version:** 3.9.2 (`versionCode` 17)
**تاريخ السريان · Effective date:** 2026-12-12
**المطوّر · Developer:** Qusay Khadour — qusay.khadoor@gmail.com

> هذه الوثيقة هي النصّ الرسمي المعتمد لسياسة الخصوصية في صفحة Google Play. النسخة العربية والإنجليزية متطابقتان في المعنى، وأي تعارض يُحسم بالنصّ العربي.
> حزمة نشر المتجر — نص الصفحة وإجابات «أمان البيانات» ونموذج الاستئناف — موجودة في `docs/play-store/`، وهي ملخّص لهذه السياسة لا مصدر يوسّعها.

---

<!-- ARABIC -->

## ١. سياسة الخصوصية — العربية

### الخلاصة في سطر واحد

**تطبيق «محفظتي» لا يجمع أي بيانات ولا يرسلها ولا يشاركها مع أي طرف. كل ما تكتبه يبقى مشفّراً على هاتفك وحده، ولا يملك المطوّر أو أي خادم أي وسيلة للوصول إليه.**

### ٢. البيانات التي لا نجمعها إطلاقاً

لا يجمع التطبيق ولا ينقل خارج جهازك — بأي شكل، لا مباشرة ولا بالنيابة — أيٌّ من التالي:

- الاسم أو البريد الإلكتروني أو رقم الهاتف أو أي معرّف شخصي.
- بيانات الحسابات المالية والأرصدة والديون والمدخرات والموازنات.
- صور الإيصالات والفواتير المرفقة بالحركات.
- سجلّ استخدام التطبيق، أو تحليلات، أو إحصاءات، أو تقارير أعطال.
- معرّف الإعلان، أو معرّف الجهاز، أو الموقع الجغرافي.
- جهات الاتصال أو الصور أو الملفات خارج ما تختاره أنت صراحةً من منتقي النظام.
- رمز الدخول (PIN) نفسه — يُخزَّن مجزّأً فقط، ولا يُرسل ولا يُسجَّل في أي سجل.

**لا يوجد في التطبيق:** إعلانات · تتبّع · أدوات تحليل (Analytics) · حزم وسائط اجتماعية · أدوات إبلاغ عن الأعطال · أي SDK خارجي يجمع بيانات.

### ٣. أين تُحفظ بياناتك وكيف تُحمى

- **محلياً على جهازك فقط** — داخل مساحة التطبيق الخاصة والمعزولة عن بقية التطبيقات.
- **مشفّرة بالكامل** بمعيار **AES-256** (وضع CTR مع مصادقة HMAC-SHA256) قبل الكتابة على القرص؛ لا تُكتب أي بيانات مالية بصيغة مقروءة أبداً.
- **قاعدة البيانات في 3.5.0**: ملف `SQLite` واحد داخل **صندوق التطبيق الخاص (app sandbox)**، مبني على **`expo-sqlite` القياسي** بوضع `WAL` ومفاتيح أجنبية مفعّلة. التشفير **على مستوى الحقل (column-level)**: كل مبلغ واسم وملاحظة تُشفَّر وحدها `AES-256-CTR` مع `HMAC-SHA256` لكل حقل، وبصمة `row_mac` لكل صف تكتشف أي تلاعب.
- **لا نستخدم SQLCipher إطلاقاً**، ولا نضيف أي مكتبة تشفير أو قاعدة بيانات أصلية جديدة: التشفير كله داخل التطبيق بمكتبات إكسبو المعتمدة.
- **ما لا يتغيّر بهذا:** البيانات **لا تُرفع إلى أي مكان**، ولا مزامنة سحابية، ولا خادم يستقبل الملف. ملف القاعدة يبقى على جهازك، والمفاتيح (`…sqlite.enc` / `…sqlite.mac` / `…sqlite.keyid`) **لا تغادر `SecureStore`** ولا تُرسل إلينا.
- **المفتاح محفوظ داخل Android Keystore** في الجهاز، ولا يخرج منه ولا يُرسَل إلينا.
- **الصور (الإيصالات)** تُضغط وتُشفَّر بنفس المسار قبل حفظها في مجلد التطبيق الخاص.
- **نسخ Android السحابية معطّلة** (`allowBackup=false`)، فلا تُنسخ بياناتك إلى خوادم Google.
- **حماية إضافية**: منع لقطات الشاشة وتسجيلات الشاشة (`FLAG_SECURE`)، قفل مزدوج (رمز + بصمة)، قفل تلقائي بعد الغياب، ووضع إخفاء المبالغ.
- **اختصارات المشغّل (3.6.0)**: أربعة اختصارات في الضغط المطوّل على الأيقونة (مصروف · دخل · تحويل · بحث)، وكل واحد منها **رابط عميق فقط** يفتح شاشة داخلية. الرابط **لا يحمل مبلغاً ولا ملاحظة ولا أمر حفظ**، ولا يطلب أي صلاحية، ولا يفتح أي اتصال شبكي؛ والوجهة القادمة من الاختصار تُحفظ **في ذاكرة التطبيق فقط** ولا تُكتب على القرص، وإن كان التطبيق مقفلاً فلا تُعرض أي شاشة قبل نجاح الرمز أو البصمة.

### ٤. القفل المزدوج: رمز الدخول (PIN) + البصمة

هذا القسم يخصّ **باب التطبيق** وحده، ويُوصف بدقّة لأن Google Play تسأل عنه صريحاً.

| البند | التفصيل الفعلي |
|---|---|
| شكل الرمز | ٤ إلى ٦ أرقام فقط (أرقام لاتينية)، يضبطه المستخدم بنفسه |
| كيف يُخزَّن | **لا يُخزَّن الرمز نفسه إطلاقاً.** يُخزَّن تجزئته فقط: `PBKDF2-HMAC-SHA256` بعدد **100,000 دورة**، مع **ملح عشوائي بطول ١٦ بايت**. السجلّ القديم بـ4000 دورة يُقبل ثم يُرقّى تلقائياً إلى 100,000 |
| أين يُخزَّن | داخل `SecureStore` المدعوم بـ **Android Keystore**، تحت المفتاح `mahfazati.pin.v1`، بوسم `WHEN_UNLOCKED_THIS_DEVICE_ONLY` (لا يُنسخ لجهاز آخر) |
| ماذا تحمل السجلة | الملح + التجزئة + عدد الدورات + تاريخ الإنشاء — **بلا رمز، بلا أي سرّ صريح** |
| فتح البصمة | اختياري، يُنفَّذ داخل نظام أندرويد عبر `LocalAuthentication`؛ التطبيق لا يرى ولا يخزّن أي بيانات بيومترية، ولا يصل إلى بصماتك |
| الحماية من التخمين | **٥ محاولات خاطئة ⇒ قفل تصاعدي: ٣٠ ثانية ثم دقيقتان ثم ١٠ دقائق.** العدّاد محفوظ في `SecureStore` ولا يحتوي أي سرّ |
| خروج الرمز من الجهاز | **لا يحدث أبداً.** لا يُرسَل إلى أي خادم، ولا يُكتب في سجلّ (log)، ولا يُضمَّن في أي تصدير أو نسخة احتياطية |

**حدود هذا القفل — بصراحة:** القفل يمنع من يفتح التطبيق على هاتفك من رؤية أرقامك؛ وهو **ليس** مفتاح قاعدة البيانات. قاعدة البيانات محمية بمفتاح Android Keystore المستقل. وإذا كان جهازك مفتوحاً أو مخترقاً (root) فالحدّ الأمني الحقيقي هو **قفل شاشة الجهاز**، لا رمز التطبيق.

### ٥. النسخ الاحتياطية `.mfz` — ما هي بالضبط، وحدودها الصادقة

عند ضغطك «تصدير نسخة مشفّرة» يُنتج التطبيق ملفاً واحداً بامتداد **`.mfz`**. الملف **حاوية JSON نصية** (يمكنك فتحه بأي محرّر نصوص ورؤية ترويسته)، وباطنها حمولة مشفّرة:

```
format:        "mfz1"
version:       1             ← يبقى للقارئات القديمة فقط
formatVersion: 2
kdf:           "PBKDF2-HMAC-SHA256"
kdfIterations: 150000        ← تُستخرج من الملف عند الفكّ، لا تُفترض
salt:          16 بايت (32 hex) ← عشوائي لكل ملف
iv:            16 بايت (32 hex) ← عشوائي لكل ملف
mac:           32 بايت (64 hex) ← HMAC-SHA256 على iv:النص المشفّر
data:          الحمولة: AES-256-CTR ثم HMAC-SHA256 (encrypt-then-MAC)
profileId / profileName / exportedAt
```

- **المفتاح مشتق من عبارة مرور النسخ، لا من رمز التطبيق**: `PBKDF2-HMAC-SHA256(عبارة المرور، الملح، 150000 دورة، ٣٢ بايت)`. عبارة المرور **منفصلة عن رمز التطبيق** منذ 3.4.0: **٨ أحرف على الأقل، حروف وأرقام**، ويُستحسن إضافة رموز. استخدام رمز التطبيق للنسخة **اختياري صراحةً** ويظهر معه تحذير أن رمزاً قصيراً يمكن تخمينه بلا إنترنت. عدد الدورات أعلى بكثير من دورات سجل الرمز لأن هذا الملف يخرج من الجهاز، والملفات القديمة بـ12000 دورة تُفتح كما هي.
- **الترويسة ليست سرّاً، عن قصد**: وجود الملح والدورات والـ IV داخل الملف هو ما يجعله **يفكّ بعد تغيير الرمز، وعلى هاتف آخر**، بلا حاجة إلى أي خادم أو سجل خارجي.
- **المصادقة قبل الفكّ**: أي تعديل بايت واحد في الملف يُفشل المقارنة، والمقارنة **بزمن ثابت**. والرمز الخاطئ والملف المعبوث يعطيان **الرسالة نفسها** حتى لا ينتفع أحد بالمقارنة.
- **سقف الدورات**: ترويسة بعدد دورات ضخم تُرفَض (سقف مليون دورة) لمنع تعطيل التطبيق بملف مصنوع.
- **نسخة واحدة لكل مستخدم**: منذ `3.2.0` الملف الواحد يحتوي **كل مساحات المستخدم النشط** داخل حمولته المشفّرة (غلاف `kind: "mahfazati-user"`)، أما الترويسة المقروءة فتحمل **معرّف المستخدم واسمه** وتاريخ التصدير. أسماء المساحات وبياناتها موجودة **داخل الحمولة المشفّرة فقط**، وكل مساحة تبقى معزولة بمفاتيحها. الاسترجاع يعيد بناء كل مساحة ببياناتها المعزولة، وملفات `.mfz`/`.json` القديمة (مساحة واحدة) تُسترجع عبر مسار التوافق.
- **حفظ صامت**: زر «نسخ احتياطي الآن» يكتب الملف تلقائياً في مجلد محفظتي **الداخلي دائماً**، وفي المجلد **الخارجي** إن منحت إذن `SAF` مرة واحدة — دون فتح نافذة مشاركة النظام إطلاقاً. المشاركة تحدث فقط عند ضغطك على زر «مشاركة النسخة».

**الحدّ الصادق لهذا التصميم:** رمز من ٤–٦ أرقام يعني مساحة **١٠ آلاف إلى مليون احتمال فقط**. من يسرق الملف يمكنه تجريبها **بلا إنترنت وبلا حدود**، و150,000 دورة ترفع كلفة المحاولة لكنها **لا تجعل رمزاً قصيراً قوياً** — جهاز واحد ببطاقة رسومية قد يستنفد مساحة رمز من ٦ أرقام في ساعات، لا سنوات. لذلك التركيز على **عبارة مرور للنسخ** من ٨ أحرف على الأقل بحروف وأرقام، لا على الرمز القصير:

- **لا يوجد خادم، ولا استعادة مفاتيح (key escrow)، ولا استرجاع من المطوّر.** من يفقد رمزه يفقد الملف، وليس لدى أحد — بما فينا نحن — أي وسيلة لفتحه.
- التوصية العملية: **قفل شاشة قوي على الجهاز**، وعدم إرسال ملف `.mfz` في محادثة أو بريد إلا لقناة تثق بها، وحفظه في مكان خاص. الملف يحمي سرّيتك من العابرين، لا من خصم يملك الملف وصبراً حاسوبياً.

### ٦. مجلد «محفظتي» وصلاحية التخزين

- المجلد **ينشئه أو يختاره أنت** مرة واحدة عبر **Android StorageAccessFramework (SAF)** — منتقي المجلدات الرسمي في النظام.
- بعد اختيارك، يحفظ التطبيق **معرّف الشجرة (tree URI)** الذي منحته أنت فقط، ويتعامل مع كل الملفات عبر `content://` داخل ذلك المجلد.
- **لا يطلب التطبيق وصولاً واسعاً لذاكرة الجهاز**: صلاحية `MANAGE_EXTERNAL_STORAGE` **غير موجودة في التطبيق إطلاقاً**، وصلاحيتا التخزين القديمتان (`READ_EXTERNAL_STORAGE` / `WRITE_EXTERNAL_STORAGE`) **محجوبتان وقت البناء** (داخل `blockedPermissions`). الوصول عبر SAF **لا يحتاج أي صلاحية في المانيفست**.
- يكتب التطبيق في هذا المجلد نوعين فقط: نسخ `.mfz` المشفّرة عند طلبك، وملفات `PDF` المصدَّرة — **وحينها فقط**، وبعد تصريحك.
- **قاعدة البيانات الخاصة بالتطبيق لا تُكتب هناك**: تبقى مشفّرة في تخزين التطبيق الخاص. المجلد للإخراج والنسخ فقط.
- **كن واعياً**: المجلد ظاهر لك (ولأي تطبيق يملك وصولاً إليه). ملفات `.mfz` مشفّرة، أما ملفات `PDF` فصريحة بطبيعتها — تفاصيل الحماية في القسم ٩.

### ٧. الوصول إلى الشبكة وأسعار الصرف

التطبيق **يعمل بالكامل دون إنترنت**. الاستعمال الوحيد للشبكة هو قراءة صفحة أسعار عامة:

| البند | التفصيل |
|---|---|
| المصدر | صفحة سوق سورية عامة (`sp-today.com`) تُنشر فيها أسعار السوق الموازي |
| المصدر الثاني (اختياري) | قراءة HTTPS عامة لواجهة GitHub Releases العامة `https://api.github.com/repos/qusaykhadour/mahfazati/releases` لفحص التحديث الاختياري فقط — بلا حساب، بلا رمز وصول، بلا معرّف |
| تعطيل فحص التحديث | **يمكنك تعطيل فحص التحديث من الإعدادات**، وعندها لا يُرسل التطبيق أي طلب إلى `api.github.com` إطلاقاً |
| التحديث والتثبيت | **لا ينزّل التطبيق أي ملف `APK` ولا يثبّته إطلاقاً**: يفتح صفحة الإصدار الرسمية في المتصفح فقط، والتثبيت قرار يدوي منك خارج التطبيق |
| ما يُرسَل | **طلب HTTPS عادي (GET)** لقراءة الصفحة فقط، بترويسة `User-Agent` ثابتة (و`Accept` لنوع HTML في طلب الأسعار) ولا شيء غيرها. لا حساب، لا تسجيل دخول، لا كوكي، لا رمز وصول، لا معرّف جهاز، لا معرّف إعلان، لا مبالغ ولا أسماء حسابات، لا أي وسيط تحليلات |
| ما يعرفه الطرف الآخر | ما يراه أي موقع ويب في العالم: عنوان IP الخاص باتصالك، وبيانات HTTP القياسية (نوع المتصفح التقريبي). هذا قيد الشبكة نفسها لا ميزة في التطبيق |
| متى يحدث | عند ضغطك زر التحديث بنفسك، أو — إن فعّلت الخيار — **محاولة صامتة واحدة كحدّ أقصى في اليوم**. لا شيء غير ذلك |
| عند الفشل | تبقى الأسعار المحفوظة (القديمة) كما هي، ويستمرّ التطبيق بالعمل؛ الفشل لا يُفرّغ شيئاً ولا ينتظر |
| حدود الاستجابة | سقف **٢ ميغابايت** للاستجابة، وفحص `Content-Type`، و**رفض القفزة الشاذة** في السعر، والرجوع إلى **آخر سعر صحيح** عند أي فشل |
| البديل الكامل | يمكنك إدخال الأسعار يدوياً والاستغناء عن الشبكة نهائياً |
| ما لا نفعله | لا نرسل أرقامك، ولا نطلب من أي خادم حساباً أو مزامنة؛ **لا يوجد خادم للمشروع أصلاً** |

### ٨. الصلاحيات المطلوبة ولماذا

| الصلاحية | الغرض | ملاحظة |
|---|---|---|
| `INTERNET` | قراءة صفحة أسعار الصرف عند طلبك فقط | اختيارية عملياً — التطبيق يعمل بدونها |
| `USE_BIOMETRIC` / `USE_FINGERPRINT` | فتح التطبيق بالبصمة أو الوجه | تُنفَّذ داخل نظام الجهاز، لا نرى أي بيانات بيومترية |
| `VIBRATE` | تنبيهات محلية | لا تُرسل خارج الجهاز |
| `POST_NOTIFICATIONS` | تنبيهات الديون والمتكررات | محلية بالكامل، قابلة للإيقاف |

**صلاحيات محجوبة عمداً** (غير موجودة في التطبيق أصلاً، وتُزال وقت البناء): الكاميرا · الميكروفون · التخزين الخارجي (`READ`/`WRITE_EXTERNAL_STORAGE`) · النافذة العائمة · **الوصول الشامل للملفات (`MANAGE_EXTERNAL_STORAGE`)** · الموقع · جهات الاتصال · الرسائل · سجل المكالمات · الإعلانات.

اختيار صورة الإيصال يتم عبر **منتقي صور النظام** الذي يمنح التطبيق الصورة المختارة فقط، دون صلاحية وصول دائم إلى معرض الصور. ومجلد «محفظتي» يُمنح عبر **SAF** بلا أي صلاحية في المانيفست (القسم ٦).

### ٩. تصدير PDF ووضع إخفاء المبالغ

- ملفات `PDF` تُولَّد **محلياً على جهازك** بواسطة `expo-print` — لا رفع، ولا تحويل على خادم، ولا خدمة خارجية.
- عند تفعيل **وضع إخفاء المبالغ**، لا يُنتج التطبيق ملفاً يحمل أرقاماً حقيقية بصمت: **يطلب إثباتاً بالرمز أو البصمة على شاشة تأكيد مخصّصة أولاً**، والمبالغ تبقى مخفية في المعاينة وفي شاشة التأكيد، وإن رفضت أو فشل التحقق فلا يُصدَّر شيء ولا يُكتب ملف مؤقت. الحارس وطبقة الخصوصية يعملان **على الجهاز فقط** ولا يُرفع أي شيء ولا تُستدعى أي خدمة خارجية.
- بعد الإنشاء: يُشارَك الملف عبر نافذة مشاركة النظام، وقد تُحفظ نسخة داخل مجلد «محفظتي» **إن كنت قد منحت المجلد**؛ ثم يُحذف الملف المؤقت من كاش التطبيق **فوراً** في كتلة `finally`، حتى لا يبقى PDF مالي صريح في مساحة التطبيق.
- مقدار التصدير محدود (حتى **٣٠٠ حركة** في الملف الواحد) لتظلّ الكشوفات قابلة للقراءة والطباعة.
- **تنبيه صريح**: الـ `PDF` **غير مشفّر**. من يملك الملف يقرأ كل الأرقام. تعامل معه كوثيقة حسّاسة.

### ١٠. لا مشاركة ولا بيع ولا نقل

لا نبيع بياناتك ولا نشاركها ولا ننقلها إلى أي طرف ثالث، لأنه **لا توجد لدينا بياناتك من الأصل**. لا يوجد خادم للمشروع، ولا قاعدة بيانات سحابية، ولا حساب مستخدم.

### ١١. الحذف والتحكّم الكامل

- يمكنك حذف أي حركة أو حساب أو دين أو إيصال في أي وقت من داخل التطبيق.
- **«مسح شامل»** من الإعدادات يمسح كل البيانات المشفّرة ونسخها الداخلية وإيصالاتها ومفاتيحها من الجهاز نهائياً.
- **إلغاء تثبيت التطبيق يحذف كل بياناته** — لذلك صدّر نسخة احتياطية أولاً إن أردت الاحتفاظ بها.
- **الملفات التي صدّرتها أنت** (`.mfz` أو `PDF` في مجلد «محفظتي» أو ما شاركته) تبقى ملكك خارج التطبيق؛ احذفها بنفسك من مدير الملفات إن أردت.
- لا نحتاج «طلب حذف بيانات» لأننا لا نحتفظ بأي بيانات عنك.

### ١٢. الأطفال

التطبيق أداة مالية عامة، لا يجمع أي بيانات عن أي مستخدم، فلا يجمع بيانات عن الأطفال، ولا يحتوي إعلانات أو مشتريات داخلية أو محتوى غير لائق.

### ١٣. التغييرات على هذه السياسة

أي تعديل جوهري يرفع رقم الإصدار ويُوثَّق في سجل التغييرات `CHANGELOG.md` داخل المستودع العام، مع تاريخ سريان جديد.

### ١٤. التواصل

لأي سؤال عن الخصوصية: **qusay.khadoor@gmail.com**

### ١٥. ما تغيّر في 3.4.0 — ولا بيانات جديدة

هذا الإصدار **لا يجمع أي بيانات جديدة**، ولا يضيف أي SDK، ولا يوسّع أي صلاحية على الجهاز:

- **معيار اشتقاق مفتاح أعلى**: نسخ `.mfz` الجديدة بـ`PBKDF2-HMAC-SHA256` و**150,000 دورة** (`formatVersion: 2` مع `kdfIterations` في الترويسة)، وسجلّ الرمز بـ**100,000 دورة** مع ترقية تلقائية للسجلّات القديمة (4000 دورة). ملفات 3.2.x / 3.3.0 بـ12000 دورة تبقى مقروءة.
- **عبارة مرور للنسخ منفصلة عن رمز التطبيق** (٨ أحرف على الأقل، حروف وأرقام)، واستخدام الرمز بدلاً منها **اختياري صراحةً** مع تحذير أن رمزاً قصيراً يُخمَّن بلا إنترنت.
- **قفل تصاعدي** بعد ٥ محاولات: ٣٠ ثانية ← دقيقتان ← ١٠ دقائق، والعدّاد في `SecureStore` بلا أي سرّ داخله.
- **حارس تصدير**: أي PDF أو CSV يحمل أرقاماً حقيقية أثناء وضع إخفاء المبالغ يطلب **إثباتاً بالرمز أو البصمة** أولاً، والمبالغ تبقى مخفية في المعاينة. الحارس وطبقة الخصوصية **على الجهاز فقط**، ولا يُرفع أي شيء إلى أي مكان.
- **تقوية جلب الأسعار**: سقف ٢ ميغابايت، فحص `Content-Type`، رفض القفزة الشاذة، والرجوع إلى آخر سعر صحيح.
- **وضع توافق المفاتيح** اختياري مع تحذير صريح، و**فحص تحديث اختياري عبر `api.github.com`** يمكن تعطيله من الإعدادات ولا ينزّل أو يثبّت أي `APK`.
- الإصدار المعلن في `app.json` و`package.json`: **3.4.0**، و`versionCode` **7**.

### ١٦. ما تغيّر في 3.5.0 — ولا بيانات جديدة

هذا الإصدار **لا يجمع أي بيانات جديدة**، ولا يضيف أي SDK، ولا يوسّع أي صلاحية على الجهاز، ولا نطاق شبكة جديداً:

- **محرّك التخزين صار `SQLite` مشفّراً**: ملف واحد داخل صندوق التطبيق الخاص على **`expo-sqlite` القياسي**، بوضع `WAL` ومفاتيح أجنبية مفعّلة.
- **التشفير على مستوى الحقل**: كل قيمة حسّاسة (مبلغ، اسم، ملاحظة) تُشفَّر وحدها `AES-256-CTR` مع `HMAC-SHA256`، وبصمة `row_mac` لكل صف.
- **لا SQLCipher ولا مكتبات أصلية جديدة**: لا شيء يضاف إلى الحزمة، وتبقى الحزمة على `arm64-v8a` ومتوافقة مع صفحات الذاكرة 16 كيلوبايت.
- **المفاتيح في `SecureStore`**: `mahfazati.profile.<spaceId>.sqlite.enc.v1` و`.mac.v1` و`.keyid.v1` — لا تُكتب داخل قاعدة البيانات ولا في أي ملف، ولا تغادر الجهاز.
- **الترحيل غير مدمّر**: JSON القديم يبقى **للقراءة فقط** في 3.5.0، والتحقق يتم بـ`BigInt` على الأرصدة وعدد الصفوف، وأي فشل أو انقطاع يعيدك إلى المخزون القديم سليماً.
- **مقايضة معلنة**: عمود `amount_sort_minor` يحمل قيمة رقمية قابلة للفرز، محمية بـ`row_mac` (تعديلها يُكتشف ويُرفض)، لأنه يجعل التقارير ممكنة بلا فكّ كل الصفوف.
- **الشبكة كما هي حرفياً**: نطاقان اختياريان فقط — `sp-today.com` لقراءة صفحة أسعار عامة بطلب `GET` بلا كوكي ولا معرّف ولا بيانات مستخدم، و`api.github.com` لفحص تحديث اختياري **يمكن تعطيله من الإعدادات** ولا ينزّل أو يثبّت أي `APK`. ما عدا ذلك محلي بالكامل.
- **المسح الشامل صار متحقَّقاً**: يعدّ كل مفاتيح التطبيق، يحذفها، ثم يعيد القراءة **ويتأكد أن شيئاً لم يبقَ**، وإن بقي مفتاح يُبلَّغ عن الفشل بدل إعلان نجاح كاذب.
- الإصدار المعلن في `app.json` و`package.json`: **3.5.0**، و`versionCode` **8**.

### ١٧. ما تغيّر في 3.6.0 — ولا بيانات جديدة

هذا الإصدار **لا يجمع أي بيانات جديدة**، ولا يضيف أي SDK، ولا يوسّع أي صلاحية على الجهاز، ولا يضيف نطاق شبكة:

- **واجهة Royal Emerald**: لوحة ألوان واحدة ورموز تصميم موحّدة — تغيير بصري فقط، بلا أي تغيير في التخزين ولا في التشفير ولا في الترحيل.
- **تخطيط لوحي**: شريط تنقّل جانبي (Navigation Rail) على اللوحي وتخطيط Master-Detail على الشاشات العريضة — عرض فقط، ولا معالجة بيانات جديدة.
- **أربعة اختصارات مشغّل** (مصروف · دخل · تحويل · بحث): كل اختصار **رابط عميق فقط** إلى شاشة داخلية. **لا يحمل مبلغاً ولا ملاحظة ولا أمر حفظ**، ولا يطلب أي صلاحية، ولا يفتح أي اتصال شبكي، ولا يسجّل أي حركة تلقائياً — الحفظ يبقى ضغطة صريحة داخل النموذج.
- **القفل يبقى قبل كل شاشة**: الوجهة القادمة من اختصار تُحفظ في **ذاكرة التطبيق فقط** (لا في `AsyncStorage` ولا في `SecureStore`)، وتُستهلك مرّة واحدة بعد نجاح الرمز/البصمة أو اختيار المستخدم، ولا تُنفَّذ إطلاقاً إن كان التطبيق مقفلاً.
- **لا صلاحيات جديدة**: مانيفست التطبيق كما هو؛ الاختصارات لا تحتاج أي صلاحية، وقائمة الاختصارات يعرضها نظام أندرويد نفسه لا التطبيق.
- الإصدار المعلن في `app.json` و`package.json`: **3.6.0**، و`versionCode` **9**.

### ١٨. ما تغيّر في 3.7.0 — ولا بيانات جديدة

هذا الإصدار **إصدار متجر فقط**: لا كود جديد، ولا صلاحية جديدة، ولا نطاق شبكة جديد، ولا نوع بيانات جديد يُجمع أو يُشارَك.

- **حزمة Google Play**: نص صفحة المتجر بالعربية والإنجليزية، وإجابات «أمان البيانات» بصيغة `CSV`، ونموذج استئناف للمراجعة — كلها في `docs/play-store/`، وكلها تعيد قول ما في هذه السياسة ولا تضيف إليه.
- **إفصاحات المتجر**: لا إعلانات ولا شراء داخل التطبيق، ولا ميزات مالية (لا منتج مالي ولا دفع ولا تحويل حقيقي)، والجمهور المعلن **١٨ سنة فأكثر** مع استبعاد التطبيق من برنامج العائلات.
- **إجابات نموذج «أمان البيانات»** تبقى كما هي حرفياً: **لا جمع ولا مشاركة ولا حساب**، والحذف من داخل التطبيق أو من إعدادات أندرويد.
- **الوصول إلى الملفات** يبقى عبر SAF وحده لكل ما يخرج من صندوق التطبيق (نسخ `.mfz` وملفات PDF)، و`MANAGE_EXTERNAL_STORAGE` غير مطلوبة إطلاقاً.
- الإصدار المعلن في `app.json` و`package.json`: **3.7.0**، و`versionCode` **10**.

### ١٩. ما تغيّر في 3.7.1 — ولا بيانات جديدة

هذا الإصدار **إصلاح بصري وهندسي فقط**: لا صلاحية جديدة، ولا نطاق شبكة جديد، ولا نوع بيانات جديد يُجمع أو يُشارَك، ولا تغيير في التشفير أو التخزين.

- **اختيار اللغة عند أول تشغيل**: نافذة تظهر **مرّة واحدة فقط** في عمر التثبيت، وتحفظ لغتك في **التخزين المحلي المشفّر للإعدادات** (`hasChosenLanguage`). لا تُرسَل لغة الجهاز ولا لغتك إلى أي مكان، ولا يظهر الاختيار ثانياً — وتغيير اللغة لاحقاً من الإعدادات فقط.
- **اتجاه الواجهة**: `RTL` للعربية و`LTR` للإنجليزية يُفرَض برمجياً من لغة التطبيق وحدها؛ لا يُقرأ ولا يُخزَّن شيء عن لغة نظام هاتفك أو تابلتك.
- **لوحة الوضع الفاتح**: ألوان وإطارات جديدة للقراءة الأوضح نهاراً — عرض فقط، ولا معالجة بيانات.
- **الشعار الموحّد**: مكوّن `BrandLogo` واحد يُرسم داخل التطبيق؛ لا يجلب صورة من الشبكة ولا يكتب أي ملف.
- **إجابات نموذج «أمان البيانات»** تبقى كما هي حرفياً: **لا جمع ولا مشاركة ولا حساب**.
- الإصدار المعلن في `app.json` و`package.json`: **3.7.1**، و`versionCode` **11**.

### ٢٠. ما تغيّر في 3.7.2 — ولا بيانات جديدة

هذا الإصدار **إصلاح جذري في السلوك لا في جمع البيانات**: لا صلاحية جديدة، ولا نطاق شبكة جديد، ولا نوع بيانات جديد يُجمع أو يُشارَك، ولا تغيير في صيغة التخزين أو التشفير.

- **قفل التطبيق برمز PIN مستقل عن البصمة**: يمكنك ضبط رمز وتفعيل القفل على أي جهاز حتى لو لم يكن فيه مستشعر بصمة أو لم تُسجَّل بصمة؛ البصمة **خيار ثانوي** يُعرض فقط إن توفّرت وكانت مسجّلة. الرمز وبصمته لا يغادران جهازك.
- **دخول فوري بلا شاشة عدّاد**: مستخدم واحد يدخل التطبيق فوراً بلا انتظار ولا شاشة تبديل مساحات؛ ولا يُحفظ أو يُرسَل أي شيء إضافي بسبب ذلك.
- **نافذة اللغة مرة واحدة**: تُحفظ في الإعدادات المحلية المشفّرة **قبل** إغلاق النافذة، فلا تعود ثانياً.
- **أسماء افتراضية مترجمة وقت العرض**: تُترجم أسماء الحسابات والتصنيفات الافتراضية بمعرّفها عند العرض فقط؛ فلا تُكتب نسخة إنجليزية داخل قاعدة بياناتك، وأي اسم عدّلته بنفسك يبقى كما هو.
- **الاتجاه**: عقد الاتجاه صار `dir` ثابتاً `'ltr'` والترتيب العربي يأتي من `flexDirection` وحده — عرض فقط، ولا يُقرأ ولا يُخزَّن شيء عن لغة نظام جهازك.
- **إجابات نموذج «أمان البيانات»** تبقى كما هي حرفياً: **لا جمع ولا مشاركة ولا حساب**.
- الإصدار المعلن في `app.json` و`package.json`: **3.7.2**، و`versionCode` **12**.

### ٢١. ما تغيّر في 3.8.0 — ولا بيانات جديدة

هذا الإصدار **إصدار قدرات كاملة محلية**: لا صلاحية جديدة، ولا نطاق شبكة جديد، ولا نوع بيانات جديد يُجمع أو يُشارَك، ولا تغيير في صيغة التخزين القائمة. وكل ما أضيف يعزّز مبدأ «على جهازك وحده» ولا يستثني منه:

- **مغلّف مفاتيح القاعدة (اختياري صريح)**: يمكنك تفعيل تشفير مغلّف لمفاتيح قاعدة `SQLite` بمفتاح مشتق من رمز الدخول **وعامل جهاز** محفوظ في `Android Keystore`. التفعيل **اختياري صريح** (علم `keyEnvelopeV1` مطفأ افتراضاً)، ومفاتيحك الأصلية لا تُستبدل ولا تُعاد توليدها — فالتراجع يبقى ممكناً. الرمز والمفتاح والجهاز لا يغادرون جهازك في أي مسار.
- **منع النقل بالكابل والنسخ السحابي**: قواعد استخراج البيانات المولّدة وقت البناء (`dataExtractionRules`) تستثني صراحةً كل نطاقات تخزين التطبيق من النسخ الاحتياطي السحابي ومن النقل بين الأجهزة (الكابل) على أندرويد 12 وأحدث — أي **صفر بيانات تُنسخ أو تُنقل**، وهذا حزام أمان ثانٍ فوق `allowBackup=false` المعطّل أصلاً.
- **النسخ الاحتياطي الذرّي والتذكير**: الكاتب الذرّي عبر `SAF` لا يستبدل نسخة قديمة إلا بعد كتابة نسخة جديدة والتحقق منها (ترويسة و`HMAC`) بالكامل؛ والتذكير بالنسخ **دالة محلية حتمية على جهازك** — لا خادم ولا حساب ولا إشعارات دفع، ولا يُقترح التذكير إلا إذا كان المجلد الممنوح قابلاً للكتابة فعلاً.
- **كاش الجلسة الذاكري**: الكاش الجديد **في الذاكرة فقط** (لا على القرص ولا في `AsyncStorage`)، ويُفرغ **مزامنةً** عند القفل أو خروج التطبيق إلى الخلفية أو تبديل المساحة — فلا يبقى أي سرّ مفكوك التشفير بعد القفل.
- **البحث العربي المُطبَّع**: التطبيع والفهرس المعكوس يُحسبان **على جهازك فقط** لأجل البحث، والبيانات الأصلية في قاعدتك لا تُعدَّل ولا تُنسخ إلى أي جهة.
- **أسعار الصرف المتعددة**: بنية جديدة تجلب الأسعار وتتفق بينها محلياً؛ **لا نطاق شبكة جديد** — المصدر الحالي هو نفسه صفحة الأسعار العامة (`sp-today.com`) بطلب HTTPS بلا حساب ولا معرّف، وبقيت العودة لآخر سعر صالح عند الفشل. حارس إعادة التقييم (حذف الأصفار) **لا يطبق شيئاً تلقائياً** — أي تغيير عملة يحتاج تأكيدك الصريح.
- **المساعد الإحصائي المحلي**: التحليلات الست (تدفق الإنفاق، الفئات، الحرق اليومي ومسار الكفاية، الالتزامات المتكررة، الشذوذات، متابعة الموازنات) **تعمل بلا إنترنت 100%** — تقرأ سجلاتك من جهازك فقط، ولا يُرسل أي مبلغ أو تصنيف أو نتيجة إلى أي مكان، ولا توجد أي خدمة تحليل خارجية.
- **إجابات نموذج «أمان البيانات»** تبقى كما هي حرفياً: **لا جمع ولا مشاركة ولا حساب**.
- الإصدار المعلن في `app.json` و`package.json`: **3.8.0**، و`versionCode` **13**.

### ٢٢. ما تغيّر في 3.8.1 — ولا بيانات جديدة

هذا إصدار **ضبط وإثبات** لا إضافة قدرات: لا صلاحية جديدة، ولا نطاق شبكة جديد، ولا نوع بيانات جديد، ولا تغيير في صيغة التخزين أو التشفير. كل ما فيه تحسين للواجهة والتخطيط، وتحقّق فعلي على أجهزة:

- **جولة التحقّق السحابي لإصدار 3.8.1 — ما جرى فعلاً**: شُغّلت ثماني شخصيات على محاكيات أجهزة: **الشخصيات العربية الأربع** نفّذت المرور وجمعت لقطات وأفعالاً، وأكملت **واحدة** منها تقريراً كاملاً، والثلاث الأخرى توقفت عند كتابة التقرير؛ و**الشخصيات الإنجليزية الأربع لم تبدأ إطلاقاً**؛ والسبب الوحيد أن مزوّد `OpenRouter` المجاني رفض معرّف الموديل (`unrecognized_model`). والحزمة المفحوصة كانت `3.8.0` لا `3.8.1`. **لا يُجمع ولا يُرسَل أي شيء** لأجل هذا الفحص، فهو فحص تطوير على أجهزة الاختبار لا ميزة في التطبيق، ولا ندّعي منه تغطية كاملة.
- **بطاقة الرصيد بهوية الذهب الطارئ في الوضع الفاتح وحده**: تدرّج `#EBF3EF ← #E3ECE6 ← #F7F1E1` مع إطار ذهبي `#C9A449` وتباين **AAA** حسب WCAG — **تغيير بصري فقط**؛ لا يُقرأ ولا يُخزَّن ولا يُرسَل أي بيانات بسبب اللون، والوضع الداكن `Royal Emerald` **لم يتغير**.
- **إصلاحات تخطيط اللوحي (`1280×800`)**: نماذج تتفادى لوحة المفاتيح فلا تحجب الحقل الذي تكتب فيه، وحواف آمنة لشريط الإيماءات حول أزرار النسخ والاستعادة — **تحسين عرض ولمس فقط**.
- **أهداف لمس 48dp**: رُفع الحدّ الأدنى لهدف اللمس في `Chip` و`Segmented` إلى **48dp** — تجربة لمسية أدقّ، وبلا أي بيانات جديدة.
- **وثيقة «مفتاح الاسترداد الطوارئ» (`docs/09-recovery-key.md`)**: مواصفة معيارية **مجمّدة** لإصدار `3.9.0` القادم. هذه الوثيقة **توثيق فقط ولا كود فيها**، ولا تغيّر أي شيء في هذا الإصدار: لا مفاتيح جديدة تُنشأ، ولا بيانات تُخزَّن، ولا خادم ولا مزامنة. وحدودها المعلنة أن المفتاح المطبوع **سرّ مادي على الورق** — من يقرأه يستطيع محاولة فك التغليف، والحماية الحقيقية تكون بحفظ الورقة في مكان خاص.
- **إجابات نموذج «أمان البيانات»** تبقى كما هي حرفياً: **لا جمع ولا مشاركة ولا حساب**.
- الإصدار المعلن في `app.json` و`package.json`: **3.8.1**، و`versionCode` **14**.

### ٢٣. ما تغيّر في 3.9.0 — مفتاح استرداد على ورقك وحده، ولا بيانات جديدة

هذا إصدار **ميزة استعادة محلية**: لا صلاحية جديدة، ولا نطاق شبكة جديد، ولا نوع بيانات جديد يُجمع، ولا خادم ولا مزامنة.

- **مفتاح الاسترداد الطوارئ صار يعمل**: التطبيق يولّد **مفتاحاً مطبوعاً** من ٤٠ محرفاً (`Base32 Crockford`، ٨ مجموعات × ٥ محارف مع تدقيق `mod-37`) **تعرضه عليك مرة واحدة** لتكتبه على ورق. المفتاح **لا يُرسل إلى أي جهة** ولا يُخزَّن كصورة ولا يُمسح بـ`QR` (لا كاميرا)، ولا يخرج من جهازك شيء منه. المفتاح هو **سرّ مادي على الورق** وأنت وحدك من يحفظه.
- **أين تُحفظ الفتحة المشفّرة؟** داخل مخزن الجهاز الآمن (`expo-secure-store`) سجلّ واحد لكل مساحة، مشفّراً بـ`PBKDF2-HMAC-SHA256` (100,000 دورة) ← `HKDF-SHA256` ← `AES-256-CTR` + `HMAC-SHA256`. **لا يمرّ عبر قاعدة البيانات المشفّرة ولا يُرسل إلى أي مكان**، والفتحة **مستقلة عن مفتاح الجهاز** فتعمل على هاتف بديل.
- **ما يُدخله المستخدم عند الاستعادة**: الـ٤٠ محرفاً. يُطبَّع الإدخال محلياً (أرقام عربية-هندية/فارسية، حروف صغيرة، محارف اتجاه، فواصل) ويُدقَّق `mod-37` **قبل** أي اشتقاق، فلا استنزاف ولا إرسال.
- **بوابة `PIN` فقط**: التوليد والتدوير والإبطال تُرفض بلا رمز صحيح صريح، ولا بصمة في أي مسار من مسارات المفتاح. وتذكير الاختبار السنوي **اختياري ومطفأ افتراضياً**، وداخل التطبيق فقط — **لا إشعار نظام خارجي**.
- **إجابات نموذج «أمان البيانات»** تبقى كما هي حرفياً: **لا جمع ولا مشاركة ولا حساب**.
- الإصدار المعلن في `app.json` و`package.json`: **3.9.0**، و`versionCode` **15**.

### ٢٤. ما تغيّر في 3.9.2 — إصلاحات استخدام فقط، ولا بيانات جديدة ولا صلاحية جديدة

هذا إصدار **إصلاحات نظامية**: لا صلاحية جديدة، ولا نطاق شبكة جديد، ولا نوع بيانات جديد يُجمع، ولا خادم ولا مزامنة ولا حساب. إجابات نموذج «أمان البيانات» تبقى كما هي حرفياً: **لا جمع ولا مشاركة ولا حساب**. وما يراه المستخدم:

- **اللغة تُسأل مرة واحدة:** الاختيار يُحفظ في مفتاح محلي صغير (`mahfazati.locale.chosen.v1`) إلى جانب مفتاح اللغة القائم — **نصّان فقط، بلا أي بيانات شخصية** ولا خروج من الجهاز.
- **جلسة بصمة واحدة لكل مستخدم:** حالة «تم التحقق» تُحفظ في **ذاكرى التطبيق فقط (`RAM`)**، **لا تُكتب على القرص إطلاقاً**، وتُصفَّر عند الخمول/الخلفية/تبديل المستخدم/تعطيل القفل. البصمة و`PIN` منفصلان، والعتاد يبقى اختيارياً.
- **ديون المستخدم كلها في مكان واحد:** الشاشة تقرأ ديون مساحات المستخدم **محلياً** من مفاتيحها المشفّرة لفك عرضها مجمّعة. هذه **قراءة محلية فقط** بلا إرسال، وكل مساحة تبقى معزولة بمفتاحها. **إجمالي ثروة المستخدم** = أرصدة مساحاته + صافي ديونه مرة واحدة، ويُعرض على الشاشة وحدها.
- **تقويم وغلاف لوحة مفاتيح ونوافذ موحّدة:** تحسينات عرض/إدخال فقط — لا تفتح كاميرا ولا ميكروفون ولا صوراً، ولا تُنتج ملفاً غير مشفّر جديداً.
- **معاينة التقرير قبل المشاركة:** التطبيق يعرض التقرير **داخل الشاشة** أولاً، ولا تخرج أي نسخة (PDF/CSV) إلا بقرار صريح من زر «مشاركة»، ومع «إخفاء المبالغ» يبقى شرط إثبات الحضور قائماً قبل الإنتاج.
- **قفل تلقائي صارم ونافذة رمز مركّزة:** لا بيانات جديدة إطلاقاً — التغيير في **توقيت** القفل و**موضع** النافذة فقط. وضع «فوري عند الخلفية» يُنهي الجلسة بمجرد الخروج، وفتحٌ برمز `PIN` لا يُستأنف بعد إعادة التشغيل، والوسيلة الوحيدة المحفوظة هي وقت آخر فتح (مفتاح صغير بلا أي بيانات مالية).
- **معاينة قبل كل تصدير:** كشف الديون والحركات المحددة وتقرير الشهر و`CSV` تُعرض **داخل الشاشة** قبل أي كتابة أو مشاركة؛ والاستثناء الوحيد النسخة المشفّرة `.mfz` التي تبقى عبر منتقي النظام `SAF` مباشرة — فلا نسخة صريحة جديدة ولا بيانات تُرسل.
- **إغلاق النوافذ عند الخروج:** كل نافذة منبثقة (رمز/معاينة/استرجاع) تُغلق فور خروج التطبيق، فلا يبقى حقل رمز أو معاينة مالية فوق بوابة القفل.
- الإصدار المعلن في `app.json` و`package.json`: **3.9.2**، و`versionCode` **17**.

---

<!-- ENGLISH -->

## Privacy Policy — English

### One-line summary

**Mahfazati collects nothing, transmits nothing, and shares nothing. Everything you enter stays encrypted on your own phone, and neither the developer nor any server can access it.**

### 1. Data we never collect

The app does not collect or transmit off your device — directly or on your behalf — any of the following:

- Name, email address, phone number, or any personal identifier.
- Financial data: account balances, transactions, debts, savings, budgets.
- Receipt or invoice photos attached to transactions.
- Usage history, analytics, statistics, or crash reports.
- Advertising ID, device identifier, or geographic location.
- Contacts, photos, or files beyond what you explicitly pick through the system picker.
- Your unlock PIN itself — it is stored only as a hash, never transmitted, never logged.

**The app contains no:** ads, tracking, analytics SDKs, social-media SDKs, crash-reporting tools, or any third-party SDK that collects data.

### 2. Where your data lives and how it is protected

- **Locally on your device only**, inside the app's private, sandboxed storage.
- **Fully encrypted** with **AES-256** (CTR mode with HMAC-SHA256 authentication) before anything is written to disk; financial data is never stored in readable form.
- **The database in 3.5.0**: a single `SQLite` file inside the **private app sandbox**, built on **standard `expo-sqlite`** with `WAL` journaling and foreign keys enabled. Encryption is **column-level**: every amount, name and note is sealed on its own with `AES-256-CTR` + `HMAC-SHA256`, and a per-row `row_mac` detects tampering.
- **SQLCipher is not used at all**, and no new native database or crypto library is added: all encryption happens inside the app with Expo's own modules.
- **What does not change:** nothing is uploaded anywhere, there is no cloud sync, and no server ever receives the file. The database file stays on your device, and its keys (`…sqlite.enc` / `…sqlite.mac` / `…sqlite.keyid`) **never leave `SecureStore`** and are never sent to us.
- **The key is held in the device's Android Keystore**, never exported and never sent to us.
- **Receipt images** are compressed and encrypted through the same path before being saved into the app's private folder.
- **Android cloud backup is disabled** (`allowBackup=false`), so your data is never uploaded to Google servers.
- **Extra hardening**: screenshot and screen-recording blocking (`FLAG_SECURE`), a dual PIN + biometric lock, auto-lock after absence, and a hidden-amounts mode.
- **Launcher shortcuts (3.6.0)**: four long-press shortcuts (expense · income · transfer · search), each of them **only a deep link** that opens an in-app screen. The link **carries no amount, no note and no save command**, requests no permission and opens no network connection; the destination is held **in the app's memory only** and never written to disk, and while the app is locked nothing is shown before the PIN or biometric check succeeds.

### 3. Dual lock: PIN + biometrics

This section covers the **app door only**, and is deliberately precise because Google Play asks about it.

| Item | Actual implementation |
|---|---|
| PIN format | 4 to 6 digits, chosen by you |
| How it is stored | **The PIN itself is never stored.** Only its hash: `PBKDF2-HMAC-SHA256`, **100,000 rounds**, with a **random 16-byte salt**. A legacy 4,000-round record is accepted, then transparently upgraded to 100,000 |
| Where it is stored | In **Keystore-backed `SecureStore`** under `mahfazati.pin.v1`, with `WHEN_UNLOCKED_THIS_DEVICE_ONLY` (not copied to another device) |
| What the record holds | Salt, hash, round count, creation time — **no PIN, no plaintext secret** |
| Biometric unlock | Optional, performed by the Android OS via `LocalAuthentication`; the app never sees or stores biometric data and never reads your fingerprints |
| Anti-guessing | **5 wrong attempts ⇒ escalating lockout: 30 seconds, then 2 minutes, then 10 minutes.** The counter lives in `SecureStore` and contains no secret |
| Leaving the device | **Never.** Not sent to any server, not written to logs, not included in any export or backup |

**Honest limits:** the lock stops someone who picks up your unlocked phone from reading your numbers. It is **not** the database key — the database is protected by a separate Android Keystore key. If the device itself is unlocked or rooted, the real boundary is your **device screen lock**, not the app PIN.

### 4. `.mfz` backups — exactly what they are, and their honest limits

When you tap "export encrypted backup", the app produces one file with the **`.mfz`** extension. It is a **plaintext JSON container** (you can open it in any text editor and read its header), whose payload is encrypted:

```
format:        "mfz1"
version:       1             ← kept only for older readers
formatVersion: 2
kdf:           "PBKDF2-HMAC-SHA256"
kdfIterations: 150000        ← read from the file when decrypting, never assumed
salt:          16 bytes (32 hex) ← random per file
iv:            16 bytes (32 hex) ← random per file
mac:           32 bytes (64 hex) ← HMAC-SHA256 over iv:ciphertext
data:          payload: AES-256-CTR, then HMAC-SHA256 (encrypt-then-MAC)
profileId / profileName / exportedAt
```

- **The key is derived from the backup passphrase, not the app PIN**: `PBKDF2-HMAC-SHA256(passphrase, salt, 150000 rounds, 32 bytes)`. Since 3.4.0 the passphrase is **separate from the app PIN**: **at least 8 characters, letters and digits**, symbols recommended. Reusing the app PIN is an **explicit opt-in shown with a warning** that a short numeric PIN is offline-guessable. The iteration count is far higher than the PIN record's because this file leaves the device, and older 12,000-iteration files still open.
- **The header is not secret, by design**: carrying the salt, round count and IV inside the file is exactly what lets it restore **after a PIN change and on another phone**, with no server and no external key registry.
- **Authenticated before decryption**: changing a single byte breaks the comparison, and the comparison is **constant-time**. A wrong PIN and a tampered file return the **same error**, so nothing can be learned from the difference.
- **Round cap**: a crafted header claiming a huge round count is rejected (1,000,000 cap) to prevent a denial-of-service file.

**The honest limit of this design:** a 4–6 digit PIN means only **10,000 to 1,000,000 possibilities**. Anyone who steals the file can try them **offline and without limits**, and 150,000 iterations raise the cost per guess but **do not make a short PIN strong** — a single machine with a GPU may exhaust a 6-digit PIN space in hours, not years. That is exactly why 3.4.0 moves the default to a **backup passphrase** of at least 8 characters with letters and digits:

- **No server, no key escrow, no developer recovery.** Lose the PIN and the file is unreadable; no one — including us — can open it.
- Practical advice: keep a **strong device screen lock**, never send an `.mfz` over chat or email to a channel you do not trust, and store it somewhere private. The file protects you from casual observers, not from an adversary who holds the file and patience.

### 5. The `Mahfazati` folder and storage access

- **You** create or pick the folder once through **Android's StorageAccessFramework (SAF)** — the system folder picker.
- Afterwards the app stores only the **tree URI you granted**, and touches files through `content://` URIs inside that folder.
- **The app requests no broad device-storage access**: `MANAGE_EXTERNAL_STORAGE` **does not exist in the app at all**, and the legacy storage permissions (`READ_EXTERNAL_STORAGE` / `WRITE_EXTERNAL_STORAGE`) are **removed at build time** (inside `blockedPermissions`). SAF access **requires no manifest permission**.
- Only two kinds of files are written there: encrypted `.mfz` backups on your request, and exported `PDF` files — and only after you have granted the folder.
- **The app's own database is never written there**: it stays encrypted in private app storage. The folder is an output/backup destination only.
- **Be aware**: the folder is visible to you (and to any app with access to it). `.mfz` files are encrypted; `PDF` files are plaintext by nature — see section 9.

### 6. Network access and exchange rates

The app **works fully offline**. The only network use is reading a public rate page:

| Item | Detail |
|---|---|
| Source | A public Syrian market page (`sp-today.com`) publishing parallel-market rates |
| Second source (optional) | A plain HTTPS read of the public GitHub Releases API `https://api.github.com/repos/qusaykhadour/mahfazati/releases`, used **only** for the optional update check — no account, no access token, no identifier |
| Disabling the update check | **You can disable the update check in Settings**; while it is off, the app makes no request to `api.github.com` at all |
| Updates and installation | **The app never downloads or installs an APK**: it only opens the official release page in the browser, and installing stays a manual action you take outside the app |
| What is sent | **An ordinary HTTPS GET** to read the page, carrying a fixed `User-Agent` header (and `Accept: text/html` for the rate request) and nothing else. No account, no sign-in, no cookie, no access token, no device identifier, no advertising ID, no amounts or account names, no analytics middleware |
| What the remote side can see | Whatever any website sees: your connection's IP address and standard HTTP metadata (approximate browser type). That is a property of the network, not a feature of the app |
| When it happens | When you tap the refresh button, or — if you enable the option — **at most one silent attempt per day**. Nothing else |
| On failure | Cached (previous) rates are kept and the app keeps working; a failure never wipes or blocks anything |
| Response limits | **2 MB** response cap, `Content-Type` check, **anomalous-jump rejection**, and a fallback to the **last valid price** on any failure |
| Full alternative | Enter rates manually and never use the network at all |
| What we never do | We never send your figures, and we never ask any server for an account or a sync; **the project has no server to begin with** |

### 7. Permissions and why

| Permission | Purpose | Note |
|---|---|---|
| `INTERNET` | Read the exchange-rate page only on your request | Effectively optional — the app works without it |
| `USE_BIOMETRIC` / `USE_FINGERPRINT` | App unlock via fingerprint/face | Handled inside the OS; we never see biometric data |
| `VIBRATE` | Local notifications | Never leaves the device |
| `POST_NOTIFICATIONS` | Debt and recurring reminders | Fully local and can be disabled |

**Deliberately blocked permissions** (not present in the app at all, removed at build time): camera, microphone, external storage (`READ`/`WRITE_EXTERNAL_STORAGE`), overlay windows, **all-files access (`MANAGE_EXTERNAL_STORAGE`)**, location, contacts, SMS, call log, advertising.

Picking a receipt photo uses the **system photo picker**, which hands the app only the image you chose — no permanent access to your gallery. The `Mahfazati` folder is granted through **SAF** with no manifest permission at all (section 5).

### 8. PDF exports and hidden amounts

- `PDF` files are generated **locally on your device** by `expo-print` — no upload, no server-side rendering, no external service.
- With **hidden amounts** mode on, the app does not silently produce a file (PDF or CSV) containing real numbers: it requires **PIN or biometric proof on a dedicated confirmation screen first**, keeps the amounts masked in the preview, and exports nothing — and leaves no temporary file — if you decline or the proof fails. The guard and the privacy overlay are **on-device only**; nothing is uploaded.
- After creation the file is shared through the system share sheet and may be copied into the `Mahfazati` folder **if you granted it**; the temporary cache file is then **deleted immediately** in a `finally` block, so no plaintext financial PDF lingers in app storage.
- Export size is capped (up to **300 transactions** per file) so statements stay readable and printable.
- **Explicit warning**: a `PDF` is **not encrypted**. Whoever holds the file reads every number. Treat it as a sensitive document.

### 9. No sharing, no selling, no transfer

We do not sell, share, or transfer your data to any third party, because **we never hold your data in the first place**. There is no project server, no cloud database, and no user account.

### 10. Deletion and full control

- You can delete any transaction, account, debt, or receipt at any time inside the app.
- **Full wipe** in Settings permanently erases all encrypted data, internal backups, receipts, and keys from the device.
- **Uninstalling the app deletes all of its data** — export a backup first if you want to keep it.
- **Files you exported yourself** (`.mfz` or `PDF` in the `Mahfazati` folder, or anything you shared) remain yours outside the app; delete them from your file manager if you wish.
- There is no "data deletion request" to file, because we keep no data about you.

### 11. Children

The app is a general-purpose finance tool that collects no user data, so it collects no data from children, and it contains no ads, in-app purchases, or inappropriate content.

### 12. Changes to this policy

Any material change bumps the version number, is documented in the public repository's `CHANGELOG.md`, and gets a new effective date.

### 13. Contact

Privacy questions: **qusay.khadoor@gmail.com**

### 14. What changed in 3.4.0 — and no new data collected

This release **collects no new data**, adds no SDK and widens no permission:

- **Stronger key derivation**: new `.mfz` files use `PBKDF2-HMAC-SHA256` with **150,000 iterations** (`formatVersion: 2`, `kdfIterations` in the header), and the PIN record uses **100,000 rounds** with a transparent upgrade of old 4,000-round records. Files written by 3.2.x / 3.3.0 with 12,000 iterations remain readable.
- **Backup passphrase separate from the app PIN** (at least 8 characters, letters and digits); reusing the PIN is an explicit opt-in behind a warning.
- **Escalating lockout** after 5 failures: 30 seconds → 2 minutes → 10 minutes, with the counter in `SecureStore` and no secret in it.
- **Export guard**: a plaintext PDF or CSV carrying real figures while hidden-amounts mode is on requires **PIN or biometric proof** first, with amounts masked in the preview. The guard and the privacy overlay are **on-device only** and nothing is uploaded.
- **Rate hardening**: 2 MB response cap, `Content-Type` check, anomalous-jump rejection, and a fallback to the last valid price.
- **Optional device-compatibility key mode** with an explicit warning, and an **optional update check over `api.github.com`** that can be disabled in Settings and never downloads or installs an APK.
- Declared version in `app.json` and `package.json`: **3.4.0**, `versionCode` **7**.

### 15. What changed in 3.5.0 — and no new data collected

This release **collects no new data**, adds no SDK, widens no permission and adds no network scope:

- **The storage engine is now encrypted `SQLite`**: one file inside the private app sandbox, on **standard `expo-sqlite`**, with `WAL` journaling and foreign keys enabled.
- **Column-level encryption**: every sensitive value (amount, name, note) is sealed on its own with `AES-256-CTR` + `HMAC-SHA256`, plus a per-row `row_mac`.
- **No SQLCipher and no new native libraries**: nothing is added to the bundle, which stays on `arm64-v8a` and compatible with 16 KB memory pages.
- **Keys live in `SecureStore`**: `mahfazati.profile.<spaceId>.sqlite.enc.v1`, `.mac.v1` and `.keyid.v1` — never written into the database or any file, and never leaving the device.
- **Non-destructive migration**: the old JSON stays **read-only** in 3.5.0, balances and row counts are verified with `BigInt`, and any failure or interruption returns you to the intact legacy store.
- **A disclosed trade-off**: `amount_sort_minor` holds a sortable numeric value protected by `row_mac` (edits are detected and rejected), which is what keeps reports fast without decrypting every row.
- **Networking is unchanged, literally**: exactly two optional scopes — `sp-today.com` for a public rate page via a `GET` with no cookie, no identifier and no user data, and `api.github.com` for an optional update check that **can be disabled in Settings** and never downloads or installs an APK. Everything else is local-only.
- **The full wipe is now verified**: it enumerates every app key, deletes them, re-reads the list and **asserts nothing remains** — a surviving key reports a failure instead of a false "erased" screen.
- Declared version in `app.json` and `package.json`: **3.5.0**, `versionCode` **8**.

### 16. What changed in 3.6.0 — and no new data collected

This release **collects no new data**, adds no SDK, widens no permission and adds no network scope:

- **The Royal Emerald identity**: one palette and shared design tokens — a visual change only, with no change to storage, encryption or migration.
- **A tablet layout**: a Navigation Rail on tablets and a Master-Detail split on wide screens — presentation only, no new data processing.
- **Four launcher shortcuts** (expense · income · transfer · search): each one is **only a deep link** into an in-app screen. It **carries no amount, no note and no save command**, requests no permission, opens no network connection and records nothing automatically — saving stays an explicit tap inside the form.
- **The lock still gates every screen**: the destination coming from a shortcut is held **in the app's memory only** (never `AsyncStorage`, never `SecureStore`), is consumed once after a successful PIN/biometric check or user selection, and is never executed while the app is locked.
- **No new permissions**: the app manifest is unchanged; shortcuts need no permission at all, and the shortcut list itself is drawn by Android, not by the app.
- Declared version in `app.json` and `package.json`: **3.6.0**, `versionCode` **9**.

### 17. What changed in 3.7.0 — and no new data collected

This is a **store-only release**: no new code, no new permission, no new network scope and no new data type collected or shared.

- **The Google Play package**: the bilingual listing text, the data-safety answers as a CSV and the reviewer-appeal template all live in `docs/play-store/`; each of them restates this policy and adds nothing to it.
- **Store declarations**: no ads and no in-app purchases, no financial features (no financial product, no real payment and no real transfer), and a declared **18+ audience** with the app excluded from the Families programme.
- **The data-safety answers** stay exactly as they are: **nothing collected, nothing shared, no account**, with deletion from inside the app or from Android settings.
- **File access** stays SAF-only for anything that leaves the app sandbox (`.mfz` backups and PDF files), and `MANAGE_EXTERNAL_STORAGE` is never requested.
- Declared version in `app.json` and `package.json`: **3.7.0**, `versionCode` **10**.

### 18. What changed in 3.7.1 — and no new data collected

This is a **visual and layout release only**: no new permission, no new network scope, no new data type collected or shared, and no change to encryption or storage.

- **A language chooser on the very first launch**: it appears **once in the lifetime of an installation** and stores your choice in the **local, encrypted settings store** (`hasChosenLanguage`). Neither your language nor your device locale is sent anywhere, the chooser never appears again, and any later change happens in Settings.
- **Interface direction**: `RTL` for Arabic and `LTR` for English are derived in code from the app language alone; nothing about your phone's or tablet's system language is read or stored.
- **A light palette**: new colours and card borders for better daytime readability — presentation only, no data processing.
- **One shared logo**: a single `BrandLogo` component drawn inside the app; it fetches nothing from the network and writes no file.
- **The data-safety answers** stay exactly as they are: **nothing collected, nothing shared, no account**.
- Declared version in `app.json` and `package.json`: **3.7.1**, `versionCode` **11**.

### 19. What changed in 3.7.2 — and no new data collected

This is a **root-cause behavioural fix, not a data change**: no new permission, no new network scope, no new data type collected or shared, and no change to the storage format or the encryption.

- **The app lock is PIN-based and does not require a biometric sensor**: you can set a PIN and enable the lock on any device, even one with no fingerprint hardware or nothing enrolled; the fingerprint/face row is an **optional second layer** offered only when the hardware exists and is enrolled. Neither the PIN nor its hash leaves your device.
- **Instant entry, no countdown screen**: a single user enters the app immediately, with no waiting and no space-switcher screen; nothing extra is stored or transmitted because of it.
- **The language chooser appears once**: it is persisted in the local, encrypted settings **before** the window closes, so it never returns.
- **Default names translated at display time**: the default account and category names are translated by their stable id only when rendered; no English copy is written into your database, and any name you edited yourself stays exactly as typed.
- **Direction**: the contract now returns `dir: 'ltr'` always and derives the Arabic order from `flexDirection` alone — presentation only; nothing about your device locale is read or stored.
- **The data-safety answers** stay exactly as they are: **nothing collected, nothing shared, no account**.
- Declared version in `app.json` and `package.json`: **3.7.2**, `versionCode` **12**.

### 20. What changed in 3.8.0 — and no new data collected

This is an **entirely local capabilities release**: no new permission, no new network scope, no new data type collected or shared, and no change to the existing storage format. Everything added here strengthens the “on your device alone” principle rather than making an exception to it:

- **An optional, explicit key envelope**: you can enable a wrapper around your `SQLite` database keys under a key derived from your unlock PIN **plus a device factor** held in the **Android Keystore**. Enabling is an **explicit opt-in** (the `keyEnvelopeV1` flag is off by default), and your original keys are never replaced or regenerated, so a rollback stays possible. The PIN, the keys and the device factor never leave your device on any path.
- **No cable transfer and no cloud backup**: the data-extraction rules generated at build time (`dataExtractionRules`) explicitly exclude every app-storage domain from cloud backup and from device-to-device (cable) transfer on Android 12 and newer — **zero data copied or transferred**. This is a second belt over the already-disabled `allowBackup=false`.
- **Atomic backups and the nudge**: the atomic `SAF` writer never replaces an old backup until the new one is fully written and verified (header and `HMAC`); and the backup nudge is a **deterministic local function on your device** — no server, no account and no push service — and it is only offered when the granted folder is actually writable.
- **A memory-only session cache**: the new cache lives **in RAM only** (never on disk, never in `AsyncStorage`) and is flushed **synchronously** on lock, on backgrounding and on space switch — no decrypted secret survives the lock.
- **Normalised Arabic search**: normalisation and the inverted index are computed **on your device only** for search; your original data in the database is never modified or copied anywhere.
- **Multi-source exchange rates**: a new structure fetches and reconciles rates locally; **no new network scope** — the current source is still the same public rate page (`sp-today.com`) over a plain HTTPS request with no account and no identifier, and the last-valid-price fallback remains. The currency-reform guard (zero-stripping) **never applies anything automatically** — a currency change requires your explicit confirmation.
- **The local statistical assistant**: all six analyses (spending flow, categories, daily burn and runway, recurring obligations, anomalies, budget tracking) run **100% offline** — they read your records on your device only, no amount, category or result is sent anywhere, and there is no external analytics service.
- **The data-safety answers** stay exactly as they are: **nothing collected, nothing shared, no account**.
- Declared version in `app.json` and `package.json`: **3.8.0**, `versionCode` **13**.

### 21. What changed in 3.8.1 — and no new data collected

This is a **hardening and proof release**, not a capabilities release: no new permission, no new network scope, no new data type, and no change to the storage format or the encryption. Everything in it is interface and layout work plus a real device verification pass:

- **Cloud QA pass for 3.8.1 — what actually happened**: eight personas were launched on device emulators. The **four Arabic personas** ran the walk-through and collected screenshots and actions; **one** produced a complete report and the other three stopped at the report-writing step. The **four English personas never started**. The single cause was the free `OpenRouter` provider rejecting the model id (`unrecognized_model`). The package actually audited was `3.8.0`, not `3.8.1`. **Nothing is collected or transmitted** for this pass — it is development verification on test devices, not a feature of the app — and no full-coverage claim is made from it.
- **An emergency-gold balance card in light mode only**: a `#EBF3EF → #E3ECE6 → #F7F1E1` gradient with a `#C9A449` gold border and **AAA** WCAG contrast — a **visual change only**; no data is read, stored or transmitted because of a colour, and the dark `Royal Emerald` mode is **unchanged**.
- **Tablet layout fixes (`1280×800`)**: forms that avoid the keyboard so the field you type in is never hidden, and gesture-bar-safe padding around the backup and restore buttons — **presentation and touch only**.
- **48dp touch targets**: the minimum touch target for `Chip` and `Segmented` is now **48dp** — a more precise touch experience, with no new data.
- **The Emergency Recovery Key specification (`docs/09-recovery-key.md`)**: a **frozen** normative spec for the upcoming `3.9.0`. This document is **documentation only and contains no code**; it changes nothing in this release — no new key is created, nothing new is stored, and there is no server and no sync. Its stated limit is that a printed key is a **physical secret on paper**: whoever reads it can attempt to unseal the wrap, so the real protection is keeping the paper somewhere private.
- **The data-safety answers** stay exactly as they are: **nothing collected, nothing shared, no account**.
- Declared version in `app.json` and `package.json`: **3.8.1**, `versionCode` **14**.

### 22. What changed in 3.9.0 — a recovery key on your paper alone, no new data

This is a **local recovery feature** release: no new permission, no new network scope, no new data type collected, and no server and no sync.

- **The Emergency Recovery Key now works**: the app generates a **printed key** of 40 characters (`Base32 Crockford`, 8 groups × 5 characters with a `mod-37` check) and **shows it to you once** so you can write it on paper. The key is **never transmitted anywhere**, never stored as an image and never scanned by `QR` (there is no camera), and nothing of it leaves your device. The key is a **physical secret on paper**, and you alone hold it.
- **Where is the sealed slot kept?** In the device secure store (`expo-secure-store`), one record per space, sealed with `PBKDF2-HMAC-SHA256` (100,000 rounds) → `HKDF-SHA256` → `AES-256-CTR` plus `HMAC-SHA256`. It **never passes through the encrypted database and is never sent anywhere**, and the slot is **independent of the device key**, so it works on a replacement phone.
- **What you type during recovery**: the 40 characters. Input is normalised locally (Arabic-Indic and Persian digits, lowercase, bidi marks, separators) and checked with `mod-37` **before** any derivation, so nothing is burned and nothing is sent.
- **PIN-only gate**: provisioning, rotation and revocation are refused without an explicit correct PIN, and biometrics are absent from every path of the key. The yearly test reminder is **opt-in and off by default**, and it lives **inside the app only** — never an external system notification.
- **The data-safety answers** stay exactly as they are: **nothing collected, nothing shared, no account**.
- Declared version in `app.json` and `package.json`: **3.9.0**, `versionCode` **15**.

### 23. What changed in 3.9.2 — usage fixes only, no new data and no new permission

This is a **systemic-fixes release**: no new permission, no new network scope, no new data type collected, no server, no sync and no account. The Play Console data-safety answers stay exactly as written: **nothing collected, nothing shared, no account**. What the user sees:

- **The language is asked once:** the choice is stored in a small local key (`mahfazati.locale.chosen.v1`) next to the existing locale key — **two strings, no personal data**, and nothing leaves the device.
- **One biometric session per user:** the verified state lives in **app memory (`RAM`) only**, is **never written to disk**, and is cleared on idle, background, user switch or disabling the lock. Biometrics and `PIN` stay separate, and hardware stays optional.
- **All of the user's debts in one place:** the screen reads the user's spaces **locally** from their own encrypted keys to show the debts together. This is a **local read only** — nothing is sent, and every space stays isolated by its own key. **User total wealth** = the balances of those spaces plus the user's net debts once, shown on screen only.
- **Calendar, keyboard container and unified dialogs:** display/input improvements only — they open no camera, microphone or photos, and produce no new plaintext file.
- **Preview before sharing:** the app shows the report **on screen** first, and no PDF/CSV leaves the device except through an explicit **Share** button; with `hideAmounts` on, proof of presence is still required before a file is produced.
- **Strict auto-lock and a centred PIN window:** no new data at all — only *when* the gate closes and *where* the window sits. "Immediately on background" ends the session as soon as you leave, a `PIN` unlock is not resumed after a restart, and the only stored value is the last unlock time (a tiny key with no financial data).
- **Preview before every export:** the debts statement, selected movements, the monthly report and the `CSV` are shown **on screen** before any file is written or shared; the only exception is the encrypted `.mfz` backup, which keeps using the system `SAF` picker directly — so no new plaintext copy exists and nothing is transmitted.
- **Windows close on leaving the app:** every modal (PIN / preview / restore) closes as soon as the app leaves the foreground, so no PIN field or financial preview can sit above the lock gate.
- Declared version in `app.json` and `package.json`: **3.9.2**, `versionCode` **17**.

---

## Data safety — quick answers for the Play Console form · إجابات نموذج «أمان البيانات»

| Question · السؤال | Answer · الجواب |
|---|---|
| Does your app collect or share any of the required user data types? | **No** · لا |
| Is all of the user data collected by your app encrypted in transit? | Not applicable — no user data is transmitted at all · لا ينطبق — لا تُرسل أي بيانات مستخدم |
| Do you provide a way for users to request that their data be deleted? | Not applicable — no server-side data exists; local data is user-deletable in-app · لا ينطبق |
| Data collected: financial info, photos, personal info, location, contacts… | **None** · لا شيء |
| Data shared with third parties | **None** · لا شيء |
| Advertising or tracking | **None** · لا شيء |
| Security practices | AES-256 local encryption · encrypted `SQLite` on standard `expo-sqlite` (`WAL`, column-level AES-256-CTR + HMAC-SHA256 and a per-row MAC, **no SQLCipher**) · Android Keystore · PIN stored as PBKDF2 hash only (100,000 rounds) · `.mfz` key from a separate passphrase (PBKDF2, 150,000 iterations) · `allowBackup=false` · screenshot blocking · no cloud sync |

### Data types the app touches on-device (never collected) · أنواع البيانات التي يلمسها التطبيق محلياً (ولا يجمعها)

| Data · البيانات | Where it lives · أين تبقى | Leaves the device? · هل تخرج؟ |
|---|---|---|
| Accounts, transactions, debts, budgets, savings | Encrypted private app storage (AES-256 + HMAC) · تخزين التطبيق الخاص المشفّر | **No** · لا |
| Receipt images | Encrypted private app storage · تخزين التطبيق الخاص المشفّر | **No** · لا |
| Encrypted `SQLite` database file (3.5.0) | Private app sandbox, `WAL` mode · صندوق التطبيق الخاص | **No** · لا |
| Unlock PIN | PBKDF2 hash only, in Keystore-backed SecureStore · تجزئة فقط في SecureStore | **No** · لا |
| `.mfz` backups | The `Mahfazati` folder / wherever you save or share them · مجلد «محفظتي» أو حيث تحفظها | Only where **you** put it · حيث تضعها أنت فقط |
| Exported PDFs | `Mahfazati` folder / share target · مجلد «محفظتي» أو وجهة المشاركة | Only where **you** send it · حيث ترسلها أنت فقط |
| Device IP + HTTP metadata during a rate read | Seen by the public rate site, like any web request · يراه موقع الأسعار كأي طلب ويب | Yes, inherent to HTTP · نعم، بطبيعة HTTP |

### Hardening summary · ملخّص التقوية

| Control · الضابط | Status · الحالة |
|---|---|
| Encrypted database (AES-256-CTR + HMAC-SHA256) · قاعدة بيانات مشفّرة | ✅ Always on |
| Key in Android Keystore · المفتاح في Keystore | ✅ Always on |
| Dual lock: 4–6 digit PIN (PBKDF2, 100,000 rounds) + biometric · قفل مزدوج | ✅ Optional — user enables |
| Escalating lockout after 5 wrong PINs (30 s → 2 min → 10 min) · قفل تصاعدي | ✅ Built in |
| Backup passphrase separate from the app PIN (≥ 8 characters, letters + digits) · عبارة مرور مستقلة للنسخ | ✅ Default — PIN reuse is an opt-in with a warning |
| `.mfz` key derivation (PBKDF2, 150,000 iterations, `formatVersion: 2`) · اشتقاق مفتاح النسخة | ✅ Default for new files · legacy 12,000 still readable |
| PIN never stored, logged or transmitted · الرمز لا يُخزَّن ولا يُسجَّل | ✅ Enforced |
| Screenshot / recents blocking (FLAG_SECURE) · منع اللقطات | ✅ Injected at build |
| Android cloud backup disabled · تعطيل النسخ السحابي | ✅ `allowBackup=false` |
| Narrow storage access via SAF only · وصول ضيّق عبر SAF | ✅ No `MANAGE_EXTERNAL_STORAGE`, legacy storage permissions blocked |
| Hidden amounts mode · وضع إخفاء المبالغ | ✅ Optional, with PIN/biometric proof before a real-number PDF/CSV |
| Export guard + privacy overlay (on-device only) · حارس التصدير وطبقة الخصوصية | ✅ Enforced, nothing uploaded |
| Rate fetch hardening (2 MB cap, `Content-Type`, jump rejection, last valid price) · تقوية الأسعار | ✅ Built in |
| Optional update check over `api.github.com` (disableable) · فحص تحديث اختياري | ✅ Never downloads or installs an APK |
| Analytics, ads, trackers · تحليلات وإعلانات | ✅ None |
| Launcher shortcuts (3.6.0): deep links only, no amount / no save / no permission · اختصارات المشغّل | ✅ LockGate still gates every link; the pending route lives in memory only |
| Data-extraction rules (3.8.0): all domains excluded from cloud backup and device transfer · قواعد الاستخراج | ✅ Generated at build time, zero new permissions |
| Optional key envelope (3.8.0): DB keys wrapped under PIN + device key, original keys never replaced · مغلّف المفاتيح الاختياري | ✅ Explicit opt-in — `keyEnvelopeV1` off by default |
| Memory-only session cache + offline insights (3.8.0) · الكاش الذاكري والرؤى المحلية | ✅ Cache flushed on lock; insights run 100% offline, nothing uploaded |

---

## Local-only reminders · التنبيهات المحلية 100%

- **Debt and recurring reminders are scheduled entirely on your device** with Android's own local notification API (`expo-notifications`, `trigger: { type: 'date' }`). There is **no FCM token, no push service, no cloud scheduler and no background server** — nothing about a reminder, a person's name or an amount leaves the phone.
- The notification permission (`POST_NOTIFICATIONS`) is requested **only when you activate your first reminder**, never at startup and never in the background; declining it simply means no reminders.
- Reminders are cancelled immediately when a debt is fully paid, archived or deleted, and they can be turned off at any time from the debt card (`cancel reminder`).
- **تذكيرات الديون والمتكررات تُجدول على جهازك فقط** عبر واجهة الإشعارات المحلية في أندرويد — لا يوجد FCM ولا خدمة دفع سحابية ولا مجدول خلفي، ولا يغادر الهاتف أي اسم شخص أو مبلغ أو موعد. إذن `POST_NOTIFICATIONS` يُطلب **عند تفعيل أول تذكير فقط**، ويُلغى التذكير فوراً عند السداد الكامل أو الأرشفة أو الحذف.
