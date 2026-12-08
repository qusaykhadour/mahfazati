# سياسة الخصوصية · Privacy Policy

**التطبيق · Application:** محفظتي (Mahfazati) — `com.mahfazati.app`
**الإصدار · Version:** 3.2.0
**تاريخ السريان · Effective date:** 2026-12-07
**المطوّر · Developer:** Qusay Khadour — qusay.khadoor@gmail.com

> هذه الوثيقة هي النصّ الرسمي المعتمد لسياسة الخصوصية في صفحة Google Play. النسخة العربية والإنجليزية متطابقتان في المعنى، وأي تعارض يُحسم بالنصّ العربي.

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
- **المفتاح محفوظ داخل Android Keystore** في الجهاز، ولا يخرج منه ولا يُرسَل إلينا.
- **الصور (الإيصالات)** تُضغط وتُشفَّر بنفس المسار قبل حفظها في مجلد التطبيق الخاص.
- **نسخ Android السحابية معطّلة** (`allowBackup=false`)، فلا تُنسخ بياناتك إلى خوادم Google.
- **حماية إضافية**: منع لقطات الشاشة وتسجيلات الشاشة (`FLAG_SECURE`)، قفل مزدوج (رمز + بصمة)، قفل تلقائي بعد الغياب، ووضع إخفاء المبالغ.

### ٤. القفل المزدوج: رمز الدخول (PIN) + البصمة

هذا القسم يخصّ **باب التطبيق** وحده، ويُوصف بدقّة لأن Google Play تسأل عنه صريحاً.

| البند | التفصيل الفعلي |
|---|---|
| شكل الرمز | ٤ إلى ٦ أرقام فقط (أرقام لاتينية)، يضبطه المستخدم بنفسه |
| كيف يُخزَّن | **لا يُخزَّن الرمز نفسه إطلاقاً.** يُخزَّن تجزئته فقط: `PBKDF2-HMAC-SHA256` بعدد **٤٠٠٠ دورة**، مع **ملح عشوائي بطول ١٦ بايت** |
| أين يُخزَّن | داخل `SecureStore` المدعوم بـ **Android Keystore**، تحت المفتاح `mahfazati.pin.v1`، بوسم `WHEN_UNLOCKED_THIS_DEVICE_ONLY` (لا يُنسخ لجهاز آخر) |
| ماذا تحمل السجلة | الملح + التجزئة + عدد الدورات + تاريخ الإنشاء — **بلا رمز، بلا أي سرّ صريح** |
| فتح البصمة | اختياري، يُنفَّذ داخل نظام أندرويد عبر `LocalAuthentication`؛ التطبيق لا يرى ولا يخزّن أي بيانات بيومترية، ولا يصل إلى بصماتك |
| الحماية من التخمين | **٥ محاولات خاطئة ⇒ قفل مؤقت ٣٠ ثانية**. العدّاد محفوظ في تخزين التطبيق ولا يحتوي أي سرّ |
| خروج الرمز من الجهاز | **لا يحدث أبداً.** لا يُرسَل إلى أي خادم، ولا يُكتب في سجلّ (log)، ولا يُضمَّن في أي تصدير أو نسخة احتياطية |

**حدود هذا القفل — بصراحة:** القفل يمنع من يفتح التطبيق على هاتفك من رؤية أرقامك؛ وهو **ليس** مفتاح قاعدة البيانات. قاعدة البيانات محمية بمفتاح Android Keystore المستقل. وإذا كان جهازك مفتوحاً أو مخترقاً (root) فالحدّ الأمني الحقيقي هو **قفل شاشة الجهاز**، لا رمز التطبيق.

### ٥. النسخ الاحتياطية `.mfz` — ما هي بالضبط، وحدودها الصادقة

عند ضغطك «تصدير نسخة مشفّرة» يُنتج التطبيق ملفاً واحداً بامتداد **`.mfz`**. الملف **حاوية JSON نصية** (يمكنك فتحه بأي محرّر نصوص ورؤية ترويسته)، وباطنها حمولة مشفّرة:

