# 📦 PROJECT_HANDOVER · مرجع تسليم المشروع الدائم

> آخر تحديث 2027-01-02 · الإصدار v4.6.10 (versionCode 43) · https://github.com/qusaykhadour/mahfazati
> هذا الملف هو المرجع الدائم لأي مطوّر أو وكيل ذكاء صناعي يعمل على المشروع مستقبلاً.
>
> **اقرأ أولاً §15** — حالة الإصدار `v4.6.10`، الملفات المجمّدة، القواعد الصارمة، نتائج الفحص السحابي وخارطة الطريق.
> الأقسام 10–14 أدناه سجل تاريخي للإصدارات القديمة (٢.٠.٠ → ٣.٢.١) وليست الحالة الحالية.

---

## 1. نظرة عامة

**محفظتي (Mahfazati)** — تطبيق أندرويد لإدارة المال الشخصي، Offline-first بالكامل، عربي RTL، يعمل محلياً بلا خوادم وبلا إنترنت (إلا لجلب أسعار الصرف عند الطلب).

- **Stack:** React Native 0.88 · Expo SDK 58 · expo-router · TypeScript · Hermes · New Architecture (Fabric)
- **Package:** `com.mahfazati.app` · minSdk 24 · targetSdk 36 · compileSdk 37
- **البيانات:** الدفتر الحي حمولة مشفّرة في AsyncStorage عبر `store.tsx` → `storage.ts`. SQLite تهيئة ومخطط وهجرات ونواة مغلف؛ ليست الدفتر الحي. القسم 3 أدناه وصف تاريخي؛ الحالة الحالية في §15.

## 2. هيكلية المشروع (`src/`)

```
src/
├── app/            # شاشات expo-router (ملف = مسار)
│   ├── index.tsx        # الرئيسية: إجمالي الرصيد + أزرار سريعة + آخر الحركات
│   ├── onboarding.tsx   # شاشة الترحيب (3 صفحات، علم welcomed)
│   ├── accounts.tsx / account-form.tsx
│   ├── debts.tsx / debt-form.tsx      # owed = لي عند الناس، owing = عليّ للناس
│   ├── savings.tsx / goal-form.tsx    # أهداف ادخار
│   ├── reports.tsx                    # تقارير شهرية + دوائر + المقارنة الشهرية + رسم سعر الصرف
│   ├── transactions.tsx               # ⭐ كل الحركات: بحث نصي + مرشِّحات (حساب/تصنيف/عملة/نوع/تاريخ)
│   ├── import-csv.tsx                 # ⭐ معالج استيراد CSV: ربط أعمدة + معاينة + منع تكرار
│   ├── tx-new.tsx / tx-edit.tsx       # حركة جديدة/تعديل (TxForm)
│   └── settings.tsx                   # الأسعار، الأمان، التصنيفات، النسخ، التنبيهات، استيراد CSV، الخطر
├── components/     # LockGate · TabBar · TxForm (بإيصال مشفّر) · RateCard · PieChart · LineChart · RateChart · Logo · ui.tsx
└── lib/            # المنطق الصرفي
    ├── types.ts     # الأنواع: Account/Tx(appliedRate, receipt)/Debt/Goal/Settings/RatePoint/DB
    ├── money.ts     # مبالغ بأصغر وحدة، 5 عملات، تحويل عبر SYP، وsnapshotRate لحفظ السعر تاريخياً
    ├── storage.ts   # تحميل/حفظ DB + تحقق عميق (يشمل appliedRate/receipt/rateHistory) + purgeAll
    ├── receipts.ts  # ⭐ إيصالات مشفّرة: ضغط ← تشفير ← documentDirectory/receipts/<profile>/
    ├── rate-history.ts  # ⭐ سجل أسعار تاريخي: append/rateSeries/seriesChangePct + قصّ على السقف
    ├── crypt.ts     # ⭐ التشفير المزدوج (القسم 3)
    ├── pin-crypto.ts    # ⭐ رمز الدخول (PBKDF2 4000) + صيغة ملف `.mfz` (PBKDF2 12000)
    ├── mahfazati-folder.ts # ⭐ مجلد «محفظتي» عبر SAF: listBackups/saveBackup/readText/savePdfCopy
    ├── profiles.ts      # ⭐ مستخدم ← مساحات: فهرس المستخدمين، ترحيل كسول، CRUD، حزمة `.mfz` للمستخدم
    ├── export.ts        # ⭐ سندات/كشوف PDF (singleTx · monthlyStatement · debtPerson · multiTx)
    ├── pdf-guard.ts     # ⭐ حارس إخفاء المبالغ قبل إصدار PDF
    ├── privacy-settings.ts # ⭐ لا تخفيض لإعدادات القفل/إخفاء المبالغ عند الاستيراد
    ├── cleanup.ts       # ⭐ تنظيف الكاش والملفات المؤقتة عند الإقلاع وبعد المسح
    ├── backups.ts   # نسخ داخلية يومية (7 أيام) + نسخة أمان قبل الاسترجاع
    ├── rates.ts     # جلب أسعار sp-today (سوق دمشق الموازي) + isStale/convertDirect بتقريب واحد
    ├── security.ts  # Biometric (bصمة/وجه) + قفل تلقائي بعد 15 دقيقة
    ├── tx-filter.ts     # ⭐ بحث/فلترة بتطبيع عربي + نص/حساب/تصنيف/عملة/نوع/تاريخ
    ├── monthly-compare.ts  # ⭐ مقارنة الشهر بالسابق لكل تصنيف مع نسبة التغير
    ├── csv-import.ts    # ⭐ قراءة CSV + تخمين أعمدة + كشف تكرار (نقي بلا واجهة)
    ├── notifications.ts # ⭐ تنبيهات محلية مجدولة (ديون + متكررات) بلا إنترنت
    ├── store.tsx    # StoreProvider: العمليات + لقطة السعر في addTx + تنظيف الإيصالات عند الحذف
    └── selectors.ts / theme.ts
```

**قاعدة ذهبية:** كل المبالغ مخزنة **بأصغر وحدة عدد صحيح** (SYP بلا فاصلة، دولار بالقرش) — لا تُدخل floats في DB أبداً. `parseAmount` يقبل الأرقام العربية/الفارسية ويسقف عند 10^15.

## 3. نظام التشفير المزدوج ⭐ (حماية خدعة شاومي)

**المشكلة التي حُلّت:** على هواتف Xiaomi (MIUI/HyperOS) يعمل `expo-secure-store`/Keystore بنجاح داخل الجلسة ثم **يفقد القدرة على القراءة بعد إعادة تشغيل العملية** — مفتاح Keystore يختفي عملياً.

**الحل ثلاثي الأوضاع (`src/lib/crypt.ts`):**

| الوضع | التفعيل | المفتاح |
|---|---|---|
| `secure` | SecureStore يعمل (معظم الأجهزة) | عشوائي 32B في Android Keystore، محفوظ بـ `WHEN_UNLOCKED_THIS_DEVICE_ONLY` |
| `fallback` | فشل SecureStore في القراءة/الكتابة | PBKDF2-HMAC-SHA256 (1000 دورة) من بذرة عشوائية 32B مخزنة في AsyncStorage — ثابت لا يضيع |
| `locked` | يوجد مخزون مشفر بلا مفتاح | **Fail-Closed:** ممنوع توليد مفتاح جديد أو أي كتابة — قراءة فقط حتى مسح واعٍ |

