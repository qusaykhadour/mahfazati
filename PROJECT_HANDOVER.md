# 📦 PROJECT_HANDOVER · مرجع تسليم المشروع الدائم

> آخر تحديث: 2026-11-18 · الإصدار v2.0.0 (versionCode 2) · مستودع: https://github.com/qusaykhadour/mahfazati
> هذا الملف هو المرجع الدائم لأي مطوّر أو وكيل ذكاء صناعي يعمل على المشروع مستقبلاً.

---

## 1. نظرة عامة

**محفظتي (Mahfazati)** — تطبيق أندرويد لإدارة المال الشخصي، Offline-first بالكامل، عربي RTL، يعمل محلياً بلا خوادم وبلا إنترنت (إلا لجلب أسعار الصرف عند الطلب).

- **Stack:** React Native 0.88 · Expo SDK 58 · expo-router · TypeScript · Hermes · New Architecture (Fabric)
- **Package:** `com.mahfazati.app` · minSdk 24 · targetSdk 36 · compileSdk 37
- **البيانات:** AsyncStorage (SQLite داخلي) مشفّرة بالكامل — انظر القسم 3.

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
├── components/     # LockGate · TabBar · TxForm (بإيصال مشفّر) · PieChart · LineChart · RateChart · ui.tsx
└── lib/            # المنطق الصرفي
    ├── types.ts     # الأنواع: Account/Tx(appliedRate, receipt)/Debt/Goal/Settings/RatePoint/DB
    ├── money.ts     # مبالغ بأصغر وحدة، 5 عملات، تحويل عبر SYP، وsnapshotRate لحفظ السعر تاريخياً
    ├── storage.ts   # تحميل/حفظ DB + تحقق عميق (يشمل appliedRate/receipt/rateHistory) + purgeAll
    ├── receipts.ts  # ⭐ إيصالات مشفّرة: ضغط ← تشفير ← documentDirectory/receipts/<profile>/
    ├── rate-history.ts  # ⭐ سجل أسعار تاريخي: append/rateSeries/seriesChangePct + قصّ على السقف
    ├── crypt.ts     # ⭐ التشفير المزدوج (القسم 3)
    ├── backups.ts   # نسخ داخلية يومية (7 أيام) + نسخة أمان قبل الاسترجاع
    ├── rates.ts     # جلب أسعار sp-today (سوق دمشق الموازي) + تحليل HTML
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
- **الصلاحيات النهائية:** INTERNET + VIBRATE + البصمة (+ `POST_NOTIFICATIONS` و`RECEIVE_BOOT_COMPLETED` من وحدة الإشعارات تلقائياً). المحجوبة عبر `app.json` → `android.blockedPermissions` فتُولَّد بـ `tools:node="remove"`: `READ_EXTERNAL_STORAGE` · `WRITE_EXTERNAL_STORAGE` · `RECORD_AUDIO` · `SYSTEM_ALERT_WINDOW` — لا تُزل هذه الحجبات (كل واحدة منها تفتح مراجعة إضافية في Google Play).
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
| 🟡 متوسطة | **قفل PIN احتياطي** | LockGate حالياً بصمة/وجه + device fallback؛ أضف PIN مخزن مشفراً كخيار ثانٍ |
| 🟡 متوسطة | **إيصالات متعددة لكل حركة** | البنية الحالية `Tx.receipt` واحد؛ التوسعة: مصفوفة `receipts[]` مع ترحيل بسيط في `sanitizeTx` |
| 🟢 منخفضة | **تصدير النسخة بكلمة مرور** | تشفير ملف التصدير AES بمفتاح مشتق من كلمة مرور (PBKDF2 موجود جاهز في crypt.ts) |
| 🟢 منخفضة | **تكرار تلقائي للأسعار بالخلفية** | expo-background-task + fetch أسعار يومياً لتغذية `rateHistory` بلا فتح التطبيق |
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
5. أي رفع لاحق: ارفع `versionCode` إلى 4 و`version` إلى 3.1.1 أو 3.2.0.

### ملاحظة مهمة عن R8

تفعيل `minifyEnabled` يجعل `mapping.txt` إجبارياً لفك رموز الأعطال — احتفظ به لكل إصدار تُنشره، ولا تُعِد استخدام خريطة إصدار آخر. إن ظهر عطل `ClassNotFoundException` بعد التفعيل على جهاز حقيقي، فالحل إضافة قاعدة `-keep` في `android/app/proguard-rules.pro` عبر `extraProguardRules` في `expo-build-properties` (لا تُعطّل R8 كاملاً).