```
format:    "mfz1"
version:   1
kdf:       "PBKDF2-HMAC-SHA256"
rounds:    12000            ← تُستخرج من الملف عند الفكّ، لا تُفترض
salt:      16 بايت (32 hex) ← عشوائي لكل ملف
iv:        16 بايت (32 hex) ← عشوائي لكل ملف
mac:       32 بايت (64 hex) ← HMAC-SHA256 على iv:النص المشفّر
data:      الحمولة: AES-256-CTR ثم HMAC-SHA256 (encrypt-then-MAC)
profileId / profileName / exportedAt
```

- **المفتاح مشتق من رمزك**: `PBKDF2-HMAC-SHA256(الرمز، الملح، ١٢٠٠٠ دورة، ٣٢ بايت)`. الدورات أعلى من دورات سجل الرمز لأن هذا الملف يخرج من الجهاز.
- **الترويسة ليست سرّاً، عن قصد**: وجود الملح والدورات والـ IV داخل الملف هو ما يجعله **يفكّ بعد تغيير الرمز، وعلى هاتف آخر**، بلا حاجة إلى أي خادم أو سجل خارجي.
- **المصادقة قبل الفكّ**: أي تعديل بايت واحد في الملف يُفشل المقارنة، والمقارنة **بزمن ثابت**. والرمز الخاطئ والملف المعبوث يعطيان **الرسالة نفسها** حتى لا ينتفع أحد بالمقارنة.
- **سقف الدورات**: ترويسة بعدد دورات ضخم تُرفَض (سقف مليون دورة) لمنع تعطيل التطبيق بملف مصنوع.
- **نسخة واحدة لكل مستخدم**: منذ `3.2.0` الملف الواحد يحتوي **كل مساحات المستخدم النشط** داخل حمولته المشفّرة (غلاف `kind: "mahfazati-user"`)، أما الترويسة المقروءة فتحمل **معرّف المستخدم واسمه** وتاريخ التصدير. أسماء المساحات وبياناتها موجودة **داخل الحمولة المشفّرة فقط**، وكل مساحة تبقى معزولة بمفاتيحها. الاسترجاع يعيد بناء كل مساحة ببياناتها المعزولة، وملفات `.mfz`/`.json` القديمة (مساحة واحدة) تُسترجع عبر مسار التوافق.
- **حفظ صامت**: زر «نسخ احتياطي الآن» يكتب الملف تلقائياً في مجلد محفظتي **الداخلي دائماً**، وفي المجلد **الخارجي** إن منحت إذن `SAF` مرة واحدة — دون فتح نافذة مشاركة النظام إطلاقاً. المشاركة تحدث فقط عند ضغطك على زر «مشاركة النسخة».

**الحدّ الصادق لهذا التصميم:** رمز من ٤–٦ أرقام يعني مساحة **١٠ آلاف إلى مليون احتمال فقط**. من يسرق الملف يمكنه تجريبها **بلا إنترنت وبلا حدود**، و١٢٠٠٠ دورة ترفع كلفة المحاولة لكنها **لا تجعل رمزاً قصيراً قوياً** — جهاز واحد ببطاقة رسومية قد يستنفد المساحة في ساعات، لا سنوات. لذلك:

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
| ما يُرسَل | **طلب HTTPS عادي (GET)** لقراءة الصفحة فقط. لا حساب، لا تسجيل دخول، لا كوكي، لا معرّف جهاز، لا معرّف إعلان، لا بيانات مالية، لا أي وسيط تحليلات |
| ما يعرفه الطرف الآخر | ما يراه أي موقع ويب في العالم: عنوان IP الخاص باتصالك، وبيانات HTTP القياسية (نوع المتصفح التقريبي). هذا قيد الشبكة نفسها لا ميزة في التطبيق |
| متى يحدث | عند ضغطك زر التحديث بنفسك، أو — إن فعّلت الخيار — **محاولة صامتة واحدة كحدّ أقصى في اليوم**. لا شيء غير ذلك |
| عند الفشل | تبقى الأسعار المحفوظة (القديمة) كما هي، ويستمرّ التطبيق بالعمل؛ الفشل لا يُفرّغ شيئاً ولا ينتظر |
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
- عند تفعيل **وضع إخفاء المبالغ**، لا يُنتج التطبيق ملفاً يحمل أرقاماً حقيقية بصمت: **يسألك تأكيداً صريحاً أولاً**، وإن رفضت لا يُصدَّر شيء.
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
- **The key is held in the device's Android Keystore**, never exported and never sent to us.
- **Receipt images** are compressed and encrypted through the same path before being saved into the app's private folder.
- **Android cloud backup is disabled** (`allowBackup=false`), so your data is never uploaded to Google servers.
- **Extra hardening**: screenshot and screen-recording blocking (`FLAG_SECURE`), a dual PIN + biometric lock, auto-lock after absence, and a hidden-amounts mode.