**بطاقة الاسترجاع المزدوجة (نقطة الحفاظ على البيانات):**
- `saveDB` يكتب **نسختين**: المخزون الرئيسي `mahfazati.db.v1` (بالمفتاح النشط) + بطاقة استرجاع `mahfazati.db.recovery.v1` (دائماً بالمفتاح المحلي المشتق).
- عند إعادة تشغيل شاومي: فك الرئيسي يفشل → يفك بطاقة الاسترجاع → `demoteToFallback()` (انتقال هادئ ونهائي) → البيانات كاملة بلا ضياع.
- صيغة التشفير: `mahfazati.enc.v1:<iv-hex>:<mac-hex>:<cipher-hex>` — AES-256-CTR + HMAC-SHA256 (encrypt-then-MAC، كل التمثيلات hex).
- `purgeAll` يمسح كل شيء: الرئيسي + الإنقاذ + بطاقة الاسترجاع + النسخ الداخلية + لقطة الأمان + العلامة + البذرة.
- **ممنوع** إعادة إدخال بديل نص صريح عند فشل التشفير (أُزيل عمداً — Fail-Closed).

**مفاتيح AsyncStorage (لا تنسَ):** `mahfazati.db.v1` · `mahfazati.db.recovery.v1` · `mahfazati.db.backups.v1` · `mahfazati.db.pre-restore.v1` · `mahfazati.db.rescue.v1` · `mahfazati.crypt.mode.v1` · `mahfazati.crypt.fallback.seed.v1` · مفتاح SecureStore: `mahfazati.db.key.v1`

## 4. إعدادات الأمان (Android)

- **`android:allowBackup="false"`** — لا نسخ سحابي ولا adb backup (بيانات مالية).
- **`FLAG_SECURE`** يُحقن تلقائياً في `MainActivity.onCreate` عبر config plugin `plugins/withFlagSecure.js` (مسجّل في `app.json`) — منع لقطات الشاشة وتسجيلات الشاشة وصور التطبيقات الأخيرة. الحقن آمن للتكرار ويعمل على Kotlin وJava، ويحدث في كل `expo prebuild`، فلا يضيع مع إعادة توليد `android/`.
- **الصلاحيات النهائية:** INTERNET + VIBRATE + البصمة (+ `POST_NOTIFICATIONS` و`RECEIVE_BOOT_COMPLETED` من وحدة الإشعارات تلقائياً). المحجوبة عبر `app.json` → `android.blockedPermissions` فتُولَّد بـ `tools:node="remove"`: `READ_EXTERNAL_STORAGE` · `WRITE_EXTERNAL_STORAGE` · `RECORD_AUDIO` · `SYSTEM_ALERT_WINDOW` · `CAMERA` — لا تُزل هذه الحجبات (كل واحدة منها تفتح مراجعة إضافية في Google Play).
- **🔴 لا `MANAGE_EXTERNAL_STORAGE` إطلاقاً** — الوصول الشامل للملفات مرفوض: مجلد «محفظتي» يعمل عبر SAF وحده، والـ SAF لا يحتاج أي صلاحية في المانيفست. وإضافة `plugins/withTabletFeatures.js` **تُفشل `expo prebuild`** برسالة صريحة إن ظهرت هذه الصلاحية من أي مصدر (مع تجاهل إدخالات `tools:node="remove"`)، ولا تضيف أي صلاحية تخزين.
- **العتاد اختياري (`plugins/withTabletFeatures.js`، مسجّل في `app.json`):** يُحقن `android:required="false"` لـ `android.hardware.fingerprint` · `biometrics` · `camera` · `telephony` · `camera.autofocus` داخل `AndroidManifest.xml` — بدون تكرار (آمن للتكرار، ويُصحّح أي `required="true"` موجود)، فلا يستبعد Google Play الأجهزة اللوحية أو الأجهزة بلا بصمة. ملاحظة صدق: أدوات Expo تقرأ المانيفست بـ xml2js وتُسقط تعليقات XML عند إعادة الكتابة، لذلك الضمانة هي فحص اسم كل عنصر لا تعليق العلامة.
- **الاتجاه ولوحة المفاتيح:** `expo.orientation = "default"` (كان `portrait`) لدعم اللوحي والوضع الأفقي، و`android.softwareKeyboardLayoutMode = "resize"` مع نوافذ تراعي لوحة المفاتيح. **حارس CI:** خطوة `Verify generated Android config` في وظيفة `apk` تُفشل البناء إن غابت `arm64-v8a`، أو ظهرت `MANAGE_EXTERNAL_STORAGE`، أو أُعلنت البصمة بلا `required="false"`.
- **القفل المزدوج (`src/lib/pin-crypto.ts` + `src/components/LockGate.tsx`):** رمز ٤–٦ أرقام تُحفظ **تجزئته فقط** (PBKDF2-HMAC-SHA256، ٤٠٠٠ دورة، ملح ١٦ بايت) في SecureStore تحت `mahfazati.pin.v1`، مع قفل ٣٠ ثانية بعد ٥ محاولات خاطئة، وبصمة/وجه اختيارية. حدوده صريحة: يحمي **باب التطبيق** لا مفتاح قاعدة البيانات.
- **نسخ `.mfz` (`pin-crypto.ts` + `profiles.ts`):** حاوية JSON بصيغة `mfz1`، ترويستها مقروءة وحمولتها AES-256-CTR + HMAC-SHA256 بمفتاح `PBKDF2(pin, salt, 12000, 32)`، وتشمل **كل مساحات المستخدم** (`kind: "mahfazati-user"`). تُسترجع على هاتف آخر أو بعد تغيير الرمز. الحدّ الصادق: رمز قصير يُخمَّن offline لمن يسرق الملف.
- **مجلد «محفظتي» (`mahfazati-folder.ts`):** تصريح SAF مرة واحدة، يُحفظ **معرّف الشجرة** وحده (`mahfazati.folder.uri.v1`)، وأسماء الملفات مقشّرة والامتداد مفروض `.mfz`/`.pdf`. قاعدة البيانات المشفّرة **لا تُكتب هناك أبداً**؛ النسخ تُحفظ **بصمت** (داخلياً دائماً + خارجياً إن وُجد التصريح) ونافذة المشاركة تُفتح فقط بالضغط على «مشاركة».
- `usesCleartextTraffic` موجود فقط في manifest نسخة debug — عادي.
- التحقق العميق من الاستيراد: `storage.ts` يفحص كل حقل في كل كيان (سقف 10^15، حدود نصوص وأعداد، اسم ملف الإيصال مسطّح بلا أي مسار) ويُسقِط غير الصالح.
- `npm audit`: كل الثغرات في أدوات البناء (metro/expo-cli) — لا تصل للـ APK. لا تُحدّث المكتبات دون داعٍ (استقرار التوافق).

## 5. مسار التوقيع (لا يُرفع أبداً — مستثنى في .gitignore)

