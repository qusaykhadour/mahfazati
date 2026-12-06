# سياسة الخصوصية · Privacy Policy

**التطبيق · Application:** محفظتي (Mahfazati) — `com.mahfazati.app`
**الإصدار · Version:** 3.1.0
**تاريخ السريان · Effective date:** 2026-12-06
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

**لا يوجد في التطبيق:** إعلانات · تتبّع · أدوات تحليل (Analytics) · حزم وسائط اجتماعية · أدوات إبلاغ عن الأعطال · أي SDK خارجي يجمع بيانات.

### ٣. أين تُحفظ بياناتك وكيف تُحمى

- **محلياً على جهازك فقط** — داخل مساحة التطبيق الخاصة والمعزولة عن بقية التطبيقات.
- **مشفّرة بالكامل** بمعيار **AES-256** (وضع CTR مع مصادقة HMAC-SHA256) قبل الكتابة على القرص؛ لا تُكتب أي بيانات مالية بصيغة مقروءة أبداً.
- **المفتاح محفوظ داخل Android Keystore** في الجهاز، ولا يخرج منه ولا يُرسَل إلينا.
- **الصور (الإيصالات)** تُضغط وتُشفَّر بنفس المسار قبل حفظها في مجلد التطبيق الخاص.
- **نسخ Android السحابية معطّلة** (`allowBackup=false`)، فلا تُنسخ بياناتك إلى خوادم Google.
- **حماية إضافية**: منع لقطات الشاشة وتسجيلات الشاشة (`FLAG_SECURE`)، قفل بالبصمة/الوجه، قفل تلقائي بعد الغياب، ووضع إخفاء المبالغ.

### ٤. الوصول إلى الشبكة

التطبيق **يعمل بالكامل دون إنترنت**. الاستعمال الوحيد للشبكة هو طلب قراءة صفحة عامة لأسعار الصرف (سوق دمشق الموازي) **عند ضغطك زر التحديث بنفسك**، أو عندما تطلب تصدير/مشاركة ملف. لا تُرسَل مع هذا الطلب أي بيانات شخصية أو مالية — إنه طلب قراءة مجرّد، ويمكنك إدخال الأسعار يدوياً والاستغناء عن الشبكة نهائياً.

### ٥. الصلاحيات المطلوبة ولماذا

| الصلاحية | الغرض | ملاحظة |
|---|---|---|
| `INTERNET` | جلب أسعار الصرف عند طلبك فقط | اختيارية عملياً — التطبيق يعمل بدونها |
| `USE_BIOMETRIC` / `USE_FINGERPRINT` | قفل التطبيق بالبصمة أو الوجه | تُنفَّذ داخل نظام الجهاز، لا نرى أي بيانات بيومترية |
| `VIBRATE` | تنبيهات محلية | لا تُرسل خارج الجهاز |
| `POST_NOTIFICATIONS` | تنبيهات الديون والمتكررات | محلية بالكامل، قابلة للإيقاف |

**صلاحيات محجوبة عمداً** (غير موجودة في التطبيق أصلاً): الكاميرا · الميكروفون · التخزين الخارجي · النافذة العائمة · الموقع · جهات الاتصال · الرسائل · سجل المكالمات · الإعلانات.

اختيار صورة الإيصال يتم عبر **منتقي صور النظام** الذي يمنح التطبيق الصورة المختارة فقط، دون صلاحية وصول دائم إلى معرض الصور.

### ٦. لا مشاركة ولا بيع ولا نقل

لا نبيع بياناتك ولا نشاركها ولا ننقلها إلى أي طرف ثالث، لأنه **لا توجد لدينا بياناتك من الأصل**. لا يوجد خادم للمشروع، ولا قاعدة بيانات سحابية، ولا حساب مستخدم.

### ٧. الحذف والتحكّم الكامل

- يمكنك حذف أي حركة أو حساب أو دين أو إيصال في أي وقت من داخل التطبيق.
- **«مسح شامل»** من الإعدادات يمسح كل البيانات المشفّرة ونسخها الداخلية وإيصالاتها ومفاتيحها من الجهاز نهائياً.
- **إلغاء تثبيت التطبيق يحذف كل بياناته** — لذلك صدّر نسخة احتياطية أولاً إن أردت الاحتفاظ بها.
- لا نحتاج «طلب حذف بيانات» لأننا لا نحتفظ بأي بيانات عنك.