### 3. Dual lock: PIN + biometrics

This section covers the **app door only**, and is deliberately precise because Google Play asks about it.

| Item | Actual implementation |
|---|---|
| PIN format | 4 to 6 digits, chosen by you |
| How it is stored | **The PIN itself is never stored.** Only its hash: `PBKDF2-HMAC-SHA256`, **4,000 rounds**, with a **random 16-byte salt** |
| Where it is stored | In **Keystore-backed `SecureStore`** under `mahfazati.pin.v1`, with `WHEN_UNLOCKED_THIS_DEVICE_ONLY` (not copied to another device) |
| What the record holds | Salt, hash, round count, creation time — **no PIN, no plaintext secret** |
| Biometric unlock | Optional, performed by the Android OS via `LocalAuthentication`; the app never sees or stores biometric data and never reads your fingerprints |
| Anti-guessing | **5 wrong attempts ⇒ 30-second lockout.** The counter lives in app storage and contains no secret |
| Leaving the device | **Never.** Not sent to any server, not written to logs, not included in any export or backup |

**Honest limits:** the lock stops someone who picks up your unlocked phone from reading your numbers. It is **not** the database key — the database is protected by a separate Android Keystore key. If the device itself is unlocked or rooted, the real boundary is your **device screen lock**, not the app PIN.

### 4. `.mfz` backups — exactly what they are, and their honest limits

When you tap "export encrypted backup", the app produces one file with the **`.mfz`** extension. It is a **plaintext JSON container** (you can open it in any text editor and read its header), whose payload is encrypted:

```
format:    "mfz1"
version:   1
kdf:       "PBKDF2-HMAC-SHA256"
rounds:    12000            ← read from the file when decrypting, never assumed
salt:      16 bytes (32 hex) ← random per file
iv:        16 bytes (32 hex) ← random per file
mac:       32 bytes (64 hex) ← HMAC-SHA256 over iv:ciphertext
data:      payload: AES-256-CTR, then HMAC-SHA256 (encrypt-then-MAC)
profileId / profileName / exportedAt
```

- **The key is derived from your PIN**: `PBKDF2-HMAC-SHA256(PIN, salt, 12,000 rounds, 32 bytes)`. More rounds than the PIN record uses, because this file leaves the device.
- **The header is not secret, by design**: carrying the salt, round count and IV inside the file is exactly what lets it restore **after a PIN change and on another phone**, with no server and no external key registry.
- **Authenticated before decryption**: changing a single byte breaks the comparison, and the comparison is **constant-time**. A wrong PIN and a tampered file return the **same error**, so nothing can be learned from the difference.
- **Round cap**: a crafted header claiming a huge round count is rejected (1,000,000 cap) to prevent a denial-of-service file.

**The honest limit of this design:** a 4–6 digit PIN means only **10,000 to 1,000,000 possibilities**. Anyone who steals the file can try them **offline and without limits**, and 12,000 rounds raises the cost per guess but **does not make a short PIN strong** — a single machine with a GPU may exhaust that space in hours, not years. Therefore:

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
| What is sent | **An ordinary HTTPS GET** to read the page. No account, no sign-in, no cookie, no device identifier, no advertising ID, no financial data, no analytics middleware |
| What the remote side can see | Whatever any website sees: your connection's IP address and standard HTTP metadata (approximate browser type). That is a property of the network, not a feature of the app |
| When it happens | When you tap the refresh button, or — if you enable the option — **at most one silent attempt per day**. Nothing else |
| On failure | Cached (previous) rates are kept and the app keeps working; a failure never wipes or blocks anything |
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
- With **hidden amounts** mode on, the app does not silently produce a file containing real numbers: it **asks you for explicit confirmation first**, and exports nothing if you decline.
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
| Security practices | AES-256 local encryption · Android Keystore · PIN stored as PBKDF2 hash only · `allowBackup=false` · screenshot blocking · no cloud sync |