```
signing/                  # في جذر المشروع مباشرة
├── mahfazati.keystore    # PKCS12 · RSA 2048 · SHA384withRSA · صالح حتى 2054 · Alias: mahfazati
└── keystore.properties   # storeFile/storePassword/keyAlias/keyPassword
```
- `android/app/build.gradle` يقرأ `../signing/keystore.properties` تلقائياً (و`android/` و`signing/` شقيقان في الجذر — المسار النسبي صحيح).
- 🔴 **مقدّس:** لا يُعدَّل ولا يُحذف ولا يُرفع. فقدانه = فقدان تحديثات Play إلى الأبد. بصمة SHA-256 للملف الحالي: `54E05CFDE3421C3438331BBC3F7D111C050905B4CE3E48D90C8B1602DA202523`.
- `.gitignore` يمنع: `signing/`, `*.keystore`, `*.jks`, `keystore.properties`, `local.properties`, `.env*`, `*.apk`, `build/`, `.cxx/`, `*.log`, `_backup_local/` — لا تخففها.
- في CI لا يوجد `signing/`؛ الأسرار تُمرَّر عبر GitHub Secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_STORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) و`scripts/ci-sign-android.mjs` يحقن `signingConfigs.release`.

## 6. أوامر البناء الدقيقة

```bash
# 1) توليد مجلد android من app.json + الإضافات (CNG) — إجباري بعد أي تغيير في app.json/plugin
npx expo prebuild -p android --clean

# 2) نسخة APK مصغّرة (arm64-v8a + armeabi-v7a — مضبوطة في android/gradle.properties)
cd android && ./gradlew assembleRelease
# الناتج: android/app/build/outputs/apk/release/app-release.apk

# 3) نسخة Google Play (AAB) — هي المرفوعة للمتجر
cd android && ./gradlew bundleRelease
# الناتج: android/app/build/outputs/bundle/release/app-release.aab
```

- البناء السحابي جاهز: `.github/workflows/ci.yml` يبني `assembleRelease bundleRelease` ويرفع `mahfazati-playstore-aab` (يُوقَّع تلقائياً عند توفّر الأسرار، وإلا يبقى بمفتاح debug للتجربة).
- **حارس الإعدادات المولّدة في CI:** بعد `Expo prebuild` مباشرة تُشغّل وظيفة `apk` خطوة `Verify generated Android config` التي تُفشل التشغيل إن غابت `arm64-v8a` من `reactNativeArchitectures`/`abiFilters`، أو ظهرت `MANAGE_EXTERNAL_STORAGE` في `android/app/src/main/AndroidManifest.xml`، أو أُعلنت `android.hardware.fingerprint` بلا `android:required="false"`. لا تحذفها: هي حائط الصدّ أمام تعديل خاطئ في `app.json` أو إضافة.
- أي تغيير في `app.json` أو في `plugins/withFlagSecure.js` أو `plugins/withTabletFeatures.js` يحتاج `npx expo prebuild -p android --clean` جديداً — التعديل اليدوي على `android/` يضيع.
- إصدار جديد: ارفع `expo.android.versionCode` +1 وحدّث `version` في **app.json** (المصدر الوحيد للحقيقة) — `build.gradle` يُولَّد منه.
- مجلد بناء CMake staging خارجي: `D:/a` (مضبوط في build.gradle لتجنب حد 260 حرفاً) — يمكن مسحه بين البناءات بأمان.
- بيئة ويندوز: `JAVA_TOOL_OPTIONS="-Dfile.encoding=UTF-8"` قبل gradlew.
- تثبيت سريع للتجربة: `adb install -r <apk>` — على شاومي سيفعّل وضع `fallback` تلقائياً بلا تدخل.

## 7. الاختبار الآلي

- مهارة محفوظة عالمياً: `C:\Users\qusay\.agents\skills\maestro-quick-test\SKILL.md`
- Flow: `maestro/flow.yaml` (داخل المستودع) — نقاط نسبية (point) + تحقق إنجليزي/رقمي فقط (مشكلة ترميز CP1252 مع العربية).
- قبل التشغيل: `adb shell am force-stop com.mahfazati.app` — الـ flow يستخدم `launchApp` + شرط `notVisible` لاجتياز الترحيب.

## 8. ⭐ أفكار التحديثات المستقبلية المقترحة

| الأولوية | الفكرة | ملاحظات تنفيذ |
|---|---|---|
| ✅ منجز | **تصدير تقارير PDF** | `expo-print` + `sharePdf` — منجز في v3 (`export.ts → monthlyReportHtml`) |
| ✅ منجز | **تنبيهات دورية للديون والمتكررات** | `src/lib/notifications.ts` + `expo-notifications` — offline بالكامل، مجدول عند كل تغيّر |
| ✅ منجز | **دعم Google Play (AAB)** | `bundleRelease` + توقيع CI + رفع `mahfazati-playstore-aab` — بقي إنشاء الحساب و12 مختبراً × 14 يوماً |
| 🟡 متوسطة | **ويدجت الشاشة الرئيسية** | WidgetKit غير مجزٍ على أندرويد — الأنسب: react-native-android-widget أو الترحيل لـ KMP لاحقاً؛ ابدأ بويدجت رصيد واحد للتحديث |
| ✅ منجز | **قفل PIN احتياطي** | `src/lib/pin-crypto.ts` + `LockGate.tsx` — رمز ٤–٦ أرقام (PBKDF2 4000) بجانب البصمة، منجز في v3.2.0 |
| ✅ منجز | **دعم الأجهزة اللوحية والوضع الأفقي** | `expo.orientation="default"` + `plugins/withTabletFeatures.js` (`required="false"`) + `softwareKeyboardLayoutMode="resize"` — v3.2.1 |
| ✅ منجز | **نسخة مشفّرة محدَّثة بكلمة مرور/رمز** | `.mfz` بصيغة `mfz1` بمفتاح PBKDF2 من الرمز — v3.2.0 |
| 🟡 متوسطة | **إيصالات متعددة لكل حركة** | البنية الحالية `Tx.receipt` واحد؛ التوسعة: مصفوفة `receipts[]` مع ترحيل بسيط في `sanitizeTx` |
| 🟢 منخفضة | **تكرار تلقائي للأسعار بالخلفية** | expo-background-task + fetch أسعار يومياً لتغذية `rateHistory` بلا فتح التطبيق (اليوم: محاولة صامتة واحدة عند فتح التطبيق) |
| 🟢 منخفضة | **iOS** | معظم الكود جاهز؛ راجع secure-store keychainAccessible وpermissions الصور في app.json وأعد بناء الشاشة |

## 9. ما لا يجوز مساؤه في التنظيف

`signing/` · `src/` · `docs/` · `node_modules/` · `android/app/src/` · `assets/` · `maestro/` · `plugins/` — كل الباقي قابل لإعادة البناء. أما `_backup_local/` فاحتياطي محلي بحت (نسخ APK وصور قديمة) ومستبعد من git.

## 10. حالة الإغلاق النهائية (2026-11-18)

- ✅ كود مرفوع على GitHub: `4ab6008` (main) — بلا أي أسرار
- ✅ APK محمي نهائي في `_backup_local/Mahfazati-2.0.0.apk` و`_backup_local/apk-from-mz/Mahfazati-2.0.0.apk`
- ✅ مهارات عامة محفوظة: `android-mobile-build` · `maestro-quick-test` · `mobile-app-security` · `qa-checklist`
- ⚠️ APK لم يُرفع بعد في Releases على GitHub — خطوة متبقية يدوية من المتصفح