### ٨. الأطفال

التطبيق أداة مالية عامة، لا يجمع أي بيانات عن أي مستخدم، فلا يجمع بيانات عن الأطفال، ولا يحتوي إعلانات أو مشتريات داخلية أو محتوى غير لائق.

### ٩. التغييرات على هذه السياسة

أي تعديل جوهري يرفع رقم الإصدار ويُوثَّق في سجل التغييرات `CHANGELOG.md` داخل المستودع العام، مع تاريخ سريان جديد.

### ١٠. التواصل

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

**The app contains no:** ads, tracking, analytics SDKs, social-media SDKs, crash-reporting tools, or any third-party SDK that collects data.

### 2. Where your data lives and how it is protected

- **Locally on your device only**, inside the app's private, sandboxed storage.
- **Fully encrypted** with **AES-256** (CTR mode with HMAC-SHA256 authentication) before anything is written to disk; financial data is never stored in readable form.
- **The key is held in the device's Android Keystore**, never exported and never sent to us.
- **Receipt images** are compressed and encrypted through the same path before being saved into the app's private folder.
- **Android cloud backup is disabled** (`allowBackup=false`), so your data is never uploaded to Google servers.
- **Extra hardening**: screenshot and screen-recording blocking (`FLAG_SECURE`), fingerprint/face lock, auto-lock after absence, and a hidden-amounts mode.

### 3. Network access

The app **works fully offline**. The network is used only to read a public exchange-rate page (Damascus parallel market) **when you tap the refresh button yourself**, or when you ask to export/share a file. No personal or financial data is sent with that request — it is a plain read, and you can enter rates manually and never use the network at all.

### 4. Permissions and why

| Permission | Purpose | Note |
|---|---|---|
| `INTERNET` | Fetch exchange rates only on your request | Effectively optional — the app works without it |
| `USE_BIOMETRIC` / `USE_FINGERPRINT` | App lock via fingerprint/face | Handled inside the OS; we never see biometric data |
| `VIBRATE` | Local notifications | Never leaves the device |
| `POST_NOTIFICATIONS` | Debt and recurring reminders | Fully local and can be disabled |

**Deliberately blocked permissions** (not present in the app at all): camera, microphone, external storage, overlay windows, location, contacts, SMS, call log, advertising.

Picking a receipt photo uses the **system photo picker**, which hands the app only the image you chose — no permanent access to your gallery.

### 5. No sharing, no selling, no transfer

We do not sell, share, or transfer your data to any third party, because **we never hold your data in the first place**. There is no project server, no cloud database, and no user account.

### 6. Deletion and full control

- You can delete any transaction, account, debt, or receipt at any time inside the app.
- **Full wipe** in Settings permanently erases all encrypted data, internal backups, receipts, and keys from the device.
- **Uninstalling the app deletes all of its data** — export a backup first if you want to keep it.
- There is no "data deletion request" to file, because we keep no data about you.

### 7. Children

The app is a general-purpose finance tool that collects no user data, so it collects no data from children, and it contains no ads, in-app purchases, or inappropriate content.

### 8. Changes to this policy

Any material change bumps the version number, is documented in the public repository's `CHANGELOG.md`, and gets a new effective date.

### 9. Contact

Privacy questions: **qusay.khadoor@gmail.com**

---

## Data safety — quick answers for the Play Console form · إجابات نموذج «أمان البيانات»

| Question · السؤال | Answer · الجواب |
|---|---|
| Does your app collect or share any of the required user data types? | **No** · لا |
| Is all of the user data collected by your app encrypted in transit? | Not applicable — no data is transmitted · لا ينطبق |
| Do you provide a way for users to request that their data be deleted? | Not applicable — no server-side data exists; local data is user-deletable in-app · لا ينطبق |
| Data collected: financial info, photos, personal info, location, contacts… | **None** · لا شيء |
| Data shared with third parties | **None** · لا شيء |
| Advertising or tracking | **None** · لا شيء |
| Security practices | AES-256 local encryption · Android Keystore · no cloud backup · screenshot blocking |