### Data types the app touches on-device (never collected) · أنواع البيانات التي يلمسها التطبيق محلياً (ولا يجمعها)

| Data · البيانات | Where it lives · أين تبقى | Leaves the device? · هل تخرج؟ |
|---|---|---|
| Accounts, transactions, debts, budgets, savings | Encrypted private app storage (AES-256 + HMAC) · تخزين التطبيق الخاص المشفّر | **No** · لا |
| Receipt images | Encrypted private app storage · تخزين التطبيق الخاص المشفّر | **No** · لا |
| Unlock PIN | PBKDF2 hash only, in Keystore-backed SecureStore · تجزئة فقط في SecureStore | **No** · لا |
| `.mfz` backups | The `Mahfazati` folder / wherever you save or share them · مجلد «محفظتي» أو حيث تحفظها | Only where **you** put it · حيث تضعها أنت فقط |
| Exported PDFs | `Mahfazati` folder / share target · مجلد «محفظتي» أو وجهة المشاركة | Only where **you** send it · حيث ترسلها أنت فقط |
| Device IP + HTTP metadata during a rate read | Seen by the public rate site, like any web request · يراه موقع الأسعار كأي طلب ويب | Yes, inherent to HTTP · نعم، بطبيعة HTTP |

### Hardening summary · ملخّص التقوية

| Control · الضابط | Status · الحالة |
|---|---|
| Encrypted database (AES-256-CTR + HMAC-SHA256) · قاعدة بيانات مشفّرة | ✅ Always on |
| Key in Android Keystore · المفتاح في Keystore | ✅ Always on |
| Dual lock: 4–6 digit PIN (PBKDF2, 4,000 rounds) + biometric · قفل مزدوج | ✅ Optional — user enables |
| Lockout after 5 wrong PINs (30 s) · قفل بعد ٥ محاولات | ✅ Built in |
| PIN never stored, logged or transmitted · الرمز لا يُخزَّن ولا يُسجَّل | ✅ Enforced |
| Screenshot / recents blocking (FLAG_SECURE) · منع اللقطات | ✅ Injected at build |
| Android cloud backup disabled · تعطيل النسخ السحابي | ✅ `allowBackup=false` |
| Narrow storage access via SAF only · وصول ضيّق عبر SAF | ✅ No `MANAGE_EXTERNAL_STORAGE`, legacy storage permissions blocked |
| Hidden amounts mode · وضع إخفاء المبالغ | ✅ Optional, with a confirmation guard before real-number PDFs |
| Analytics, ads, trackers · تحليلات وإعلانات | ✅ None |

---

## Local-only reminders · التنبيهات المحلية 100%

- **Debt and recurring reminders are scheduled entirely on your device** with Android's own local notification API (`expo-notifications`, `trigger: { type: 'date' }`). There is **no FCM token, no push service, no cloud scheduler and no background server** — nothing about a reminder, a person's name or an amount leaves the phone.
- The notification permission (`POST_NOTIFICATIONS`) is requested **only when you activate your first reminder**, never at startup and never in the background; declining it simply means no reminders.
- Reminders are cancelled immediately when a debt is fully paid, archived or deleted, and they can be turned off at any time from the debt card (`cancel reminder`).
- **تذكيرات الديون والمتكررات تُجدول على جهازك فقط** عبر واجهة الإشعارات المحلية في أندرويد — لا يوجد FCM ولا خدمة دفع سحابية ولا مجدول خلفي، ولا يغادر الهاتف أي اسم شخص أو مبلغ أو موعد. إذن `POST_NOTIFICATIONS` يُطلب **عند تفعيل أول تذكير فقط**، ويُلغى التذكير فوراً عند السداد الكامل أو الأرشفة أو الحذف.