## 11. حالة المرحلة الثانية (2026-12-06) — جاهزية Google Play

**ما أُنجز:**

| المجال | الملفات | الحالة |
|---|---|---|
| جاهزية المتجر | `app.json` (`versionCode`, `blockedPermissions`), `plugins/withFlagSecure.js` | ✅ مولَّد ومتحقَّق عليه بـ`expo prebuild --clean` |
| التوقيع في CI | `scripts/ci-sign-android.mjs`, `.github/workflows/ci.yml` | ✅ يحقن `signingConfigs.release` ويرفع AAB |
| سجل الأسعار | `src/lib/rate-history.ts`, `src/components/RateChart.tsx`, `DB.rateHistory` | ✅ 7/30 يوماً تفاعلي + لقطة `appliedRate` |
| الإيصالات المشفرة | `src/lib/receipts.ts`, `TxForm.tsx` | ✅ ضغط + AES محلي + حذف تلقائي مع الحركة |
| البحث والفلترة | `src/lib/tx-filter.ts`, `src/app/transactions.tsx` | ✅ بحث عربي مُطبَّع + 6 مِرْشِّحات |
| المقارنة الشهرية | `src/lib/monthly-compare.ts`, `reports.tsx` | ✅ نسبة تغير لكل تصنيف |
| استيراد CSV | `src/lib/csv-import.ts`, `src/app/import-csv.tsx` | ✅ ربط أعمدة + معاينة + منع تكرار (التحويل مرفوض صراحةً) |
| التنبيهات المحلية | `src/lib/notifications.ts`, `_layout.tsx`, `settings.tsx` | ✅ مجدول تلقائياً ويدوياً، بلا إنترنت |

**الحالة الحالية للبناء والفحوص:**

- `npx tsc --noEmit` → ناجح بلا أخطاء.
- `npm test` → **22 مجموعة / 211 اختباراً ناجحاً**.
- `npm run check:i18n` → **531 مفتاحاً في كل لغة** ومتناسقة.
- `npx expo prebuild --clean -p android` → ناجح بلا تحذيرات؛ المانيفست الناتج بلا `RECORD_AUDIO`/`SYSTEM_ALERT_WINDOW`/`*_EXTERNAL_STORAGE`، و`FLAG_SECURE` محقون.
- `npx expo export --platform android` → الحزمة تُبنى (1420 وحدة).
- **لم يُنفَّذ بناء Gradle محلياً** (يحتاج بيئة أندرويد كاملة) — أول `assembleRelease`/`bundleRelease` سيكون على CI.
- `versionCode = 1`. 🔴 إن كان قد نُشر أي AAB سابق على Play فيجب رفعه قبل أول رفع.

**الخطوات التالية المقترحة (بالترتيب):**

1. ارفع الأسرار الأربعة على GitHub (Settings → Secrets) ثم شغّل `apk` job وتأكد من ظهور `mahfazati-playstore-aab` سليماً وموقّعاً.
2. أنشئ تطبيقاً في Play Console بنفس `com.mahfazati.app`، واملأ Data safety (كل البيانات محلية مشفّرة، لا جمع ولا مشاركة)، وتصنيف المحتوى، وسياسة الخصوصية.
3. ارفع الـAAB على Internal testing أولاً، وجرّبه على جهازين (واحد بشاومي لاختبار وضع `fallback`).
4. اختبر المسار الحرج يدوياً: إرفاق إيصال، استيراد CSV، تنبيه دين، مقارنة شهرية — على البناء الحقيقي لا على Metro.
5. بعد استقرار الاختبار الداخلي: production rollout، ثم ارفع تقرير المرحلة الثالثة في `docs/02-progress-log.md`.

## 12. الإصدار 3.1.0 — الإغلاق النهائي (2026-12-06)

**النسخة:** `3.1.0` · **versionCode:** `3` · **الحزمة:** `com.mahfazati.app`

### ما تغيّر في هذا الإصدار

| المجال | الملفات | الحالة |
|---|---|---|
| رقم الإصدار والصلاحيات | `app.json`, `package.json` | ✅ `3.1.0` / `versionCode 3` / حجب `CAMERA` + التخزين + الصوت + النافذة العائمة |
| تقليص وتشويش R8 | `app.json` (إضافة `expo-build-properties`) | ✅ `minifyEnabled` + `shrinkResources` + `crunchPngs` = true |
| ملف تعيين الأعطال | `.github/workflows/ci.yml` | ✅ يرفع `mapping.txt` كقطعة `mahfazati-r8-mapping` |
| بقايا الذاكرة بعد المسح | `src/lib/crypt.ts` (`clearCryptState`), `src/lib/store.tsx` | ✅ نطاق الشخصية + عدّاد الشخصيات + مفاتيح الجلسة تُصفَّر |
| لقطة السعر في CSV | `src/lib/csv-import.ts` | ✅ `appliedRate` تُجمَّد عند الاستيراد كما في الإدخال اليدوي |
| تكرار التنبيهات | `src/lib/notifications.ts` (`notificationSignature`), `src/app/_layout.tsx` | ✅ بصمة واحدة + مؤقّت واحد يُستبدل ولا يتراكم |
| سياسة الخصوصية | `PRIVACY_POLICY.md` (جديد) | ✅ عربي/إنجليزي + جدول «أمان البيانات» جاهز للنسخ في Play Console |
| التوثيق | `README.md`, `CHANGELOG.md`, `docs/02-progress-log.md` | ✅ محدّثة بالكامل للإصدار الجديد |

### حالة الفحوص النهائية

- `npx expo prebuild -p android --clean` → ناجح بلا تحذيرات.
- المانيفست المولّد: `CAMERA` · `READ/WRITE_EXTERNAL_STORAGE` · `RECORD_AUDIO` · `SYSTEM_ALERT_WINDOW` كلها `tools:node="remove"`، والمسموح فعلياً: `INTERNET` · `USE_BIOMETRIC` · `USE_FINGERPRINT` · `VIBRATE` (+ `POST_NOTIFICATIONS` و`RECEIVE_BOOT_COMPLETED` من وحدة الإشعارات).
- `MainActivity.kt`: `FLAG_SECURE` محقون عبر `plugins/withFlagSecure.js` (سطر العلامة `// mahfazati: flag_secure`).
- `android/gradle.properties`: `android.enableMinifyInReleaseBuilds=true` و`android.enableShrinkResourcesInReleaseBuilds=true`.
- `npx tsc --noEmit` → 0 أخطاء · `npm run check:i18n` → 531/531 · `npm test` → **23 مجموعة / 221 اختباراً ناجحاً**.
- `npx expo export --platform android` → الحزمة تُبنى (1420 وحدة) — تم في المرحلة السابقة وما زال صالحاً.

### 🔴 ما يبقى على المالك قبل الرفع

1. إضافة الأسرار الأربعة على GitHub: `ANDROID_KEYSTORE_BASE64` · `ANDROID_STORE_PASSWORD` · `ANDROID_KEY_ALIAS` · `ANDROID_KEY_PASSWORD` (Base64 للملف: `base64 -w0 signing/mahfazati.keystore`).
2. تشغيل CI والتأكد من نجاح `assembleRelease bundleRelease` وظهور `mahfazati-playstore-aab` و`mahfazati-r8-mapping`.
3. إنشاء التطبيق في Play Console، رفع `PRIVACY_POLICY.md` كسياسة خصوصية، وملء «أمان البيانات» بالجواب «لا نجمع ولا نشارك أي بيانات».
4. رفع الـAAB على Internal testing أولاً، وتجربة المسار الحرج على جهاز حقيقي (إيصال، استيراد CSV، تنبيه دين، مقارنة شهرية).
5. أي رفع لاحق: `versionCode` الحالي **5** و`version` **3.2.1** — ارفعهما في `app.json` قبل كل حزمة جديدة (والمصدر الوحيد للحقيقة هو `app.json`).

### ملاحظة مهمة عن R8

تفعيل `minifyEnabled` يجعل `mapping.txt` إجبارياً لفك رموز الأعطال — احتفظ به لكل إصدار تُنشره، ولا تُعِد استخدام خريطة إصدار آخر. إن ظهر عطل `ClassNotFoundException` بعد التفعيل على جهاز حقيقي، فالحل إضافة قاعدة `-keep` في `android/app/proguard-rules.pro` عبر `extraProguardRules` في `expo-build-properties` (لا تُعطّل R8 كاملاً).

## 13. الإصدار v3.2.0 — أيقونة وهوية، مستخدم ← مساحات، قفل مزدوج، ونسخ `.mfz` (2026-12-07)

**النسخة:** `3.2.0` · **versionCode:** `4` · **الحزمة:** `com.mahfazati.app`

| المجال | الملفات | الحالة |
|---|---|---|
| الهوية والأيقونة | `assets/*`, `src/components/Logo.tsx`, `src/lib/export.ts` | ✅ درع ذهبي على خلفية زمردية `#0B1914`، والشعار في الواجهة وPDF من الأصل نفسه؛ `adaptiveIcon.backgroundColor = #0B1914` |
| مستخدم ← مساحات | `src/lib/profiles.ts`, `src/app/profiles.tsx`, `onboarding.tsx`, `index.tsx` | ✅ فهرس مستخدمين فوق التخزين القديم + ترحيل كسول `ensureUserLayer` + CRUD وحذف المساحة يمسح مفاتيحها السبعة + شارة «المستخدم · المساحة» |
| القفل المزدوج | `src/lib/pin-crypto.ts`, `src/components/LockGate.tsx` | ✅ رمز ٤–٦ أرقام (PBKDF2 4000 + SecureStore) بجانب البصمة، قفل ٣٠ ثانية بعد ٥ محاولات، وحفظ كل حراسات الحلقة |
| نسخ `.mfz` | `src/lib/pin-crypto.ts`, `src/lib/profiles.ts` | ✅ صيغة `mfz1` بمفتاح PBKDF2 12000، حمولة `kind: "mahfazati-user"` تشمل كل مساحات المستخدم |
| مجلد «محفظتي» | `src/lib/mahfazati-folder.ts`, `src/lib/share.ts` | ✅ تصريح SAF مرة واحدة + حفظ صامت داخلي/خارجي + حذف PDF المؤقت في `finally` |
| بطاقة الأسعار والحاسبة | `src/lib/rates.ts`, `src/components/RateCard.tsx` | ✅ قِدَم ٢٤ ساعة، تحويل بتقريب واحد، تحديث صامت مرة يومياً، «تسجيل كحركة» |
| سندات وكشوف PDF | `src/lib/export.ts`, `src/lib/pdf-guard.ts` | ✅ `singleTx` · `monthlyStatement` · `debtPerson` · `multiTx` (سقف ٣٠٠) + حارس إخفاء المبالغ |
| تحديد متعدد | `src/app/transactions.tsx` | ✅ ضغط مطوّل + تحديد الكل + عدّاد + تصدير مجمّع |
| جاهزية المتجر | `app.json`, `PRIVACY_POLICY.md`, `SECURITY.md`, `docs/03-decisions.md` | ✅ `versionCode 4`، **لا `MANAGE_EXTERNAL_STORAGE`**، وحجبات التخزين/الكاميرا/الصوت/النافذة قائمة |

**فحوص الإصدار:** `npx tsc --noEmit` ناجح · `npm run check:i18n` 668/668 · `npm test` 31 مجموعة / 369 اختباراً · الوسم `v3.2.0` أنتج الحزمة الموقّعة (versionCode 4) على CI. **لا بناء محلي.**

**ملاحظات صادقة:** (١) رمز ٤–٦ أرقام ضعيف أمام هجوم offline على ملف `.mfz` مسروق — موثّق في `SECURITY.md`. (٢) اشتقاق ١٢٠٠٠ دورة يستغرق ثوانيَ على الهاتف، والواجهة تُظهر حالة عمل. (٣) القفل يحمي باب التطبيق لا مفتاح قاعدة البيانات.

## 14. الإصدار v3.2.1 — لوحي، لوحة مفاتيح، حراسات CI، وتنظيم المستخدم/المساحة (2026-12-08)

**النسخة:** `3.2.1` · **versionCode:** `5`

| المجال | الملفات | الحالة |
|---|---|---|
| الاتجاه واللوحي | `app.json` | ✅ `expo.orientation: "default"` (كان `portrait`) — اللوحي والوضع الأفقي مسموحان |
| العتاد الاختياري | `plugins/withTabletFeatures.js` (جديد), `app.json` | ✅ `required="false"` لـ fingerprint · biometrics · camera · telephony · camera.autofocus، بلا تكرار، + حارس `MANAGE_EXTERNAL_STORAGE` يُفشل prebuild |
| لوحة المفاتيح | `app.json` + نوافذ تراعي لوحة المفاتيح | ✅ `android.softwareKeyboardLayoutMode: "resize"` |
| حراسات CI | `.github/workflows/ci.yml` | ✅ خطوة `Verify generated Android config`: `arm64-v8a` إجباري · `MANAGE_EXTERNAL_STORAGE` ممنوعة · بصمة بلا `required="false"` تُفشل |
| رقم الإصدار | `app.json` | ✅ `3.2.1` / `versionCode 5` (بلا تغيير في التوقيع أو R8) |
| بوابة المستخدم والإدارة | `src/lib/profiles.ts`, `src/components/LockGate.tsx`, `src/app/profiles.tsx`, `onboarding.tsx` | ✅ مستخدم واحد ⇒ دخول مباشر، أكثر من واحد ⇒ شاشة اختيار مستخدم مع PIN/بصمة (fail-closed)؛ أول مستخدم مدير؛ شاشة المساحات للمستخدم الحالي فقط |
| الواجهة والتنظيم | `settings.tsx`, `index.tsx`, `RateCard.tsx`, `_layout.tsx` | ✅ اتجاه RTL جذري واحد + عزل Bidi للأرقام، حاسبة أسعار مضغوطة قابلة للطي، CSV يُحفظ بصمت في المجلد، الاسترجاع داخل نافذة تراعي لوحة المفاتيح، زر المسح الشامل أحمر صريح |

**ما يبقى قبل الرفع:** تشغيل CI والتأكد من نجاح خطوة التحقق الجديدة، وتجربة التطبيق على جهاز لوحي/وضع أفقي بلوحة مفاتيح عربية. أرقام الاختبارات والفحوص لهذا الإصدار تُسجَّل في `docs/02-progress-log.md` — لا ندّعي رقماً لم يُقَس.


## 15. الإصدار v4.6.10 (versionCode 43) · 2027-01-02

> هذا القسم هو المرجع المكتفي ذاتياً لأي وكيل يدخل المستودع اليوم. المصدر الوحيد للحقيقة في الأرقام هو `app.json` (version/versionCode)، و`package.json` للاعتماديات، و`docs/` للقرارات.

### 15.1 الحالة الحالية

| البند | القيمة |
|---|---|
| الإصدار | `4.6.10` · `versionCode 43` · `2027-01-02` من `app.json` |
| توزيع الحزمة | روابط الموقع تتبع أحدث إصدار منشور. بناء الإصدار الحالي وتوقيعه في GitHub Actions حصراً؛ نتائج الأجهزة الفعلية تُسجّل منفصلةً. |
| إطلاق الإصدار | يتطلب الالتزام والدفع والوسم والنشر موافقة صريحة من المالك. يلزم التحقق من التوقيع والبيان ومحاذاة الحزمة. |
| الحزمة | `com.mahfazati.app` · minSdk 24 · targetSdk 36 |
| البنية | React Native + Expo (CNG) · expo-router · TypeScript · Hermes · New Architecture |
| الدفتر الحي | الافتراضي `store.tsx` → `storage.ts` → حمولة مشفّرة في `AsyncStorage`. يضيف M3 دفتراً صفّياً محلياً في `SQLite` (`src/db/live-ledger.ts`) خلف علم ميزة لكل مساحة (`mahfazati.ledger.source.v1`، الافتراضي `async`) لا يُفعَّل إلا بعد ترحيل متحقَّق ومطابقة مالية كاملة، والرجوع بعد التحقق من أحدث لقطة والحمولة بالقراءة الراجعة قبل قلب العلم |
| بنية SQLite | `expo-sqlite` + WAL؛ تهيئة ومخطط ومُستودعات بتشفير الحقول و`row_mac` وهجرات ونواة المغلف، بلا SQLCipher. وجود المخطط وحده لا يثبت انتقال دفتر الواجهة؛ التفعيل الصفّي في M3 مشروط واختياري ويُستهلك بنفس التشفير |
| مفتاح الاسترداد | `src/security/recovery/` — ٤٠ محرفاً `Base32 Crockford` (٨×٥، تدقيق `mod-37`)، تغليف `MFZREC01`، تخزين ذرّي في `expo-secure-store`، بوابة `PIN` فقط، وتذكير سنوي `opt-in` مطفأ افتراضياً |
| الاتجاه | RTL/LTR مشتق من لغة التطبيق وحدها في `src/lib/rtl.ts` — ممنوع `I18nManager.forceRTL` |
| تحديث أسعار الصرف | محاولة تلقائية واحدة كل 30 دقيقة عبر `src/lib/rates-auto.ts`؛ الطابع الدائم يكتب قبل الشبكة، وفشل التخزين يمنع الطلب، والأسعار المحفوظة تبقى عند فشل الشبكة. التحديث اليدوي يبقى متاحاً. |
| واجهة الإصدار | **«الحبر واليشم · Ink & Jade»** على ٢٢ شاشة و٥٢ نافذة/ورقة، خطوط محلية، أيقونات Lucide متجهة، ونظام نوافذ متعدد الطبقات؛ مع خمسة تبويبات للهاتف، بحث عربي مطبّع، أقسام `Inline Accordion`، وتحسينات نماذج التابلت |
| المعاينة على الويب | `docs/demo.html` معاينة تفاعلية **محلية 100%** (خطوط `data:` وأنماط وسكربتات مضمّنة، بلا مورد خارجي)؛ و`npx expo start --web --port 8081` للمراجعة الحية |
| نطاق السعر السوري | تُوحّد وحدة الأزواج القديمة المثبتة في ردّ `sp-today.com` قبل التحقق، ولا تُعاد معايرة الأسعار المحفوظة أو اليدوية أو التاريخية. |
| البوابات المحلية | 2,235 tests run across 151 suites: 2,235 passed, 0 failed, 0 skipped. نتائج الأجهزة منفصلة؛ التفاصيل في سجل التقدم. |
| تدقيق الإصدار | اعتُمدت إصلاحات المعاينة وتشخيص التحويل المقسّم واختبارات التخزين والنشر ومسار الإقلاع اليدوي. أذن المالك بدفع `main` والوسم المشروح `v4.6.10` بعد البوابات الست. يقتصر المرفق العام على `APK` الموقّع بعد التحقق. |
| انتقالات التنقّل | لا تلاشي للمكدّس بين التبويبات؛ الإعدادات تنزلق من الأسفل. عرض الكبسولة يساوي عرض المجموعة الداخلية مقسوماً على عدد التبويبات. يتحرك النموذج مع لوحة المفاتيح. |
| ثبات v4.6.4 | `Easing.out(Easing.cubic)` لكل `withTiming` في مسارات النوافذ/الزر العائم/التنقّل/القفل، حماية إغلاق السحب بـ`finished === true`، انتظار `useMotionReady` قبل حركات الدخول، إلغاء الحركة عند التفكيك، `SplashIntro` مربوط بتقليل الحركة وتدرّجه من `jadeSurfaces.dark.hero`، مهلة 20 ثانية وتنظيف مؤقّتات للاختبارات الثقيلة، `lint` و`check:headers` في CI، وتدوير `GTS Root R4` الاحتياطي مع إبقاء المفاتيح الصارمة الثلاثة |
| التدقيق السابق | ٢٦ إصلاحاً: إخفاء في النماذج والمعاينة، حساب موحّد، صمود التصدير، ورجوع وتفعيل متحقّقان ودفعات مختلطة قابلة للاستئناف. تبقى هوية `WalletMark` و`EmptyStateArt` من الأساس. |
| الواجهة | شعار موحّد للإقلاع والقفل وسطح داكن `#0D1715`، ملخّصان مستقلان للحسابات والمدخرات بخطوط الهوية. يكشف `ChartReveal` المخططات خلال ٥٢٠ ملّي ثانية مع إلغاء فوري عند تقليل الحركة وإزالة الرسم والتلميحات عند الإخفاء. |
| مختبر الجودة | F4 · qusaykhadour/mahfazati-qa-agents · الهاتف واللوحي Redmi Pad 2 بدقة 1280x800. المرجع docs/01-workplan.md. نتائج الجولات القديمة لا تعتمد لهذه النسخة. |

### 15.2 منظومة العمل (كيف يعمل أي وكيل هنا)

1. اقرأ `docs/README.md` ثم `docs/03-decisions.md` ثم `docs/01-workplan.md` قبل أي عمل.
2. لا تبدأ أي ميزة جديدة قبل موافقة صاحب المشروع على الخطة.
3. بعد كل خطوة: سجّل في `docs/02-progress-log.md` (الأعطال في قسم «الأعطال»).
4. قبل إعلان الانتهاء: شغّل البوابات الست أعلاه.
5. الأرقام لا تُدّعى بلا قياس، وقدرة الاختبار السحابي لا تُوصف بما لم يحدث فعلاً (اقرأ 15.5).

### 15.3 الملفات المجمّدة (🔴 ممنوع لمسها)

`src/lib/crypt.ts` · `src/lib/pin-crypto.ts` · `src/db/sqlite-crypto.ts`

أي عمل على التشفير أو مفتاح الاسترداد يتم في وحدات جديدة مستقلة تستهلك واجهات هذه الملفات دون تعديلها (انظر `docs/09-recovery-key.md` §7).

### 15.4 قواعد التوافق الصارمة

| القاعدة | التفصيل |
|---|---|
| لا `MANAGE_EXTERNAL_STORAGE` أبداً | الوصول الشامل للملفات مرفوض؛ `plugins/withTabletFeatures.js` يُفشل `expo prebuild` إن ظهرت، و`scripts/verify-docs-sync.cjs` يفحصها في CI |
| SAF حصراً | مجلد «محفظتي» عبر Storage Access Framework فقط؛ يُحفظ معرّف الشجرة وحده، وقاعدة البيانات المشفّرة لا تُكتب هناك أبداً |
| العتاد اختياري | `android:required="false"` لـ fingerprint · biometrics · camera · telephony · camera.autofocus — لا استبعاد للأجهزة اللوحية أو بلا بصمة في Play |
| فصل PIN عن البصمة 100% | PIN يُضبط ويُفتح به على أي جهاز؛ البصمة طبقة ثانية اختيارية فقط إن وُجد مستشعر مسجّل — لا شرط `biometric.enrolled` لأي مسار أساسي |
| بلا كاميرا | لا `CAMERA` ولا QR ما دامت الصلاحية محجوبة (انظر قرار تأجيل QR) |
| Fail-Closed | لا كتابة ولا توليد مفتاح جديد عند فشل التشفير — الرسالة الهادئة ليست بديلاً عن المنع |

### تحديث 2027-01-02 · مرجع الإصدار السابق 4.6.9 (42)

- وفق [سجل البناء السابق](https://github.com/qusaykhadour/mahfazati/actions/runs/53085835426)، نجح البناء والتوقيع للبناء 42. مسار `maestro.yml` يدوي ويتحقق من أثر هذا المرجع فقط، ولا يختبر البناء 43. الجولة القديمة أدناه تخص إصداراً آخر.
- [تفاصيل فحص حدّ ٢٠ ألفاً](docs/01-workplan.md): طابقت الحالات الثلاث المعرّفات والمبالغ والترتيب بعد الاستيراد والفتح ورفض الحفظ وإعادة المحاولة، دون تعديل تنفيذ التخزين.

### 15.5 الفحص السحابي — الجولة `48800091535` (`Agent testers #4`)

شُغّلت على مستودع معمل الاختبار السحابي `mahfazati-qa-agents` في 2026-12-11. الجولة نفسها انتهت بحالة `success` على GitHub، **لكنها ليست فحصاً مكتملاً لكل الشخصيات**:

| البند | الحقيقة |
|---|---|
| الإصدار المفحوص فعلاً | **`3.8.0` / `versionCode 13`** — الـ APK أُخذ من الـ CI artifact `mahfazati-qa-x86_64-apk` (id `16501177618`) المبني على الكوميت `5320ad8`، **لا** `06c8444` (v3.8.1). سبب ذلك: الـ workflow يأخذ أحدث artifact متاح، ولم يكن هناك artifact جديد لكوميت v3.8.1. تقرير الشخصية نفسه يبدأ بـ `Mahfazati v3.8.0` |
| الشخصيات العربية الأربع | **نفّذت مسار الأجهزة فعلياً** وجمعت لقطات وأفعالاً: `ar-phone-light` 145 لقطة/498 فعلاً · `ar-phone-dark` 34/119 · `ar-tablet-dark` 48/139 · `ar-tablet-light` 45/151 |
| التقارير الكاملة | **واحد فقط:** `ar-phone-light` بدرجة **5/10** (`report.md` + `findings.json`). سجلّ الجولة نفسه يقول «9 reports from 1 personas، average score 5.0/10» |
| الشخصيات الإنجليزية الأربع | **لم تبدأ إطلاقاً** — صفر لقطة وصفر فعل: `en-phone-dark` · `en-phone-light` · `en-tablet-dark` · `en-tablet-light` |
| السبب الموحّد | **عطل مزوّد `OpenRouter` المجاني** في سجلّ الشخصيات الثماني: `[claude-code:unrecognized_model] {"model":"nvidia/nemotron-3.5-super-vl:free"}`. الثلاث العربية التي نفّذت ولم تُخرِج تقريراً انقطعت في **مرحلة كتابة التقرير** بالخطأ نفسه، بعد أخطاء عابرة في المسار (‏`500` ‏9/12/10 مرات · `507` ‏3 · `429` ‏3) |
| ما لم يُختبر فعلاً | التدوير الأفقي للتابلت 1280x800 · تخطيط Navigation Rail و Master-Detail · تباين بطاقة الرصيد الفاتحة بصرياً · تكبير الخط 115%–120% على جهاز حقيقي · الواجهة الإنجليزية كلها · الوضع الداكن على الهاتف |

**الأعطال المسجّلة في تقرير `ar-phone-light` (هاتف Pixel 7، فاتح، 100%):**

- **P0 (حاجب) — 🔴 سُحب البلاغ في 2026-12-12: ليس عطلاً في التطبيق.** البلاغ الأصلي قال «القفل لا يعود بعد مهلة ٤ ثوانٍ». الحقيقة: `AUTO_LOCK_MS = 15 * 60 * 1000` في `src/lib/security.ts` سطر 8 (ربع ساعة)، و`AUTH_GRACE_MS = 4000` في `src/lib/lock-guard.ts` سطر 27 هو **نافذة تجاهل أحداث `AppState` بعد انتهاء المصادقة**، لا مهلة إعادة قفل. سلوك الجهاز كان مطابقاً للتصميم: شجرة الواجهة `30/31/143.xml` بلا أي عقدة قفل، و`32.xml` (إقلاع بارد بعد `force-stop`) تحملها. السبب الجذري كان **نص الحزمة المُسلَّم للشخصية**: `AGENT_BRIEF.md` سطر 27 في معمل الاختبار قال «4 seconds re-lock grace». صُحّح النص إلى ١٥ دقيقة (مع الخطوتين ٢ و١٠ وأهداف الشخصيات الثماني في `personas.json`) في كوميت `7953775` على `main` في `mahfazati-qa-agents`، والنص الجديد يعدّ ظهور قفل داخل ١٥ دقيقة **عطلاً** لا نجاحاً.
- **P1:** شاشة إنشاء الميزانية غير موجودة — لا يمكن إنشاء ميزانية طعام شهرية 100,000 ولا التحقق من 25%.
- **P1:** بطاقة الصافي في التقارير تعرض `475,000 ل.س` بلا علامة `+` (الرئيسية تعرضها صحيحة `+475,000`).
- **P1:** واجهة «الرؤى والتحليلات» (شارة الصدق، زر إعادة التحليل، طابع آخر تشغيل) غير موجودة لا في الإعدادات ولا في التقارير.
- **P2:** RateCard لا تنفتح · أزرار الحفظ تتقاطع مع شريط التنقل السفلي · صف «المعاملات المتكررة» لا يستجيب · نافذة اللغة ظهرت مرة ثانية فوق الرئيسية · أهداف لمس أقل من 48dp.
- **قيد أدوات لا عطل تطبيق:** إدخال النص العربي مستحيل في هذه الجولة (type.py أسكي فقط وclipboard غير متاح)، لذا لم تُدخَل الملاحظات العربية ولا فحوص البحث العربي.

**خلاصة صادقة:** لا يمكن القول إن `v3.8.1` اجتاز الفحص البصري الكامل. الجولة أثبتت سلامة التدفقات الأساسية على الهاتف الفاتح، وسجّلت بلاغ `P0` في القفل **سُحب لاحقاً لأنه ناتج نص حزمة خاطئ لا عطل تطبيق** (أعلاه)، ولم تُخرِج إلا تقريراً واحداً من أربع شخصيات عربية نفّذت، ولم تبدأ الشخصيات الإنجليزية الأربع، ولم تفحص `v3.8.1` نفسه (الحزمة `v3.8.0` / `5320ad8`). **بقية الأعطال أعلاه (`P1`/`P2`) مفتوحة ولم تُعالج بعد** (الجولة وصلت بعد تجهيز الإصدار)؛ وإعادة الجولة على artifact مبني من `06c8444` شرط قبل أي ادّعاء بتغطية كاملة.

### 15.6 خارطة الطريق

| الإصدار | الهدف | الحالة |
|---|---|---|
| `v3.8.1` | بطاقة رصيد فاتحة مميّزة، تجربة تابلت، تجميد مواصفة مفتاح الاسترداد | ✅ منجز |
| `v3.9.0` | **مفتاح الاسترداد الطوارئ المطبوع** `Emergency Recovery Key` وفق `docs/09-recovery-key.md` المجمّدة + مسار استعادة `PIN` المنسي | ✅ **منجز (هذا الإصدار)** — `src/security/recovery/` كاملة (نواة + تخزين + تدفّق + واجهة + اختبارات)، والاختبار المتذبذب `CI #108` أُغلق بحتمية ١٠٠٪ |
| `v4.0.0` | تحسين الواجهة وقفل تحديث الأسعار الدائم والبحث العربي | ✅ منجز؛ عمل ما بعد الكم وQR لم يبدأ |
| `v4.1.0` | **هوية «الحبر واليشم»** على ٢٢ شاشة و٥٢ نافذة، بخطوط محلية وأيقونات متجهة ونظام نوافذ — **أذن المالك بالنشر من الفرع الرئيسي** | [حالة البناء](https://github.com/qusaykhadour/mahfazati/actions) |
| `v4.2.3` | إدخال البيانات مع لوحة المفاتيح | إصدار سابق، البناء 25 |
| `v4.2.4` | تصحيحات محلية وتوضيح مسار الدفتر وفصل بنية SQLite عنه | محلي، البناء 26، اجتازت الفحوص المحلية وغير منشور |
| `v4.3.0` | تسريع النسخ المشفّر، الربط بـ`PIN`، إحكام الاسترجاع، البصمة الذكية، مزامنة المغلف، وتبسيط الإعدادات | الإصدار الرسمي، البناء 27، مدفوع مع الوسم `v4.3.0` |
| `v4.3.1` | إصلاح قراءة مستوى البصمة وتفضيل الوسيلة، حماية مغلّف المفاتيح عند تغيير/إزالة `PIN`، مهلة نسخ سريع 45 ثانية، وفحص محاذاة `16KB` في CI | البناء 28، منشور بالوسم `v4.3.1` |
| `v4.3.2` | دفعات مترابطة واستعادة قابلة للتراجع، منع الكتابة عند تعذّر القراءة، حماية المفاتيح والرمز، دقة الصرف والتقسيم، وضبط التصدير والمحاذاة والتوثيق | البناء 29 |
| `v4.5.1` | إعادة ربط مكتبتَي الحركة وحماية الإقلاع | مرشّح للإصدار، البناء 32 |
| `v4.4.0` | استرداد الدفتر وتغيير الرمز بعد الانقطاع، ضبط التصدير، تحسين أداء مئة ألف حركة والهوامش الآمنة | الإصدار السابق، البناء 30 |
| `v4.6.4` | ثبات الاختبارات وبوابات الجودة: التحقق من منحنى `easeOutCubic` وحراسة الإغلاق بحسم `useMotionReady` وإلغاء حركات التفكيك، تقليل الحركة في `SplashIntro`، بوابات `lint` و`check:headers` في CI، تنظيف التعليقات، وتدوير شهادة خادم الأسعار مع إبقاء التثبيت الصارم | مرشّح للإصدار، البناء 37 — مدفوع وموسوم بموافقة المالك؛ بوابة الجهاز والبناء السحابي معلّقان |

سجلّ الإصدارات السابقة الكامل محفوظ في `CHANGELOG.md`.

**مبدأ لا يُخترق في الطريق كله:** لا خادم، ولا مزامنة سحابية، ولا استعادة من المطوّر — كل شيء على جهاز المستخدم.

### 15.7 مفتاح الاسترداد الطوارئ — ما يعمل فعلاً في `v3.9.0`

| البند | الحقيقة في الشجرة |
|---|---|
| الصيغة | ٢٠ بايت (١٦٠ بت) ← **٤٠ محرفاً** `Base32 Crockford` في **٨ مجموعات × ٥** (٤ بيانات + ١ تدقيق `mod-37` مربوط برقم المجموعة). القيمة المقبولة تحمل **≈158.3 بت** لأن القيم `32..36` بلا رمز — تُسحب إنتروبيا جديدة، والحدّ معلن لا مخفي |
| التدقيق | `mod-37` لكل مجموعة + `mod-37` عام للفتحة؛ يكتشف الخطأ المفرد وتبديل محرفين داخل مجموعة وتبديل مجموعتين **قبل** أي اشتقاق |
| التطبيع | الأرقام العربية-الهندية والفارسية ← `0-9`، الحروف توحَّد كبيراً، محارف الاتجاه والفواصل تُحذف؛ `U` مرفوض دائماً برقم المجموعة |
| التغليف | `MFZREC01` (٧٢ بايت) = `PBKDF2-HMAC-SHA256` بـ**100,000 دورة** ← `HKDF-SHA256` ← `AES-256-CTR` + `HMAC-SHA256`؛ `keyId` من النص المشفّر **قبل** `MAC`؛ الفتحة **مستقلة عن `K_dev`** |
| التخزين | `expo-secure-store` ذرّياً: `mahfazati.profile.<spaceId>.recovery.slot.v1` + `.meta.v1` — **لا يمرّ عبر قاعدة البيانات المشفّرة** |
| البوابة | `runPinGatedRecoveryAction` — تحقّق ثم `true` حرفياً ثم تنفيذ؛ **لا بصمة** في أي مسار من مسارات المفتاح |
| المسارات | إنشاء · تدوير ذرّي (يميت الورق القديم) · إلغاء · **اختبار المفتاح** · استعادة `PIN` منسي على جهاز بديل · تذكير سنوي `opt-in` |
| المجمّد | `src/lib/crypt.ts` · `src/lib/pin-crypto.ts` · `src/db/sqlite-crypto.ts` — **لم تُمسّ**؛ التوسعة كلها في وحدات جديدة |
| الحدّ الصادق | الورقة **سرّ مادي**: من يقرأها يحاول الفك على أي جهاز يملكه بلا حدّ محاولات خارج جهازك؛ لا استعادة من خادم ولا من المطوّر، ولا `QR` ولا كاميرا (مؤجَّل إلى `v4.0`) |
