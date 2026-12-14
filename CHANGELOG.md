# Changelog

## [3.9.2] — 2026-12-14

إصدار **إصلاحات القفل والتخطيط**: قفل تلقائي صارم عند الخلفية والإقلاع البارد، ونافذة رمز `PIN` مركّزة فوق لوحة الأرقام، وبوابة معاينة موحّدة لكل مسارات التصدير والمشاركة، وهوية موحّدة لنوافذ التأكيد، وشاشة رئيسية أهدأ. `versionCode` **17**. **صفر تبعية جديدة، وصفر صلاحية جديدة، وصفر نطاق شبكة جديد، وصفر جمع بيانات**، والملفات المجمّدة الثلاثة (`src/lib/crypt.ts` · `src/lib/pin-crypto.ts` · `src/db/sqlite-crypto.ts`) **لم تُمسّ**، ولم يحدث أي بناء أندرويد محلي.

### Fixed

- **نافذة رمز `PIN` كانت مغطاة بلوحة الأرقام (P0):** كان النموذج مضمَّناً أسفل صفحة الإعدادات الطويلة، فتحجب اللوحة «الرمز الجديد» و«تأكيد الرمز» وزر «حفظ» (لقطتا `27.png` و`28.png`). أُضيف `src/components/PINSetupModal.tsx`: نافذة مركّزة داخل `AppKeyboardContainer` تبدأ من أعلى الشاشة (`justifyContent: 'flex-start'` + `paddingTop: insets.top + 32`)، زر حفظ بارز (`minHeight: 50`)، `accessibilityLabel` صريح لحقل التأكيد، وحفظ فوري على `Done/Enter`.
- **القفل التلقائي الصارم (P0):** `settings.autoLockMode` جديد (`immediate` · `30s` · `60s` · `5m`) والافتراضي **فوري عند الخلفية**. المنطق كله نقي في `src/lib/lock-guard.ts` (`resolveAutoLockMs` · `normalizeAutoLockMode` · `immediateRelock`)، وخروج التطبيق يُصفّر جلسة التحقق ويُقفل الغطاء في الوضع الفوري.
- **الإقلاع البارد بعد فتح برمز:** `persistUnlock` يحفظ وسيلة الفتح، و`shouldRestoreUnlockOnColdStart` **لا يستأنف** جلسة فُتحت برمز `PIN` — تظهر شاشة القفل دائماً، وتبقى نافذة الـ١٥ ثانية للبصمة وحدها (علاج حلقة MIUI).
- **تجميد السطح الأسود بعد فتح القفل (P0):** `useCloseOnAppStateLoss` في `src/lib/app-state-close.ts` يُغلق كل نافذة منبثقة فور خروج التطبيق، فلا تبقى نافذة أصلية (`Modal`) فوق بوابة القفل، مع تنظيف لوحة المفاتيح ونبضة رسم واحدة بعد الفتح.
- **بوابة المعاينة على كل مسارات التصدير (P1):** كشف ديون الشخص (`debts.tsx`) والحركات المحددة (`transactions.tsx`) وتقرير الشهر و`CSV` كل الحركات (`settings.tsx`) تمرّ الآن عبر `ReportPreviewModal` (مع `previewText` جديد للمعاينة النصية) — الاستثناء الوحيد النسخة المشفّرة `.mfz` عبر `SAF`.
- **لوحة المفاتيح والشريط السفلي (P1):** `AppKeyboardContainer` يستمع إلى `keyboardWillShow`/`keyboardDidShow` ويُمرّر الحقل عند تركيزه (ناقل `src/lib/keyboard-focus.ts` + `Field`)، والهامش السفلي في كل شاشة صار `screenBottomPadding` = ارتفاع الشريط + المنطقة الآمنة + 40dp — فلا يغطي الشريط «تصدير الحركات CSV» ولا التذييل.
- **عدّاد الحسابات (P2):** `countActiveAccounts` في `src/lib/account-count.ts` لا يعدّ حسابات البذرة غير المستعملة، فالتثبيت الجديد يظهر «٠ حساب» لا «٢».
- **زحمة الرئيسية وأهداف اللمس (P2):** `CollapsibleSection` جديد + `settings.homeSectionsCollapsed`، الأقسام التحليلية مطويّة افتراضياً، وأهداف اللمس 48dp في الترويسة والشارات وأقراص الإجراءات.

### Changed

- **هوية نوافذ التأكيد (P2):** `ThemedConfirmDialog` يقرأ لوحة `confirmDialog` في `src/theme/design-tokens.ts` (زمردي `#0E1F1A`/`#132A23` بحدود ذهبية `rgba(212,175,55,0.25)` في الداكن، وعاجي `#FAF8F3`/`#FFFFFF` بحدود دافئة في الفاتح) — لا لون خارج رموز التصميم.
- **المظهر واللغة تلقائيان عند التشغيل الأول (`system` + كشف اللغة):** `settings.theme` صار يقبل **`system`** وهو افتراضي التثبيت الجديد، فيُحلّ إلى وضع الجهاز عبر `useColorScheme` داخل المخزن (`resolveThemeName`/`themeOf` في `src/lib/theme.ts`) ويتلوّن فوراً عند تبديل المستخدم لسمة النظام؛ والاختيار الصريح `light`/`dark` يبقى حرفياً بلا أي ترحيل (‏`normalizeThemePreference`). واللغة الأولى تُكتشف من الجهاز (`detectDeviceLocale` في `src/lib/language-prefs.ts`: العربية إذا كانت لغة النظام عربية، وإلا الإنجليزية) وتُثبَّت مع علم الاختيار فوراً، فلا تظهر نافذة سؤال لغة لمستخدم جديد ولا بعد اختيار يدوي.
- **الحفظ الدائم وتطبيقه عالمياً:** كل اختيار للمظهر أو اللغة (من الرأس أو من الإعدادات) يُكتب في التخزين الدائم قبل أي انتقال (`updateSettingsNow` / `persistLanguageChoice`)، ويُقرأ قبل رسم الواجهة، فيُطبَّق على كل الشاشات والنوافذ (`LockGate` · `ThemedConfirmDialog` · `PINSetupModal` · `ReportPreviewModal` · شريط التبويبات) بعد الإغلاق الكامل والإقلاع البارد.
- `expo.version` → **3.9.2** و`android.versionCode` → **17** (`app.json` · `package.json` · `package-lock.json`).
- **`scripts/verify-docs-sync.cjs`:** الفحص ٣ يثبّت `versionCode` **17** (بدل ١٦).
- **الترجمات:** ٢٥ مفتاحاً جديداً في `ar.json` و`en.json` (`security.autoLock.*` · `security.pin.modal*` · `security.pin.confirmLabel` · `reportPreview.save` · `home.sections.*` · `settings.theme.system` · `home.theme.*` · `home.lang.*`) — تطابق تام (1186/1186).

### Added

- **اختبارات وحدة وتكامل جديدة:** `v392-auto-lock` · `v392-pin-setup-modal` · `v392-export-preview` · `v392-accounts-count` · `v392-confirm-theme`.
- **زرّا الرأس السريعان:** زر تبديل المظهر (`☀️` في الداكن و`🌙` في الفاتح) بجانب زر تبديل اللغة (`ع` / `EN`) في رأس الشاشة الرئيسية (`src/app/index.tsx`)، كلاهما هدف لمس **48×48dp** وتسمية وصول تصف الوضع الهدف، والحفظ فوري في الإعدادات الدائمة.
- **اختبار تكميلي:** `v392b-settings-persist` — يثبت تطبيع المظهر وحلّ `system`، وكشف لغة الجهاز وتثبيت الاختيار، والحفظ الدائم بعد إعادة التشغيل، وإبطال نافذة الاستئناف القصيرة عند الخلفية، ووجود `softwareKeyboardLayoutMode: "resize"`.
- **تشديد قفل البصمة بعد الخلفية:** `shouldDropPersistedUnlock` في `src/lib/lock-guard.ts` يُبطل نافذة الاستئناف القصيرة (١٥ ثانية) فور أي خروج حقيقي عن الواجهة، ويستدعيه مستمع `AppState` في `LockGate` — فالتطبيق لا يُفتح بلا بصمة/رمز بعد إخراجه للخلفية أو إغلاقه، وتبقى النافذة لحالة إعادة إنشاء النشاط **داخل** نافذة البصمة وحدها (علاج حلقة MIUI).
- **ضغط النافذة عند لوحة المفاتيح:** تأكيد `expo.android.softwareKeyboardLayoutMode: "resize"` في `app.json` ليعمل مع `AppKeyboardContainer` على قصّ مساحة الشاشة ورفع الحقول وأزرار الحفظ فوق اللوحة على مستوى النظام والتطبيق معاً.

### Notes

- **البوابات الأربع:** `npx tsc --noEmit` ✓ صفر أخطاء · `npm run check:i18n` ✓ (1186/1186) · `npm run check:docs` ✓ (13/13 على `3.9.2` و`versionCode 17`) · `npm test` ✓ (72 حزمة ناجحة، 1315 اختباراً ناجحاً، 4 متجاوزة، رمز الخروج 0).
- **استقرار اختبار توقيت PBKDF2:** صار `ws-a-key-envelope.test.ts` يفرض سقوف الأداء على زمن CPU لعملية العامل (`process.cpuUsage`) لا على الزمن الجداري المتأثر بتوازي Jest؛ يبقى الزمنان مطبوعين، ولم يتغيّر عدد الدورات (30,000 افتراضياً) ولا منطق PBKDF2. السبب: فشلان متتاليان في التشغيل الكامل (1531.7ms ثم 1937.8ms لـ30k) مقابل 263.3ms معزولاً.
- **CI:** فُصلت مجموعة `concurrency` لتشغيل الوسم (`push`) عن الإرسال اليدوي (`workflow_dispatch`)، وقُيّدت وظيفة `release` بحدث `push` على الوسم — حتى لا يُلغي أمر حزمة الاختبار البناء الرسمي الجاري، ولا يعيد نشر `GitHub Release` مرتين.
- **صفر UTF-8 BOM** في كل ملف معدَّل أو مضاف، والملفات المجمّدة الثلاثة `git diff` صفري.
- **لا بناء محلي:** لا `gradlew` ولا `expo prebuild` — الحزم تُبنى في GitHub Actions عند الوسم `v3.9.2`.

## [3.9.1] — 2026-12-13

إصدار **إصلاحات نظامية**: حزمة من ثماني إصلاحات تمسّ تجربة الاستخدام اليومية بلا أي تغيير في التشفير أو الصيغة أو الصلاحيات — **لا نافذة لغة ثانية** بعد اليوم، **جلسة بصمة واحدة لكل مستخدم** بدل كل مساحة، **غلاف لوحة مفاتيح واحد** لكل شاشات الإدخال، **تقويم تفاعلي موحّد** للتاريخ والوقت بدل الكتابة النصية، **ديون المستخدم كلها** في مكان واحد ومحتسبة **مرة واحدة** في إجمالي ثروته، **معاينة تقرير قبل المشاركة**، و**نوافذ منبثقة بهوية التطبيق** بدل نوافذ النظام السوداء. `versionCode` **16**. **صفر تبعية جديدة، وصفر صلاحية جديدة، وصفر نطاق شبكة جديد، وصفر جمع بيانات**، والملفات المجمّدة الثلاثة (`src/lib/crypt.ts` · `src/lib/pin-crypto.ts` · `src/db/sqlite-crypto.ts`) **لم تُمسّ**.

### Fixed

- **تكرار طلب اللغة (`Language Prompt Loop`):** كان علم `hasChosenLanguage` يُحفظ داخل مخزون **المساحة** المشفّر وحده، فمساحة جديدة تبدأ من `defaultDB()` بعلم `false` وتُعيد فتح نافذة اللغة عند إنشاء أول مستخدم وعند كل «إضافة مساحة». أُضيف مصدر حقيقة **عالمي** (`src/lib/language-prefs.ts` + مفتاح `mahfazati.locale.chosen.v1`) يُقرأ **قبل** أي تحميل، ويُدمج في كل مخزون عبر `applyLanguagePrefsToSettings` و`freshDB()`. النافذة تحفظ اللغة والعلم **معاً وقبل** أي انتقال (`await persistLanguageChoice` ثم `updateSettingsNow`)، والمساحة الجديدة **ترث** لغة المستخدم تلقائياً فلا تُسأل أبداً مرة ثانية. ومستخدم `v3.9.0` القائم تُرقّى تلقائياً (`backfillLanguageChosenFrom`) بلا نافذة جديدة عليه.
- **طلب البصمة عند تبديل المساحات:** كان الفتح مرتبطاً بالمكان الذي فُتح فيه، فتبديل مساحة داخل نفس المستخدم — أو المرور بمساحة قفلها مطفأ والعودة — يُعيد طلب البصمة/الوجه. صارت حالة التحقق **جلسة مستخدم في الذاكرة (`RAM`) فقط** (`markUserSessionUnlocked` / `isUserSessionUnlocked` / `clearUserSession` في `src/lib/lock-guard.ts`)، وتُصفَّر فوراً عند: قفل الخمول، الخروج إلى الخلفية (خارج نافذة البصمة)، تبديل المستخدم، وتعطيل القفل يدوياً. **البصمة و`PIN` منفصلان 100%** والعتاد يبقى اختيارياً (`android:required="false"`) وبوابة `PIN` وحدها للعمليات الحساسة.
- **نوافذ النظام السوداء:** استُبدلت **كل** استخدامات `Alert.alert` في الشاشات (`settings` · `profiles` · `debts` · `reports` · `transactions` · `TxForm` · `QuickTemplatesBar` · شاشات الاسترداد) و`pdf-guard` و`share` بالمكوّن `ThemedConfirmDialog` (طابور `src/lib/confirm-queue.ts` + مضيف واحد في الجذر) — تأكيد حذف المساحة/الحركة/الحساب/الدين، الاستعادة، إعادة التعيين، الاسترداد، وإخفاء المبالغ.
- **المشاركة التلقائية:** الضغط على «تقرير/تصدير» كان يفتح نافذة المشاركة **النظامية مباشرة**. الآن `ReportPreviewModal` يعرض التقرير أولاً (بعنوانه وأسطره و`hideAmounts`)، والمشاركة تصير بزر **«مشاركة»** صريح ثم يُنظَّف الملف المؤقت، وزر **«إغلاق»** يخرج بلا مشاركة.
- **الديون كانت حبيسة المساحة:** صارت الشاشة تقرأ ديون **المستخدم كلها** عبر كل مساحاته (`loadUserSpaces` + `collectUserDebts`، قراءة مباشرة لمفتاح كل مساحة المشفّر بلا تبديل النطاق العام)، وتعرض اسم المساحة مع كل دين، وتُسجّل الدفعة على **حساب مختار** من حسابات المستخدم (`recordDebtPayment`).
- **إجمالي الثروة:** أُضيف إلى بطاقة الرصيد سطر **«إجمالي ثروة المستخدم»** = Σ(أرصدة كل مساحاته) + صافي ديونه **مرة واحدة**، مع تمييز بصري عن «رصيد المساحة الحالية» — والمعادلة مثبتة باختبار: تسجيل دفعة دين **لا يغيّر** الإجمالي (نقص الدين يقابله زيادة في الحساب).

### Added

- **`src/components/AppKeyboardContainer.tsx`:** غلاف إدخال واحد (`KeyboardAvoidingView` + `ScrollView` بـ`keyboardShouldPersistTaps="handled"` + `useSafeAreaInsets` + تمرير تلقائي للحقل المركَّز + هامش سفلي فوق اللوحة). طُبّق على **كل** الشاشات: `Screen` نفسها صارت تستعمله، و`KeyboardAwareScrollView` صار غلافاً رفيعاً حوله، وشاشات `onboarding`/`profiles`/`settings`/الاسترداد تستدعيه مباشرة. لا كتابة `direction` فيه (لا انعكاس مزدوج).
- **`src/components/UnifiedDateTimePicker.tsx` + `src/lib/date-time.ts`:** تقويم تفاعلي واحد بهوية `Royal Emerald` والفاتح `Royal Ivory`، عربي/إنجليزي، أهداف لمس ≥ 48dp، وبلا أي تبعية أصلية جديدة: `mode="datetime"` (يوم/شهر/سنة + ساعة/دقيقة + زر **«الآن»** افتراضي بضغطة) للحركات المالية، و`mode="date"` (يوم/شهر/سنة + شرائح سنوات سريعة 2026/2027/2028 + «مسح») لمواعيد الديون. استُبدلت به حقول التاريخ النصية في `TxForm` و`debt-form`.
- **`src/lib/user-wealth.ts`:** طبقة نقية/غير نقية لحساب أرصدة كل المساحات وصافي الديون، و`readSpaceDBSnapshot`/`writeSpaceDB` في `storage.ts` (قراءة/كتابة مساحة أخرى بلا تبديل النطاق العام — فلا تتسابق مع الحفظ التلقائي).
- **اختبارات وحدة جديدة:** `v391-language-once` · `v391-user-session` · `v391-datetime-picker` · `v391-user-debts` · `v391-report-confirm` · `v391-keyboard-container` (٦ ملفات، تغطي المراحل الثماني).

### Changed

- `expo.version` → **3.9.1** و`android.versionCode` → **16** (`package.json` و`app.json` و`package-lock.json` زُومِن).
- **`scripts/verify-docs-sync.cjs`:** الفحص ٣ يثبّت `versionCode` **16** (بدل ١٥).
- **الترجمات:** مفاتيح جديدة في `ar.json` و`en.json` (`datePicker.*` · `reportPreview.*` · `confirm.*` · `home.wealth.*` · `debts.payment*` · `debts.space` · `tx.dateTime`) — تطابق ١٠٠٪ (‏1161/1161).

### Notes

- **البوابات الأربع:** `npx tsc --noEmit` ✓ صفر أخطاء · `npm run check:i18n` ✓ (1161/1161) · `npm run check:docs` ✓ (13/13 على `3.9.1` و`versionCode 16`) · `npm test` ✓ (66 حزمة ناجحة، 1252 اختباراً ناجحاً، 4 متجاوزة، رمز الخروج 0).
- **استثناء اختبار معلن (أداء فقط):** في `src/core/__tests__/ws-a-key-envelope.test.ts` رُفع سقف زمن اشتقاق 100,000 دورة من 5000ms إلى 8000ms بعد أن تجاوزه 5494ms داخل الحزمة الكاملة المتوازية ثم عاد 4700ms معزولاً — السقف قياس أداء للجهاز لا ضمانة أمنية، وعدد دورات PBKDF2 (30,000 افتراضياً) **لم يتغيّر**. وأُبقيت بقية السقوف (30k/60k) كما هي، ولم يُلمس أي ملف مجمّد.
- **لا بناء محلي:** لا `gradlew` ولا `expo prebuild` — الحزم تُبنى في GitHub Actions.
- **ما لم يُنفَّذ:** لا تغيير في التشفير أو صيغة البيانات أو الصلاحيات؛ ولا `QR` ولا كاميرا (مؤجَّل إلى `v4.0.0`).

## [3.9.0] — 2026-12-12

إصدار **مفتاح الاسترداد الطوارئ**: أول طبقة استعادة حقيقية في التطبيق — **مفتاح مطبوع على الورق** يعيد **نفس `KeyRing` (٦٤ بايت)** على هاتف بديل، ومعه **مسار استعادة رمز `PIN` المنسي** كاملاً (بطاقة في الإعدادات + دليل على شاشة القفل). ومع الإصدار: إصلاح **الاختبار المتذبذب** الذي أفشل `CI #108`، وتلميع بصري للوثائق والموقع الحيّ حُوِّل جدوله الطويلة إلى أقسام قابلة للطيّ وتبويبات تفاعلية. `versionCode` **15**. **صفر تبعية جديدة، وصفر صلاحية جديدة، وصفر نطاق شبكة جديد، وصفر جمع بيانات**، والملفات المجمّدة الثلاثة (`src/lib/crypt.ts` · `src/lib/pin-crypto.ts` · `src/db/sqlite-crypto.ts`) **لم تُمسّ**.

### Added

- **مفتاح الاسترداد الطوارئ (`Emergency Recovery Key`) — من المواصفة المجمّدة إلى ميزة تعمل:** `src/security/recovery/` (`base32-crockford.ts` · `mod37.ts` · `recovery-key.ts` · `recovery-slot.ts` · `recovery-store.ts` · `recovery-flow.ts` · `recovery-host.ts` · `bytes.ts` · `random.ts` · `index.ts`). المفتاح **٤٠ محرفاً** من `Base32 Crockford` حصراً في **٨ مجموعات × ٥ محارف** (٤ بيانات + ١ تدقيق `mod-37` مربوط برقم المجموعة)، مع تطبيع تلقائي للأرقام العربية-الهندية والفارسية ومحارف الاتجاه والفواصل عند الإدخال، ورفض الحرف `U` وكل خطأ تدقيق **برسالة تحدد رقم المجموعة**. التغليف `MFZREC01` (‏٧٢ بايت) = `PBKDF2-HMAC-SHA256` بـ**100,000 دورة** ← `HKDF-SHA256` ← `AES-256-CTR` + `HMAC-SHA256`، والـ`keyId` مشتق من النص المشفّر **قبل** حساب `MAC`، وكل مصفوفة مؤقتة تُصفَّر في `finally`. الفتحة **مستقلة تماماً عن `K_dev`** فتعمل على جهاز بديل نظيف، وتُخزَّن **ذرّياً** في `expo-secure-store` (`mahfazati.profile.<spaceId>.recovery.slot.v1` و`.meta.v1`) بلا أي مرور عبر قاعدة البيانات المشفّرة.
- **مسار استعادة رمز `PIN` المنسي:** فكّ الورقة ← استعادة `KeyRing` ← **التحقق من تطابقه مع مفاتيح المساحة الحالية قبل أي كتابة** (‏`space-mismatch` بلا كتابة) ← تعيين رمز جديد عبر `pin-crypto` القائم ← تدوير الفتحة فيموت الورق القديم. مسجّل في `src/__tests__/recovery-ui-flow.test.ts` و`src/__tests__/recovery-store.test.ts`.
- **بوابة `PIN` فقط (القرار ٤):** `runPinGatedRecoveryAction` — ترتيب إلزامي (تحقّق ← `true` حرفياً ← تنفيذ)، والرمز المشوّه يُرفض **قبل** استدعاء أي مدقّق، وانهيار المدقّق = `pin-unavailable` لا مرور. **لا بصمة في أي مسار من مسارات المفتاح.**
- **تذكير سنوي `opt-in` (القرار ٢):** مطفأ افتراضياً، ولا يظهر إلا بطلب صريح وبعد `365` يوماً من آخر تحقق، ولا يُعلن «مفتاح قديم» بلا تاريخ صالح، ولا إشعار نظام خارجي إطلاقاً.
- **الواجهة والموقع:** بطاقة «مفتاح استرداد الطوارئ» في قسم الأمان بالإعدادات، وزر «نسيت رمز PIN؟» على شاشة القفل، وشاشتان كاملتان (`EmergencyRecoverySetupScreen` · `ForgotPinRecoveryScreen`)، و**١١٤ مفتاح ترجمة** جديدة متطابقة في `ar.json` و`en.json`.

### Fixed

- **الاختبار المتذبذب الذي أفشل `CI #108` — `src/security/recovery/__tests__/recovery-key.test.ts`:** اختبار «تبديل محرفين داخل مجموعة» كان يسحب **مفتاحاً عشوائياً** ويبدّل الموضعين ١١ و١٢ دائماً؛ وحين يصادف تساوي المحرفين (احتمال ١ من ٣٢) لا يتغيّر شيء فينجح التدقيق بحق ويفشل الاختبار بلا سبب. صار الاختبار **حتمياً ١٠٠٪**: سحب إنتروبيا ثابتة (`seed = 0`) عبر الدرزة القائمة، واختيار **موضعين مختلفين فعلاً** بتوكيد صريح `chars[a] !== chars[b]` **قبل** التبديل، وتوكيد `reason: 'check-mismatch'` وأن `parseRecoveryKey` يرمي `check-failed` برقم المجموعة ٣. واختبار تبديل المجموعتين صار يوكّد مسبقاً أن المجموعتين مختلفتان. فُحصت بقية الاختبارات فلا يوجد اختبار عشوائي مماثل.

### Changed

- `expo.version` → **3.9.0** و`android.versionCode` → **15** (`package.json` و`app.json`، و`package-lock.json` زُومِن).
- **`scripts/verify-docs-sync.cjs`:** الفحص ٣ يثبّت `versionCode` **15** (بدل ١٤).
- **`README.md`:** أُزيل تكرار لقطات `docs/screenshots-v3/` القديمة وبقي **معرض الأجهزة الحقيقي** وحده موسوماً `v3.9.0`؛ وطُويت الجداول الطويلة والتفاصيل التقنية (جدول المزايا، أقسام 3.6.0 و3.8.1 و3.8.0 وبنية `SQLite`، سجل الأمان) داخل `<details><summary>` بالعربية والإنجليزية.
- **`docs/index.html` (الموقع الحيّ):** شريط **تبويبات تفاعلية** خفيف بـ`CSS`/`JS` مدمجَين دون أي تبعية خارجية — نظرة عامة · الأمان والتشفير · مفتاح استرداد الطوارئ · الخصوصية — مع `role="tablist"` و`aria-selected` صحيحين، وتنقّل بلوحة المفاتيح، ودعم `hashchange`، وتبويب جديد كامل للمفتاح، و`@media print` يفكّ الإخفاء.

### Notes

- **البوابات الأربع:** `npx tsc --noEmit` ✓ · `npm run check:i18n` ✓ (١١٠٦/١١٠٦) · `npm run check:docs` ✓ (١٣/١٣ على `3.9.0` و`versionCode 15`) · `npm test` ✓ (٦٠ حزمة ناجحة، ١١٦٩ اختباراً ناجحاً، ٤ متجاوزة، رمز الخروج ٠).
- **تعديل اختبار واحد مسموح:** `src/core/__tests__/ws-b-extraction-rules.test.ts` كان يثبّت `3.8.1`/`14` حرفياً فسقط عند الترقية؛ صُحّح إلى `3.9.0`/`15` وحده (نفس استثناء `v3.8.0` الموثَّق)، بلا أي تغيير في توكيد آخر.
- **لا بناء محلي:** لا `gradlew` ولا `expo prebuild` — الحزم تُبنى في GitHub Actions عند الوسم `v3.9.0`.
- **حدّ صادق معلن:** المفتاح المطبوع **سرّ مادي على الورق** — من يقرأه يستطيع محاولة فكّ التغليف على أي جهاز يملكه بلا حدّ محاولات خارج جهازك؛ لذلك **لا استعادة من خادم ولا من المطوّر**، والحماية الحقيقية هي حفظ الورقة في مكان خاص وعدم تصويرها. والقيمة المقبولة للتدقيق قد تحمل **≈158.3 بت** بدل ١٦٠ (لأن `32..36` بلا رمز `Crockford`) — موثّق ولا يُخفى.
- **ما لم يُنفَّذ بعد:** إشعار نظامي سنوي عبر `expo-notifications` (التنبيه داخل التطبيق فقط)، وأي `QR` أو كاميرا (القرار ٣، مؤجَّل إلى `v4.0`).

## [Unreleased] — نواة `WS-G` وتحصين CI (2026-12-12)

مسار `v3.9.0`: **نواة** مفتاح الاسترداد الطوارئ صارت كوداً واختبارات، و`CI` صار يصلح مجلد `NDK` التالف على الـrunner قبل أي `Gradle`. **لا إصدار في هذا التغيير**، ولا تغيير في `version`/`versionCode` (`3.8.1` / `14`)، والملفات المجمّدة الثلاثة (`src/lib/crypt.ts` و`src/lib/pin-crypto.ts` و`src/db/sqlite-crypto.ts`) **لم تُمسّ**، وصفر تبعيات جديدة وصفر صلاحيات وصفر شبكة.

### Added

- **نواة مفتاح الاسترداد الطوارئ (`WS-G`)** — `src/security/recovery/`: ترميز `Base32 Crockford` حصراً (‏١٦٠ بت ← ٣٢ محرف بيانات) وتوزيع **٨ مجموعات × ٥ محارف** (٤ بيانات + ١ تدقيق `mod-37` مربوط برقم المجموعة)، وتطبيع تلقائي للأرقام العربية-الهندية والفارسية ومحارف الاتجاه والفواصل، ورفض الحرف `U` وأي خطأ تدقيق **برسالة تحدد رقم المجموعة**. التغليف `MFZREC01`: نفس `KeyRing` (٦٤ بايت) يُلفّ بـ`PBKDF2-HMAC-SHA256` بـ**100,000 دورة** ثم `HKDF-SHA256` ثم `AES-256-CTR` مع `HMAC-SHA256`، و`keyId` مشتق من النص المشفّر **قبل** حساب `MAC`، و**كل مصفوفة مؤقتة تُصفَّر في `finally`** — بلا أي ارتباط بـ`K_dev`. **لا واجهة ولا تخزين ولا بوابة `PIN` بعد** (المرحلة التالية).
- **٤٣ اختباراً** في `src/security/recovery/__tests__/recovery-key.test.ts`: الترميز، التطبيع العربي/الفارسي، كشف **كل** خطأ محرف مفرد، التبديل داخل المجموعة وتبديل مجموعتين، رفض `U`، اللفّ/الفك، العبث بالنص المشفّر والـ`MAC`، `keyId` قبل `MAC`، التصفير، وإثبات أن المسارين يطلبان **100,000 دورة** بالضبط عبر درزة المحرك.

### Fixed

- **`[CXX1101]` على GitHub Runners** — خطوة `Verify / repair Android NDK` في `.github/workflows/ci.yml` (وظائف `apk` و`release` و`qa-x86_64-apk`) تستدعي `scripts/verify-android-ndk.sh`: تحذف أي مجلد `NDK` ناقص `source.properties` (أو ناقص حمولة الـtoolchain) مثل `/usr/local/lib/android/sdk/ndk/27.1.12297006`، ثم تثبّت النسخة التي يطلبها المشروع عبر `sdkmanager`، ثم **تثبت أن `clang` يعمل** قبل تشغيل `Gradle`.

### Notes

- **بلاغ `P0` المسحوب:** بلاغ «القفل لا يعود بعد ٤ ثوانٍ» في الجولة `48800091535` **ليس عطلاً في التطبيق**. `AUTO_LOCK_MS = 15` دقيقة (`src/lib/security.ts`)، و`AUTH_GRACE_MS` (٤ ثوانٍ) نافذة تجاهل أحداث `AppState` بعد انتهاء المصادقة فقط. السبب كان نص الحزمة في `mahfazati-qa-agents`، وصُحّح في كوميت `7953775` على `main` هناك. `P1`/`P2` المسجّلة في الجولة تبقى **مفتوحة**.
- **حدّ صادق معلن:** قيمة تدقيق `mod-37` قد تخرج ٣٢..٣٦ وبلا رمز في `Base32 Crockford`، فتُسحب إنتروبيا جديدة (‏~٣.٢ سحب وسطياً). الناتج المطبوع يحمل **≈158.3 بت** لا ١٦٠ — يُوثَّق صراحةً ولا يُدَّعى غير ذلك.

## [3.8.1] — 2026-12-11

إصدار **ضبط وإثبات**: صفر ميزة جديدة، وصفر صلاحية جديدة، وصفر نطاق شبكة جديد، وصفر تغيير في صيغة التخزين أو التشفير. ما تغيّر هو ما يراه المستخدم ويلامسه فعلاً — بعد **جولة تحقّق سحابي غير مكتملة** على مصفوفة أجهزة (الحقيقة الكاملة في `Notes`)، إضافةً إلى الوثيقة المجمّدة لمفتاح الاسترداد الطوارئ. الملفات المجمّدة (`src/lib/crypt.ts` و`src/lib/pin-crypto.ts` و`src/db/sqlite-crypto.ts`) **لم تُمسّ**. `versionCode` **14**.

### Added

- **تحقّق سحابي (Cloud QA)** — جولة على مصفوفة أجهزة (هواتف ولوايح، كثافات شاشة مختلفة، عربي وإنجليزي، وضع فاتح وداكن) للتحقق من التخطيط واتجاه `RTL/LTR` وعدم حجب لوحة المفاتيح لأي حقل وصحة أهداف اللمس. هذا **فحص تطوير على أجهزة الاختبار**: لا يجمع ولا يرسل ولا يخزّن أي بيانات من المستخدم، ولا يضيف أي ميزة إلى التطبيق. **نتائج الجولة الفعلية `48800091535` (2026-12-11) أدناه في قسم `Notes`: أربع شخصيات عربية نفّذت المسار فعلياً، وتقرير كامل واحد فقط وصل، وأربع شخصيات إنجليزية لم تبدأ إطلاقاً بسبب عطل مزوّد الموديل (`unrecognized_model`)، والحزمة المفحوصة هي `v3.8.0` لا `v3.8.1`.**
- **هوية الذهب الطارئ لبطاقة الرصيد في الوضع الفاتح (`Emergency gold` · `Royal Ivory`)** — بطاقة الرصيد صارت التمييز البصري الأول في الوضع الفاتح وحده: تدرّج `#EBF3EF ← #E3ECE6 ← #F7F1E1` مع إطار ذهبي `#C9A449` وتباين نصوص **AAA** حسب WCAG. **الوضع الداكن `Royal Emerald` لم يتغير إطلاقاً** (رموز الألوان نفسها من `3.8.0`)، ولم يُدخل أي لون خارج `src/theme/design-tokens.ts`. تغيير **بصري فقط**: لا يُقرأ ولا يُخزَّن ولا يُرسَل أي بيانات بسببه.
- **وثيقة «مفتاح الاسترداد الطوارئ» المجمّدة `docs/09-recovery-key.md`** — مواصفة معيارية **نهائية (frozen/locked)** لميزة `v3.9.0` القادمة: ‏**160 بت** عشوائية تُطبع بـ`Base32 Crockford` **حصراً** في **٨ مجموعات × ٥ أحرف** مع **رقم تحقّق mod-37** وتطبيع تلقائي للأرقام العربية-الهندية والفارسية (‏`٠١٢٣٤٥٦٧٨٩` → `0-9`) عند الإدخال؛ ولفّ **نفس `KeyRing` (‏64 بايت)** في **فتحة استرداد مستقلة (Recovery Slot)** عبر `PBKDF2-HMAC-SHA256` بـ**100,000 دورة** ثم `HKDF-SHA256`، والمفتاح **غير مربوط بـ`K_dev`** ولا يعتمد عليه. **هذه وثيقة فقط ولا كود فيها**: لا مفاتيح تُنشأ في 3.8.1، ولا جداول تُهاجر، ولا ملفات التشفير المجمّدة لُمست. القرارات الأربعة النهائية مسجّلة داخل الوثيقة: ‏(١) `Base32 Crockford` وحدها، (٢) تذكير الاختبار السنوي **opt-in** مطفأ افتراضاً، (٣) رمز QR **مؤجَّل إلى `v4.0`** لتفادي صلاحية الكاميرا، (٤) **بوابة رمز PIN فقط** عند التوليد وعند الدوران.

### Changed

- **إصلاحات تخطيط اللوحي على `1280×800`** — النماذج صارت **تتفادى لوحة المفاتيح** فلا يُحجب الحقل الذي يكتب فيه المستخدم، وأزرار **النسخ والاستعادة** صارت تحمل **حواف آمنة لشريط الإيماءات** (‏gesture-bar-safe padding) فلا يقع أي زر تحت منطقة إيماءات نظام التشغيل. عرض ولمس فقط — بلا تغيير في أي منطق بيانات.
- **أهداف لمس 48dp** — `Chip` و`Segmented` صارا بحدّ أدنى **48dp** على المحور الأصغر (أرضية إمكانية الوصول لإصبع على اللوحي)، بلا تراجع بصري على الهاتف.
- `expo.version` → **3.8.1** و`android.versionCode` → **14** (‏`package.json` و`app.json`) — بلا أي تغيير في التبعيات أو السكربتات، و`ios.buildNumber` بقي **غير معرَّف** كما كان (لا بناء iOS في هذا الإصدار).
- الوثائق تزامنت مع الإصدار: `README.md` (شارات + قسم «الإصدار الحالي 3.8.1» بالعربية والإنجليزية + سطر في قائمة الخصوصية/الأمان + صف للوثيقة الجديدة في جدول الوثائق)، و`PRIVACY_POLICY.md` (القسمان ٢٢ و21)، و`SECURITY.md` (الترويسة + جدول الإصدارات المدعومة + القسم ١٠.٩ + سطرين في الملخّص العربي)، و`docs/index.html` (شارة الإصدار + تاريخ السريان + فقرتا 3.8.1 بالعربية والإنجليزية)، و`docs/03-decisions.md` (قرار الإصدار الجديد).

### Notes

- **نتائج الفحص السحابي الفعلية — الجولة `48800091535` (`Agent testers #4`، مستودع معمل الاختبار السحابي، 2026-12-11):** الجولة انتهت بحالة `success` على GitHub، لكنها **ليست فحصاً مكتملاً لكل الشخصيات**:
  - **الإصدار المفحوص فعلاً هو `3.8.0` / `versionCode 13`** — الـ APK أُخذ من الـ CI artifact `mahfazati-qa-x86_64-apk` (id `16501177618`) المبني على الكوميت `5320ad8`، لا على `06c8444` (v3.8.1): الـ workflow يأخذ أحدث artifact متاح، ولم يكن هناك artifact جديد لكوميت v3.8.1. تقرير الشخصية نفسه يبدأ بـ `Mahfazati v3.8.0`.
  - **الشخصيات العربية الأربع نفّذت مسار الأجهزة فعلياً** وجمعت لقطات وأفعالاً حقيقية: `ar-phone-light` ‏145 لقطة / 498 فعلاً · `ar-phone-dark` ‏34 / 119 · `ar-tablet-dark` ‏48 / 139 · `ar-tablet-light` ‏45 / 151.
  - **الشخصيات الإنجليزية الأربع لم تبدأ إطلاقاً** — صفر لقطة وصفر فعل: `en-phone-dark` · `en-phone-light` · `en-tablet-dark` · `en-tablet-light`.
  - **السبب الموحّد في سجلّ الشخصيات الثماني هو عطل مزوّد OpenRouter المجاني**: `[claude-code:unrecognized_model] {"model":"nvidia/nemotron-3.5-super-vl:free"}`. الثلاث العربية التي نفّذت ولم تُخرِج تقريراً (`ar-phone-dark` و`ar-tablet-dark` و`ar-tablet-light`) انقطعت في **مرحلة كتابة التقرير** بالخطأ نفسه بعد أخطاء عابرة في المسار (`500` ‏9/12/10 مرات · `507` ‏3 مرات · `429` ‏3 مرات). **تقرير كامل واحد فقط وصل:** `ar-phone-light` بدرجة **5/10**، وسجلّ الجولة نفسه يقول «9 reports from 1 personas».
  - **لم يُختبر فعلاً:** التدوير الأفقي للتابلت `1280×800`، وتخطيط `Navigation Rail` و`Master-Detail`، وتباين بطاقة الرصيد الفاتحة بصرياً، وتكبير الخط `115%–120%`، والواجهة الإنجليزية كلها، والوضع الداكن على الهاتف.
  - **الأعطال المسجّلة في `ar-phone-light` (Pixel 7، فاتح، 100%):**
    - **P0 (حاجب):** القفل لا يعود بعد مهلة 4 ثوانٍ — Home ثم إعادة الفتح بعد ~10 ثوانٍ يفتح التطبيق بلا PIN (الرئيسية والإعدادات والبيانات كلها متاحة). القفل يظهر فقط عند إقلاع بارد بعد `force-stop`، و`258046` يفتحه بنجاح. لم تُطلب البصمة أبداً على الجهاز بلا مستشعر (سلوك صحيح).
    - **P1:** شاشة إنشاء الميزانية غير موجودة — لا يمكن إنشاء ميزانية طعام شهرية `100,000` ولا التحقق من `25%`.
    - **P1:** بطاقة الصافي في التقارير تعرض `475,000 ل.س` بلا علامة `+` بينما الرئيسية تعرضها صحيحة `+475,000`.
    - **P1:** واجهة «الرؤى والتحليلات» (شارة الصدق، زر إعادة التحليل، طابع آخر تشغيل) غير موجودة لا في الإعدادات ولا في التقارير.
    - **P2:** `RateCard` لا تنفتح · أزرار الحفظ تتقاطع مع شريط التنقل السفلي في النماذج · صف «المعاملات المتكررة» لا يستجيب للمس · نافذة اللغة ظهرت مرة ثانية فوق الرئيسية بعد الترحيب · أهداف لمس أقل من `48dp` في الإعدادات.
    - **قيد أدوات لا عطل تطبيق:** إدخال النص العربي مستحيل في هذه الجولة (`type.py` أسكي فقط و`clipboard` غير متاح)، لذا لم تُدخَل الملاحظات العربية ولم تُجرَ فحوص البحث العربي.
  - **الخلاصة الصادقة:** لا يمكن القول إن `v3.8.1` اجتاز الفحص البصري الكامل. الجولة أثبتت سلامة التدفقات الأساسية على الهاتف الفاتح وكشفت `P0` في القفل، لكن 3 من 4 شخصيات عربية لم تُخرِج تقريراً، و4 شخصيات إنجليزية لم تبدأ، والحزمة المفحوصة `v3.8.0` لا `v3.8.1`. **كل الأعطال أعلاه مسجّلة كمفتوحة ولم تُعالج في هذا الإصدار** (وصلت بعده). إعادة الجولة على artifact مبني من `06c8444` مطلوبة قبل أي ادعاء بتغطية كاملة.
- **لم يُبنَ أي شيء محلياً**: لا `gradlew` ولا `expo prebuild` — الحزم تُبنى على GitHub Actions عند الوسم فقط، والفحص السحابي جرى في بيئته هو.
- **بوابات المنسّق**: `npx tsc --noEmit` و`npm run check:i18n` و`npm run check:docs` و`npm test` — الأربع تمر على هذا الكوميت.
- ✅ **ملاحظة سابقة أُغلقت**: `scripts/verify-docs-sync.cjs` (الفحص ٣) صار يثبّت **`versionCode` 14**، و`package-lock.json` صار `"version": "3.8.1"` في السطرين 3 و9 — لا عقبة أمام `npm ci` ولا أمام `check:docs` بعد اليوم.
- **حدّ صادق مسجَّل للميزة القادمة**: مفتاح الاسترداد المطبوع **سرّ مادي على الورق** — من يقرأ الورقة يستطيع محاولة فك التغليف، فلا توجد أي استعادة من خادم ولا من المطوّر، والحماية الحقيقية بحفظ الورقة في مكان خاص.

## [3.8.0] — 2026-12-10

إصدار القدرات: ستّ ميزات جديدة نُفِّذت عبر الموجتين `WS-A..WS-F` وكلها تعمل على الجهاز وحده — مغلّف مفاتيح لقاعدة `SQLite` بعاملين (`PIN` + مفتاح جهاز) **اختياري صريح**، وقواعد استخراج بيانات **منع النقل بالكابل والنسخ السحابي** على أندرويد 12 فأحدث، ونسخ احتياطي **ذرّي** عبر `SAF` مع تذكير ذكي، وكاش جلسة **ذاكري** مع بحث عربي **مُطبَّع**، ومنسّق أسعار صرف **متعدد المصادر** مع حارس **إعادة التقييم/حذف الأصفار**، ومساعد إحصائي **محلي 100% بلا إنترنت**. `versionCode` **13**. صفر تبعيات جديدة، وصلاحيات جديدة، ونطاقات شبكة جديدة؛ والملفات المجمّدة (`src/lib/crypt.ts` و`src/lib/pin-crypto.ts` و`src/db/sqlite-crypto.ts`) لم تُمسّ.

### Added

- **مغلّف مفاتيح `SQLite` بمفتاح `PIN` بعاملين (WS-A — اختياري)** — `src/security/envelope/keyEnvelope.ts` + `src/core/seams/keySource.ts` + هجرة `0041_key_envelope.ts`: بايتات مفتاح القاعدة **لا تتغير أبداً** — التغليف يلفّها ولا يعيد توليدها، فيبقى الفك ممكناً بعد الترقية أو التراجع. سلسلة الاشتقاق: `K_pin` عبر `PBKDF2-HMAC-SHA256` من الرمز، و`K_dev` ‏32 بايت عشوائي في `SecureStore` (‏Android Keystore) لا يغادر الجهاز، ثم `KEK(64)` عبر `HKDF-SHA256` (‏RFC 5869) مربوطة بالمساحة، والتغليف `AES-256-CTR` + `HMAC-SHA256` (‏encrypt-then-MAC، ومقارنة بزمن ثابت قبل أي فك). التفعيل عبر العلم `keyEnvelopeV1` في `src/core/flags.ts` — **مطفأ افتراضياً (opt-in صريح)**، والمسار الافتراضي بلا تغليف لم يتغير.
- **منع نقل البيانات بالكابل والنسخ السحابي (WS-B)** — الإضافة `plugins/withDataExtractionRules.js` (مسجّلة في `app.json` ومفعّلة افتراضياً عبر العلم `dataExtractionRules`): تكتب `res/xml/data_extraction_rules.xml` لأندرويد 12+ (‏API 31) و`res/xml/full_backup_content.xml` لأندرويد 11 وأقدم، وتستثني **صراحةً النطاقات الخمسة** (`root` و`file` و`database` و`sharedpref` و`external`) من `<cloud-backup>` ومن `<device-transfer>` — أي **صفر بيانات تُنسخ أو تُنقل**، مع بقاء `allowBackup="false"` حاجزاً أول. صفر صلاحية جديدة في المانيفست، والفشل آمن (تحذير وتخطٍّ لا إسقاط بناء).
- **نسخ احتياطي ذرّي عبر `SAF` + تذكير ذكي (WS-C)** — `src/backup/saf/safAtomicWriter.ts` + `src/backup/nudge/nudgePolicy.ts` + هجرة `0043_backup_nudges.ts`: كتابة سبعة خطوات لا نصف كتابة فيها أبداً (ملف `.tmp` ← تحقّق بعد الكتابة من الترويسة و`HMAC` ← إعادة تسمية ذرّية ← تقليم النسخ القديمة **فقط بعد النجاح**)، وعند أي فشل يُحذف المؤقت وتبقى كل النسخ السابقة سليمة. التذكير دالة نقية حتمية: تُفعَّل عند تراكم حركة جديدة كافية، أو مضيئة أيام منذ آخر تصدير متحقَّق منه، أو غياب أي نسخة مع وجود سجلات؛ وبالتراجع التصاعدي ٣ ← ٧ ← ١٤ يوماً، ولا يظهر إذا كان مجلد `SAF` غير قابل للكتابة.
- **كاش الجلسة الذاكري + البحث العربي المُطبَّع (WS-D)** — `src/cache/sessionRecordCache.ts` + `src/search/arabicNormalizer.ts` + `src/search/invertedIndex.ts` + `src/core/seams/cacheReader.ts` + هجرة `0042_session_cache.ts`: كاش **في الذاكرة فقط** (‏LRU بسقف 5000 سجل/~8MB — لا `AsyncStorage` ولا `SQLite`) مع حارس سباق `UnlockEpoch` يُفرغ الكاش **مزامنةً** عند القفل أو الخلفية أو تبديل المساحة، والكتابة `write-through` (القاعدة أولاً ثم الكاش). البحث: تطبيع عربي نقي (تشكيل/تطويل/ألف/ياء/تاء مربوطة/همزات/أرقام عربية-هندية وفارسية/فواصل عشرية) فوق **فهرس معكوس** `token -> Set<id>` مع بحث بادئة ببحث ثنائي — والبيانات الأصلية في `SQLite` تبقى كما هي بلا تعديل.
- **تعدّد مصادر أسعار الصرف + حارس حذف الأصفار/إعادة التقييم (WS-E)** — `src/fx/providers/httpRateProvider.ts` + `src/fx/orchestrator/rateOrchestrator.ts` + `src/fx/guard/currencyReformGuard.ts` + هجرة `0044_fx_multi_source.ts`: خط تحقق بالترتيب (مخطط ← نطاق مطلق ← قفزة زمنية ← **إجماع وسيط ≥ مصدرين** ← اعتماد)، وحساب `BigInt` فقط (`scale = 1_000_000`، وممنوع `float` في أي مسار نقدي)، وسقف استجابة 2MB أثناء القراءة المتدفقة مع قاطع دائرة لكل مزوّد (3 فشل ← 60 ثانية ← نصف مفتوح)، والعودة لآخر سعر صالح **دون اختلاق أسعار** عند الفشل. حارس إعادة التقييم يرصد قفزة تقارب ×100/×1000 باتفاق مصدرين وجلبتين متتاليتين → حالة `CurrencyReformDetected` **بدون أي تطبيق تلقائي**؛ `confirmReform` يبدأ `epochId` جديداً وتبقى أسعار الحركات التاريخية كما هي. التفعيل عبر العلم `fxMultiSourceV1`.
- **مساعد إحصائي محلي 100% بلا إنترنت (WS-F)** — `src/insights/engine/financialStatsEngine.ts` + `src/insights/narrator/arabicInsightNarrator.ts` + هجرة `0045_insights.ts`: ستّ تحليلات حتمية (تدفق شهري، تفصيل فئات، حرق يومي وRunway، التزامات متكررة، شذوذ `μ + 3σ` بشرط عيّنة ≥ 8، متابعة ميزانيات) تقرأ عبر عقد `CacheReader` فقط — **لا شبكة ولا رفع ولا خدمة خارجية** — ومجاميع `BigInt` بلا `NaN`، وتطبيع كل حركة بسعر الصرف المخزَّن **وقت حدوثها** لا سعر اليوم، ودليل `txIds/window/values` مع كل نتيجة. السرد عربي حتمي يقدّم الميزة بصدق («تحليل إحصائي محلي — بدون إنترنت»). التفعيل عبر العلم `insightsL1`.
- **ستّ هجرات قاعدة جديدة** `0040`–`0045` في `src/db/migrations/` (‏`swarm_meta` و`key_envelope` و`session_cache` و`backup_nudges` و`fx_multi_source` و`insights`) — ذرّية وآمنة للقاعدة القائمة، وبأرقام مخزّنة نصاً (`TEXT`) حيث يلزم للدقة.

### Changed

- `expo.version` → **3.8.0** و`android.versionCode` → **13** (‏`package.json` و`app.json`) — بلا أي تغيير في التبعيات أو السكربتات.
- الوثائق العامة تزامناً مع الإصدار: `README.md` و`PRIVACY_POLICY.md` و`SECURITY.md` و`docs/index.html` و`docs/play-store/STORE_LISTING.md` و`docs/03-decisions.md` (قرارا الإصدار والقرار الصريح لتفعيل `keyEnvelopeV1`).

### Notes

- **بوابات الموجة الثانية المسجّلة في `docs/02-progress-log.md`**: `npx tsc --noEmit` نظيف · المجموعة الكاملة `npx jest` ‏**1054 اختباراً (1050 ناجحاً / 4 متخطاة) في 56 مجموعة** — بما فيها 159 اختباراً جديداً للموجة الثانية (92 لكاش الجلسة والبحث و35 لأسعار الصرف و32 للرؤى) · `check:i18n` ‏826/826 · `check:docs` ‏13/13 على الإصدار السابق.
- **لم يُبنَ أي شيء محلياً**: لا `gradlew` ولا `expo prebuild` — الحزم تُبنى على GitHub Actions عند الوسم فقط.
- أقسام الإعدادات الثلاثة الجديدة (البحث/الأسعار/الرؤى) تُدار عبر الأعلام في `src/core/flags.ts` (مطفأة افتراضاً ما لم يفعّلها الربط اللاحق في الموجة `WS-G`)؛ والربط الدائم لجداول `0044` في طبقة المستودعات مؤجل وما زال جاهزاً في الهوية والحوسية.
- الملاحظة المسجّلة من المنسّق: تذبذب حمل معروف في اختبار توقيت جداري سابق (`ws-a-key-envelope.test.ts`) تحت التشغيل الكامل تحت حمل قصوى — نجح في كل إعادة تشغيل منفصلة، وهو خارج نطاق هذه الموجة المجمّد.

## [3.7.2] — 2026-12-09

Root-cause release: **the app lock is PIN-first on every device** — the PIN and the lock can be set even when the hardware has no biometric sensor or nothing enrolled, with biometrics left as an optional second layer. The entry countdown screen is gone (one user = instant entry), the language chooser is pinned to one appearance per installation, the default account/category names are translated at display time, and the double direction reflection is fixed **in the contract itself** (`dir` is always `'ltr'`; the Arabic order comes from `flexDirection` alone). `versionCode` **12**. No storage format, no KDF figure and no permission changed.

### Added
- **`src/lib/default-names.ts`**: default account/category names are translated **at display time by their stable id** (`acc-cash` → `Cash`, `acc-cash-usd` → `Cash USD`, `cat-food` → `Food`) instead of an English copy being written into the store. `isUntouchedDefault()` keeps any name the user edited (`محفظتي الجيب`) exactly as typed, in both languages.
- **`computeLockAvailability()`** (`src/lib/lock-guard.ts`): one pure contract shared by the settings screen, the lock gate and the tests — `canSetPin` / `canEnableLock` are `true` on every device, and only `biometricOffered` depends on `hasHardwareAsync()` / `isEnrolledAsync()`.
- **`autoEntryPlan()`** (`src/lib/boot.ts`): one pure entry decision — one user is **instant** (`delayMs: 0`) whatever the number of spaces, several users get a silent auto-entry, and no state ever returns a visible countdown.
- **`shouldShowLanguageFirstRun()`** (`src/lib/storage.ts`): the language gate reads `Settings.hasChosenLanguage` alone; a missing, `false` or malformed value still shows the chooser, `true` never does.
- **Four new Jest contracts** under `src/lib/__tests__/` — `v372-pin-lock-independent.test.ts`, `v372-language-first-run.test.ts`, `v372-instant-entry.test.ts`, `v372-default-names.test.ts`: **4 suites / 31 tests**, including source-text guards so a screen can never branch the lock on `biometric.enrolled` again, and the language modal may never close before the flag is persisted.

### Changed
- **PIN lock is independent of biometrics** (`src/lib/lock-guard.ts`, `src/app/settings.tsx`, `src/components/LockGate.tsx`): the old `canLock = biometric.enrolled || pinSet` gate is gone. A tablet or phone with no fingerprint (the Redmi Pad 2 case) can now enable the app lock, where biometrics stay an optional second layer.
- **Countdown screen removed, instant entry** (`src/lib/boot.ts`, `src/app/profiles.tsx`, `src/app/_layout.tsx`, `src/app/index.tsx`, `src/components/UserGate.tsx`): the `AUTO_ENTER_SECONDS` countdown is gone, and `bootTarget()` never routes to `/profiles` — the user choice moved to the `UserGate` inside `LockGate`, so one user lands on Home immediately.
- **Language chooser pinned to once per installation** (`src/components/LanguageFirstRunModal.tsx`): the modal now `await`s `updateSettings({ hasChosenLanguage: true })` **before** `onDone()`, so it is never dismissed before the flag reaches the encrypted settings store.
- **Direction contract carries the fix** (`src/theme/design-tokens.ts` → `layoutForLocale`, `src/lib/direction.ts` → `resolveRow`, `src/lib/rtl.ts` → `computeRtlLayout`): `dir` is always `'ltr'`; the Arabic order and alignment come from `row-reverse`, `textAlign: 'right'` and `writingDirection: 'rtl'`, and `resolveRow()` ignores the device direction on purpose — the double reflection is removed at the source, not worked around per screen.
- **One brand logo, light-mode polish, explicit action buttons**: a single `BrandLogo` everywhere, contrast/border polish for the light theme, and every action button carries a background or a border (no invisible button on a white card).
- `expo.version` → **3.7.2** and `android.versionCode` → **12** (`package.json` bumped to match; no dependency version was touched).
- `scripts/verify-docs-sync.cjs`: check 3 now pins `versionCode` **12** (`/versionCode[^0-9]{0,12}12\b/`), and no other check was weakened or removed.

### Notes
- **No Android build was run locally** — no `gradlew`, no `expo prebuild`, no local signing. The signed APK/AAB are produced only by GitHub Actions on a `v*` tag.
- Test and gate figures are recorded only where they were actually run: the four new contracts (4 suites / 31 tests), the updated direction and design-token suites (2 suites / 49 tests), the updated boot suite (1 suite / 9 tests) and `node scripts/verify-docs-sync.cjs`. The coordinator runs the full `npx tsc --noEmit` and `npm test` once after the merge.

## [3.7.1] — 2026-12-09

Design + first-run release: the app gains a real **light** identity (**Royal Ivory & Emerald Light**) that matches the dark Royal Emerald one, a single **`BrandLogo`** everywhere, a **first-run language chooser**, and a complete **RTL/LTR** pass over every screen, modal, form and navigation surface. `versionCode` **11**. No data logic, no validation rule and no storage format changed.

### Added
- **Light theme rebuilt as `Royal Ivory & Emerald Light`** (`src/theme/design-tokens.ts` → `lightColors`, surfaced through `src/lib/theme.ts`): ivory `#F2F5F3` background, `#FFFFFF` cards with a visible `#C8D5CE` 1dp border and `#E6EEEA` alt surface, emerald primary `#0F3D2E`, gold `#856419` with the forced **`onGold` `#0B1914`** text token. Every light text token is AA-measured on bg/card/cardAlt/modal; the dark Royal Emerald palette is unchanged apart from the same `onGold` token.
- **`useAppLayout()`** (`src/components/ui.tsx`): one hook that returns the layout the app language asks for — `isRTL`, `dir`, `row`, `textAlign`, `writingDirection` plus ready-made `rowStyle` / `textStyle` objects. Every screen, modal and form now reads direction from it, so Arabic is RTL and English is LTR **independently of the device locale**.
- **`BrandLogo`** (`src/components/BrandLogo.tsx`): the emerald shield + gold frame + gold wallet from `assets/icon.png`, drawn once. The splash screen, the privacy cover, the onboarding/gate screens and the tablet navigation rail all use **`<BrandLogo size={...} />`**; `Logo.tsx` stays as a compatibility re-export so nothing that still imports it breaks.
- **`LanguageFirstRunModal`** (new, `src/components/LanguageFirstRunModal.tsx`) + 10 new keys `firstRun.*`: shown once on a fresh install — Arabic / English choice, the offline and fully-encrypted notes, a continue button, and the "you can change the language later in Settings" line. Persisted with the new **`Settings.hasChosenLanguage`**.

### Changed
- **`Settings.hasChosenLanguage` migration** (`src/lib/types.ts`, `src/lib/storage.ts`): absence of the field on a **fresh** database means "not chosen yet", while a **legacy** database (settings already exist, field missing) is normalised to **`true`** — an existing user is never shown the chooser again and can never be locked out of the app by the update.
- **Navigation rail is now physically placed, not Yoga-derived** (`src/components/ResponsiveNavigation.tsx`): the rail is the **right** edge in Arabic and the **left** edge in English through an explicit `row-reverse` / `row` pair on a `direction: 'ltr'` container, so the position cannot drift with a platform locale change. The rail header carries `<BrandLogo />`, and the active item keeps its gold border + gold soft surface in both themes.
- **Bottom `TabBar` in Arabic is physically reversed**: the first tab (Home) sits at the far right, every tab keeps a `>= 48dp` target, and the selected pill/label contrast was re-checked in light and dark.
- **Every modal and form screen swept for direction and light mode**: `KeyboardAwareModal`, `ExportProof`, `TxForm` (with the income/expense/transfer segmented control, the account and category chip pickers, the split editor and the receipt block), `account-form`, `debt-form`, `goal-form` and `import-csv` all take title alignment, close-button side, field alignment, row order, helper text and error banners from `useAppLayout()`. Keyboard avoidance (`KeyboardAvoidingView` / `KeyboardAwareScrollView`), safe areas, focus order and all validation rules are byte-for-byte preserved.
- **Modal sheets mount their own `direction`**: a React Native `Modal` renders in a separate native tree and cannot inherit the `_layout.tsx` root, so `KeyboardAwareModal` and `ExportProofHost` set it on their own root container.
- **Card frames unified in light mode**: every card now carries the `#C8D5CE` 1dp border with elevation 2, and no button ships without a background or a border — the "invisible button on white" case is gone.
- **`UndoSnackbar`** now paints a solid gold surface with the forced `onGold` `#0B1914` label (`theme.onGold ?? '#0B1914'`) instead of a hardcoded hex. The light build takes `lightColors.goldSurface` (`#D4AF37`) rather than the deep `gold` (`#856419`), so the pair measures **8.58:1** instead of the 3.41:1 recorded under 3.6.0; its direction still comes from `useAppLayout()`.
- **Tablet/mobile balance**: compact 360dp, medium 600–767dp, expanded 1280dp re-checked for the rail, the modals, the forms and the bottom bar — no dead gaps, no double scroll, content still capped by `contentMaxWidth`.
- `expo.version` → **3.7.1**, `android.versionCode` → **11** (`package.json` and `package-lock.json` bumped to match; **no dependency version was touched**, no `npm install` run).
- **i18n**: `ar.json` and `en.json` are both at **826 keys** (816 + the 10 `firstRun.*` keys), identical key sets, UTF-8 without BOM; `node scripts/check-i18n.js` prints `i18n OK`.

### Notes
- **No build was run locally** — no `gradlew`, no `expo prebuild`, no Android build. Verification is `npx tsc --noEmit`, `node scripts/check-i18n.js` and the version assertions on `app.json`, `package.json` and `package-lock.json`.
- Nothing was verified on a physical device in this release either; the RTL/LTR and light-mode passes are validated by types and by the pure direction/token helpers, and a Redmi Pad 2 pass at 360/600/800/1280dp with 200 % font scale is still recommended.

## [3.7.0] — 2026-12-09

Google Play release package: this is the **first build prepared for Play Console** (`versionCode` 10), shipped together with the store material — bilingual listing text, data-safety answers and a reviewer-appeal template — and a documentation set that matches it word for word. **No runtime behaviour changed**: `src/**`, `plugins/**` and `assets/**` are untouched, so every guarantee recorded for 3.6.0 still holds exactly as written.

### Added
- **`docs/play-store/`** — the store package: the Arabic/English listing copy, the data-safety answers in CSV form for the Play Console form, and the reviewer-appeal template kept for the case where a submission is rejected.
- **README → “Google Play release package” / «حزمة نشر Google Play»**: where the listing material lives, and the public site **https://qusaykhadour.github.io/mahfazati/** that the listing points to.
- **`docs/03-decisions.md` → «قرارات إصدار `v3.7.0` — Google Play»**: the launch decisions that until now existed only in the temporary launch-kit file (listing language, financial-features declaration, ads, audience, data safety, storage access, signing secrets, release flow).

### Changed
- `expo.version` → **3.7.0**, `android.versionCode` → **10** (`package.json` and `package-lock.json` bumped to match; no dependency version was touched).
- `scripts/verify-docs-sync.cjs` expects `versionCode 10` and gains one soft check (13 total): the store listing and the data-safety CSV are reported when present and skipped with a clear message while `docs/play-store/` has not landed yet — a missing store package never fails the gate.
- `README.md`, `SECURITY.md`, `PRIVACY_POLICY.md`, `docs/index.html` and `docs/README.md` all state **3.7.0** and `versionCode` **10**, and point at `docs/play-store/` for the store material.
- `docs/README.md` indexes `07-luxury-design-system.md`, `08-sqlite-architecture.md` and `play-store/`, and no longer references the deleted launch kit.
- **Store assets normalized to Play's exact dimensions** (measured from the bytes with `sharp`, not from filenames): the 512 px icon is now a real **512 × 512** 32-bit RGBA PNG (90 KB), the feature graphic is centre-cropped to exactly **1024 × 500** (24-bit, no alpha), and the three phone screenshots are centred on a **1356 × 2712** canvas (ratio exactly 1 : 2) with `#0B1914` side bars, so no UI is cropped. The file list, the measurements and the remaining optional work are recorded in `docs/play-store/STORE_LISTING.md` §8.

### Carried forward — the v3.6.0 design contract, stated once
The launch kit is gone, so the parts of it that are still binding live here and in the code:
- **Responsive breakpoints**: `compact` ≤ **599dp**, `medium` **600–767dp** (80dp icon rail), `expanded` ≥ **768dp** (228dp rail + master-detail). `breakpoints.masterDetailMin` is **768**, i.e. the shipped code — the kit's earlier 840 figure was never implemented and is not the contract.
- **Master-Detail split**: the master pane is `width: '42%'` at the logical start and the detail pane takes the remaining **58%** (`flex: 1`), separated by `borderEndWidth` so Arabic reads the list on the right and English on the left. Below 768dp the phone layout is unchanged.
- **Four launcher shortcuts, exact links**: `shortcut_expense` → `mahfazati://tx-new?kind=expense&source=shortcut` · `shortcut_income` → `mahfazati://tx-new?kind=income&source=shortcut` · `shortcut_transfer` → `mahfazati://tx-new?kind=transfer&source=shortcut` · `shortcut_search` → `mahfazati://transactions?focus=search&source=shortcut`. No amount, no note, no save command, no permission, and `LockGate` still gates every destination.
- **Collapsible `RateCard`**: collapsed by default, its header is a single pressable carrying `accessibilityState={{ expanded }}`, and the choice persists in `Settings.rateCardCollapsed` (absence = collapsed). The balance card stays at the top of Home.
- **Royal Emerald palette rules**: background `#0B1914`, card `#0E211A`, cardAlt `#11261E`, gold `#F5D061` on the `#D4AF37` accent, text `#F5F7F6` / `#C4D1CA` / `#9BAEA4`, semantic income/expense pairs. Every colour comes from `src/theme/design-tokens.ts` — no literal hex in a screen — and each text token is AA-measured on the surface it is used on.

### Notes
- **`docs/10-v3.6-v3.7-launch-kit.md` was deleted** after its durable content moved here and into `docs/03-decisions.md`. It was a temporary work file, never a source of truth, and it was already stale: it proposed `versionCode` 8 → 9 while the shipped line was 9 → 10.
- **No build was run locally for this release** — no `gradlew`, no `expo prebuild`, no Android build and no `npm install`. Verification is `node scripts/verify-docs-sync.cjs` plus the version assertions on `app.json`, `package.json` and `package-lock.json`.
- **Tag-driven release**: the `release` job runs only for `v*` tags and publishes the GitHub Release with `mahfazati-<ver>.apk`, `.aab` and `mapping.txt`; the `.aab` is staged **only** when the four signing secrets exist, so a debug-signed store bundle can never be published.
- The AAB for this version has not been uploaded anywhere yet; `docs/play-store/` is review material, not a build artifact.

## [3.6.0] — 2026-12-08

Design release: the app now wears the **Royal Emerald Banking** identity, the home screen leads with a luxury wealth card and a collapsible exchange-rate card, tablets (Redmi Pad 2) get a navigation rail and master-detail screens, and Android gains **four launcher shortcuts** that are lock-gated and cannot carry an amount.

### Added
- **Design system (`src/theme/design-tokens.ts`)**: the single source of truth for the emerald/gold palette (`#0B1914` / `#D4AF37` / `#F5F7F6` / `#C4D1CA` / `#9BAEA4`), semantic colours, spacing, radii, shadows, typography (phone/tablet), motion, z-index and the responsive contract `compact < 600dp` · `medium 600–767dp` · `expanded >= 768dp` (Redmi Pad 2: 800dp portrait, 1280dp landscape). Ships `contrastRatio()`, `meetsAA()`, `accessibleFontSize()` (font scale clamped to 200 %) and `getRailWidth()`/`getContentMaxWidth()`.
- **Accessibility proof**: every text token was measured against every surface it is used on and passes **WCAG AA** — `text` 15.6:1 on cards, `textSub` 10.65:1, `muted` 7.18:1, `gold` 11.25:1, `income` 8.73:1, `expense` 6.37:1, `onPrimary` on gold 9.06:1. `colors.disabled` was lifted from `#6F847A` to `#7A8F85` because the old value measured 4.20:1 on cards.
- **`RoyalBalanceCard`** (`src/components/RoyalBalanceCard.tsx`): emerald gradient + gold border hero card, total wealth computed by summing per-currency buckets in **`BigInt`** minor units and converting once per bucket (integer rate micro-units, half-away-from-zero rounding, unpriced currencies excluded instead of being valued at zero), month-net line, up to three currency chips, and a **>= 48dp eye button** toggling `settings.hideAmounts`. When hidden, the digits are not rendered and the number block is removed from the accessibility tree (`accessible={false}`, `accessibilityElementsHidden`, `importantForAccessibility="no-hide-descendants"`), so TalkBack can never read a balance.
- **Collapsible `RateCard`**: collapsed by default with title, last-update time and a fresh/stale badge; the header is a single pressable (`accessibilityState={{ expanded }}`) that expands to the prices table + converter. The choice persists in the new `Settings.rateCardCollapsed` (absence = collapsed, normalised in `storage.ts`).
- **Tablet navigation rail** (`src/components/ResponsiveNavigation.tsx`): 80dp icon-only rail at 600–767dp, 228dp rail with gold active state at `>= 768dp`, content offset by real layout (logical start, RTL/LTR from the app language only) and capped by `contentMaxWidth` so cards never stretch. **`Master-Detail`** panes (list 42 % / detail 58 %) on `transactions`, `debts` and `accounts`, with a detail placeholder and the phone layout byte-for-byte unchanged below 768dp. Every screen now renders through the wrapper, so a tablet never ends up with no navigation.
- **Four Android launcher shortcuts** (`plugins/withAndroidShortcuts.js`): expense / income / transfer / search (`mahfazati://tx-new?kind=…&source=shortcut`, `mahfazati://transactions?focus=search&source=shortcut`), with 24×24 monochrome vector drawables, Arabic + English `strings.xml`, the `android.app.shortcuts` meta-data in the main activity, and a **policy guard** that refuses to inject when `allowBackup` is true, when a launcher-era permission appears, when a link carries `amount=`/`save=`/`note=`, or when `android.shortcut.conversation` is requested — it warns loudly instead of failing the build.
- **Lock-gated shortcut routing** (`src/lib/pending-route.ts`): the deep link is captured in memory only (never persisted) and resumed **after** `LockGate` commits the unlocked state, only once, only when `bootTarget()` would land on the home screen, with a single-shot guard, duplicate-path de-dupe and a restore on a failed `push`. The search shortcut focuses the search field (`autoFocus` from `focus=search`) without saving or executing anything.

### Changed
- `expo.version` → **3.6.0**, `android.versionCode` → **9** (`package.json` and `package-lock.json` bumped to match).
- `src/components/ui.tsx` re-exports the tokens and `useTheme()` now resolves through `themeOf()`; the dark theme is rebuilt from the Royal Emerald palette (bg `#0B1914` instead of `#0A0D12`), the light theme keeps its look with four AA fixes.
- Every screen wraps its tree in `<ResponsiveNavigation>`; `TabBar` renders `null` on rails and exposes `accessibilityRole`/`Label`/`State`, and header/setting icon buttons grew to the 48dp minimum.
- **12 new translation keys** (`home.wealth.title`, `home.amounts.show|hide`, `home.rateCard.toggle`, `rates.lastUpdate`, `rates.badge.fresh|stale`, `nav.primary`, `masterDetail.txEmpty|debtEmpty|accountEmpty|emptyHint`) → **816/816** ar/en, UTF-8 without BOM.
- `scripts/verify-docs-sync.cjs` expects `versionCode 9` and adds a 12th check: the launcher-shortcut policy is documented (4 deep links, no `amount`/`save`, LockGate, memory-only pending route).

### Notes
- Tests: **43 suites / 629 assertions**, including the new design-token AA/font-scale suite (23 cases) and the shortcut suite (33 cases) that proves the policy guard, the lock/boot ordering and that no invalid `rank` attribute can be emitted.
- **CI fix on the first v3.6.0 run**: the generated `res/xml/shortcuts.xml` carried `android:shortcutRank`, which **is not an Android attribute** (the `Shortcut` styleable only knows `shortcutId`, `enabled`, `icon`, `shortcutShortLabel`, `shortcutLongLabel`, `shortcutDisabledMessage`), so `aapt2` failed the release build on all three retries. The attribute is gone — shortcut order is the document order — and a regression test now asserts that no `android:rank`/`android:shortcutRank` can ever be emitted again.
- Rate pills (سودا/رسمي) stay visible while amounts are hidden — they are public market prices, not holdings.
- The bottom bar grew ~8dp on phones because every tab now guarantees a 48dp target; the phone master-detail path renders zero extra views.
- `UndoSnackbar` still hard-codes its gold label colour; on the new light-mode gold that measures 3.41:1 for 13px bold text — it should switch to a theme-derived `onGold` token in a follow-up.
- Nothing was verified on a real device or emulator (no local Android build allowed); rail/master-detail were validated by types, tokens and tests. A Redmi Pad 2 pass at 360/600/800/1280dp with 200 % font scale is still recommended.

## [3.5.0] — 2026-12-08

Architecture release: an encrypted, column-level SQLite engine and its atomic migration are built and covered by tests, the blind-audit findings on 3.4.0 are closed, the Gradle repository flakiness gets a root fix for CI, and the new 1024 px store icon is adopted.

### Security
- **User and space ids are CSPRNG-generated** (`src/lib/profiles.ts`): `Math.random()` is gone. `Crypto.randomUUID()` is the production path with a 16-byte `expo-crypto` fallback; both yield 128-bit ids with the readable `p-…` / `u-…` prefixes, and generation now fails closed instead of degrading randomness.
- **`assertMoneyMinor()`** (`src/lib/money.ts`): rejects anything that is not a `Number.isSafeInteger` inside ±`MAX_MONEY_MINOR` (1 000 000 000 000 000) with a labelled `RangeError`; negative values stay legal because refunds and negative balances are real ledger states. It is **enforced at runtime**, not only in tests: `addTx`/`updateTx` validate the amount, the transfer amount and every split before touching state, and `saveDB` runs `assertDbMoneyMinor()` over the whole database before encryption — so a fractional or over-cap amount can never reach the disk.
- **`.mfz` v2 headers are now strict** (`src/lib/pin-crypto.ts`): the named `MAX_KDF_ITERATIONS = 1 000 000` DoS cap rejects (never clamps) out-of-range `rounds`/`kdfIterations`, including string values that were previously coerced; a v2 file can no longer fall back to the legacy v1 path (`mfz-corrupt:mfz-v2-invalid:…`); and the HMAC is verified before any AES decryption — regression-tested by counting AES instantiation on a bad MAC.
- **`purgeAll()` can no longer lie** (`src/lib/storage.ts`): it enumerates every `mahfazati.*` key, deletes in batches of 200, runs the registered repository purge hook, re-reads the key list and either retries once or throws `PurgeVerificationError` with the leftover key names. `resetAll()` in `store.tsx` now catches that failure and returns `{ ok, error }`, the danger zone shows `danger.wipeFailed` instead of a false “wiped” message, and the store stays write-locked after a failed wipe so a leftover database is never overwritten with an empty one — no unhandled promise rejection anywhere on that path.

### Added
- **Encrypted SQLite engine (`src/db/`)**:
  - `schema.ts`: the `SqliteHandle` contract, `PRAGMA journal_mode = WAL`, `foreign_keys = ON`, `synchronous = NORMAL`, `busy_timeout = 5000`, and the full DDL — schema_migrations, users, spaces, accounts, categories, transactions, transaction_splits, budgets, debts, debt_payments, goals, rate_history, app_settings, migration_state — with every CHECK constraint and composite index needed for 100k-row cursor paging.
  - `sqlite-crypto.ts`: column-level `AES-256-CTR` with a per-field HMAC-SHA256 payload (`{v, alg, kid, iv, ct, mac}`), MAC over `v1|kid|table|column|rowId|iv|ct` compared in constant time **before** decrypt, plus a per-row `row_mac` covering every sensitive and indexed column; tampering throws `DataTamperError` instead of silently skipping a row.
  - `repositories.ts`: `TransactionRepository`, `AccountRepository`, `DebtRepository`, `BudgetGoalRepository`, `ExchangeRateAdapter` and `createRepositories(handle)`; cursor pagination, no user value ever interpolated into SQL, money guarded before every bind.
  - `migration.ts`: atomic v3.4.0 → v3.5.0 migration inside one `withExclusiveTransactionAsync`, the `idle → backup-created → sqlite-created → copying → copied → verified → activated` machine (plus `failed` / `rolled-back`), emergency backup, per-table counts and per-account **BigInt** balance parity before activation, `resumeInterruptedMigration()` crash recovery and `rollbackSQLiteV35()`. The legacy JSON is never written or deleted — it stays as a read-only fallback.
- **Rate-history ports** (`src/lib/rates.ts`): `RateHistoryStore` / `ExchangeRateAdapter` interfaces plus registration, a call-time injectable `fetchImpl`, and non-throwing daily persistence of exactly the quotes that survive `guardFetchedQuotes` (one point per day / currency / parallel market). A storage failure surfaces as `persisted: false` + `persistWarning`, never as a thrown error.
- **Repository purge hook** (`src/lib/storage.ts`): `setPurgeRepositoryHook()` / `runRepositoryPurge()` let the SQLite bundle register its own wipe without `storage.ts` importing `src/db`.
- **`plugins/withGradleMirrors.js`**: a config plugin that injects `mavenCentral()` and `google()` at the head of `pluginManagement { repositories { … } }` in the generated `android/settings.gradle`, neutralises `foojay-resolver-convention` (JDK 17 is pre-provisioned by CI, `org.gradle.java.installations.auto-download=false`), and is idempotent behind a `// @generated by withGradleMirrors` marker.
- **New icon identity**: the store artwork `docs/store-assets/app-icon-1024.png` (kept at full resolution, with `docs/store-assets/play-store-icon-512.png`) now feeds three purpose-built assets — `assets/icon.png` (1024×1024, palette-quantized to 258 KB, under the 300 KB budget) and `assets/adaptive-icon.png` / `assets/splash-icon.png` (1024×1024 RGBA, the mark scaled to 65 % inside a fully transparent frame with feathered edges, 119 KB each). Together the three files add ~414 KB instead of ~4.3 MB (−90 %), and the adaptive icon and splash now sit cleanly on `#0B1914` with no opaque square and no cropped corners.
- **`expo-sqlite ~58.0.17`** (locked at 58.0.18) with `useSQLCipher: false` and `enableFTS: false` — no SQLCipher and no extra native crypto, so 16 KB page size and `arm64-v8a` stay satisfied.
- **Tests**: `src/lib/__tests__/audit-hardening.test.ts` (25 cases) and `src/db/__tests__/sqlite-migration.test.ts` (22 cases, including a 10 000-transaction BigInt parity run, a mid-copy crash followed by a clean resume, and tamper detection on both ciphertext and index columns).
- **One new translation key**: `danger.wipeFailed` (804/804 ar/en, UTF-8 without BOM) so a failed wipe has real copy instead of a silent success.

### Changed
- `expo.version` → **3.5.0**, `android.versionCode` → **8** (`package.json` and `package-lock.json` bumped to match).
- `scripts/verify-docs-sync.cjs` now expects `versionCode` 8 and gained three deterministic checks: the SQLite architecture is documented (`expo-sqlite` + WAL + no SQLCipher + column-level encryption), no stale "JSON-only storage" claim survives while `src/db/schema.ts` exists, and tracked source contains no UTF-8 BOM and no `I18nManager.forceRTL` (11 checks total).
- `SECURITY.md`, `PRIVACY_POLICY.md`, `README.md` and `docs/index.html` document the encrypted-SQLite architecture, the exact HTTPS scopes (`sp-today.com`, `api.github.com`: GET, fixed `User-Agent`/`Accept`, no cookies, no identifiers, no amounts) and the new purge guarantee.

### Notes
- **The SQLite layer is built, tested and dormant.** Screens still read and write the existing encrypted JSON store; `StoreProvider` is switched onto the repositories in the follow-up (v3.5.x) behind the same `Tx` / `Account` / … types. This release does not migrate any user data by itself.
- `assertMoneyMinor()` is now called from `addTx`, `updateTx` and `saveDB` (fail-closed), and a failed wipe returns `{ ok: false }` instead of rejecting.
- Icon budget: the three runtime assets total ~501 KB (263 KB + 119 KB + 119 KB) at 1024×1024, and the two store originals keep full resolution. The launcher mask still crops the outer edge of any adaptive artwork — the 65 % safe-zone mark is what protects it.
- **CI root fix (Gradle)**: the failing `org.gradle.toolchains.foojay-resolver-convention:1.0.0` declaration is **not** in the app's `settings.gradle` — it lives in the *included* build `node_modules/@react-native/gradle-plugin/settings.gradle.kts`, which has its own `pluginManagement` and ignores the app's repositories. `plugins/withGradleMirrors.js` now patches that file too (`patchIncludedBuildSettings`, idempotent behind a marker, fail-safe), on top of injecting `google()` / `mavenCentral()` into the app's `pluginManagement` and pinning `org.gradle.java.installations.auto-download=false`. `docs/.nojekyll` was added so the Pages deploy never runs the Jekyll pre-pass over `docs/`.
- No Android build, no `gradlew` and no `expo prebuild` was run locally for this release; verification is `tsc` + jest + the i18n and docs gates.

## [3.4.0] — 2026-12-08

Security hardening release (priority P0): higher KDF cost, a `.mfz` passphrase that is separate from the app PIN, an instant privacy cover, a tamper-resistant attempt counter, an explicit export guard for unencrypted files, a hardened rates engine, and a documentation-coherence gate in CI.

### Security
- **`.mfz` passphrase is now separate from the app unlock PIN**: exporting a backup asks for a strong passphrase (≥ 8 characters with letters and digits, symbols recommended) with a live strength verdict. Reusing the app PIN is still possible but is an explicit opt-in that carries a visible warning (`backup2.passUsePinWarn`); the resulting file records which kind was used (non-secret `passphraseKind`).
- **KDF cost raised with full backward compatibility**: new backups derive the key with `PBKDF2-HMAC-SHA256` at **150 000** iterations and new PIN records at **100 000** iterations. New `.mfz` headers carry `formatVersion: 2` and `kdfIterations` next to the existing `rounds` field, so files written by `v3.2.x`/`v3.3.0` (12 000) and older PIN records (4 000) still open exactly as before; a PIN record is transparently re-hashed at the new cost on the next successful unlock.
- **Instant privacy cover** (`src/components/PrivacyOverlay.tsx`): as soon as `AppState` leaves `active`, an opaque logo screen covers the whole app — including the lock screen — so balances never show up in the recent-apps thumbnail on MIUI/HyperOS skins. Idle auto-lock is unchanged and still driven by `decideAppStateEvent`.
- **PIN attempts counter moved to SecureStore** with an escalating lockout: 5 wrong attempts → 30 s, then 2 min, then 10 min (capped). The legacy counter is migrated once; nothing about the counter is written to plain AsyncStorage any more. The PIN is wiped from React state in the same tick a verification succeeds.
- **Export guard**: with `hideAmounts` on, a PDF/CSV export requires PIN or biometric proof, and the warning states plainly that the file is unencrypted. A `sweepTempExports()` pass deletes leftover exports from the cache right after a share finishes.
- **Rates engine hardening**: 2 MB response cap, `Content-Type` validation, an anomalous-jump guard (35 % versus the previous price) that rejects suspicious quotes instead of storing them, and `fetchRatesSafe()` which reports `sourceUnavailable` and keeps the last valid prices instead of showing zeros.
- **Device compatibility (fallback) mode is now opt-in**: the local derived-key path that some Xiaomi devices need is never entered silently; it is enabled from settings behind an explicit security warning, and already-enrolled devices keep working untouched.
- **`UndoSnackbar` moved inside `LockGate`** so the last-action bar can never float over a locked app.
- `android.permission.MANAGE_EXTERNAL_STORAGE` added to `blockedPermissions` (it was already never granted; now the manifest merger refuses it explicitly).

### Added
- `scripts/verify-docs-sync.cjs` + `npm run check:docs`: fails the build when `app.json`, `package.json`, `README.md`, `SECURITY.md`, `PRIVACY_POLICY.md` and `CHANGELOG.md` disagree on the version, `versionCode`, KDF iterations, network scopes, the movement cap, or when the official site page `docs/index.html` is missing.
- **Optional update check switch** in settings (`update.autoTitle`): the daily silent GitHub Releases read can be turned off without disabling the manual check button.
- Official GitHub Pages site moved to `docs/index.html` (the temporary `docs/Github page/` folder is gone), with the developer credit linking to the author's Facebook profile.

### Changed
- `expo.version` → **3.4.0**, `android.versionCode` → **7** (package.json bumped to match).
- `ci.yml`: `npm install` → `npm ci` everywhere, `npm run check:docs` added to the check job, the Play Store AAB step is skipped (with a warning) when `secrets.ANDROID_KEYSTORE_BASE64` is absent instead of silently producing a debug-signed bundle, and a post-build package audit asserts `debuggable=false`, `allowBackup=false`, no `MANAGE_EXTERNAL_STORAGE` and 16 KB page alignment of the native libraries.
- 42 new translation keys (802/802 ar/en), all written as UTF-8 without BOM.

### Notes
- The `.mfz` passphrase cannot be recovered: no server, no key escrow, no developer-side restore. A lost passphrase means a lost backup.
- The 150 000 / 100 000 iteration cost is felt only when exporting or unlocking a PIN record; the KDF result is cached for the session, so normal app navigation is unaffected.

## [3.3.0] — 2026-12-08

### Added
- **Split transactions**: a `🧩` toggle in the transaction form distributes one amount across 2–20 categories/parts with a live “remaining to allocate” counter and a match indicator computed with `BigInt` minor units (never floats). Saving is blocked while the parts don’t sum to the total, and category reports (`categoryBreakdown`, budgets) attribute each part to its own category without double counting. Splits survive the storage sanitizer and backup round-trips.
- **1-tap quick templates**: an encrypted per-space templates engine (`src/lib/templates.ts`, `mahfazati.enc.v2` payloads, max 100) plus a horizontal `QuickTemplatesBar` on Home — one tap records the transaction for today with a frozen rate snapshot, long-press deletes. Hidden amounts stay masked.
- **5-second undo snackbar**: a global floating bar with a gold progress bar and an **Undo** button, shown after deleting a transaction, account or debt. The restore uses a full in-memory DB snapshot, so cascades (receipts, transfer legs) come back too; a second delete finalises the previous one. RTL-aware, keyboard-aware, safe-area aware, hidden while the app is locked, and reduced-motion friendly.
- **Smart debt reminders**: each debt can carry a due date/time and a **100% local** notification (`expo-notifications`, absolute `date` trigger on a dedicated `debts` channel — no FCM, no push service, no background worker). The permission is requested only when the first reminder is enabled; reminders are cancelled automatically on full payment, archival or deletion, and an orphan sweep cleans anything left behind. The debt card shows an upcoming/today/overdue chip.
- **Account archiving & merging**: archived accounts leave the active lists but stay in historical reports behind a collapsible “Archived accounts (n)” section. `mergeAccounts` is atomic and loss-free: it retargets every transaction (`accountId` and `toAccountId`), collapses source↔target transfers into their net movement, merges opening balances with `BigInt` (clamped to the amount cap), drops the source, and records an encrypted audit entry in `mahfazati.audit.v1`. Currencies must match; the input DB is never mutated.
- **CI hardening**: `actions/setup-java` now uses `cache: 'gradle'`, and every `./gradlew` invocation runs through a retry wrapper (2 retries, 15 s apart) so a transient `plugins.gradle.org` hiccup no longer fails the build.

### Changed
- `expo.version` → **3.3.0**, `android.versionCode` → **6** (package.json bumped to match).
- `PRIVACY_POLICY.md` and `SECURITY.md` document local-only reminders explicitly (no FCM/cloud, permission on first use only, cancellation paths).
- 34 new translation keys (760/760 ar/en).

### Notes
- Debts due *today after 09:00* are intentionally not auto-scheduled on screen focus (it would re-fire on every visit); the manual reminder button schedules one a minute ahead.
- Merging accounts does not remap `recurring` rules that pointed at the source account (out of scope for this release).

## [3.2.1-post] — 2026-12-08

### Added
- **Unified RTL layer**: `src/lib/rtl.ts` now derives `direction`, `textAlign` and `writingDirection` from the chosen app language only (never from the phone language or launch count). `useDir()` exposes the same shape plus `writingDirection`; `Header`/`BackBar` place the title block at the far right and the settings gear at the far left in Arabic (mirrored in English). `I18nManager.forceRTL` remains removed.
- **`KeyboardAwareScrollView`**: a shared scroll container that listens to `keyboardDidShow`/`keyboardDidHide`, adds a dynamic bottom padding (keyboard height + 32px) and scrolls to the end ~120ms after the keyboard opens. Used by settings, onboarding and spaces.
- **Smart entry**: with exactly one space the spaces screen runs a visible 3-second countdown and enters automatically, with a stop button; two or more spaces never auto-enter. The delete button now reads “Delete” in English (`spaces.delete`) and the last space can never be deleted.
- **Device-lock-first gate**: when the device biometric/credential lock is enabled and more than one user exists, unlocking the device is required *before* the user list is shown, so user names are never revealed on a locked device. The chosen user then unlocks with their own PIN/biometric.
- **Optional folder setup in onboarding**: a one-tap card enables the external `Mahfazati` folder via `StorageAccessFramework`.
- **Silent PDF receipt**: the receipt button on a saved transaction saves `Mahfazati-Receipt-<date>.pdf` into the `Mahfazati` folder silently and confirms with an alert; a secondary button still offers the explicit share sheet.
- **Safe update checker** (`src/lib/updater.ts`): reads the public GitHub Releases API, compares versions, shows release notes and opens the release page or Google Play with `Linking.openURL`. It never downloads or installs an APK, and it writes an encrypted pre-update snapshot before opening the link. Auto-check runs at most once per 24h and fails silently offline.
- **Multi-year analytics**: a “Year by year” card in reports (income/expense/net per year, delta vs the previous year, top 3 categories) backed by a pure `src/lib/analytics.ts`.
- **Integrity check**: `runIntegrityCheck(db)` recomputes every account balance from transactions and reports mismatches without ever mutating or deleting data; surfaced in settings as a single status line.
- **Cursor pagination**: the transactions screen renders 50 items at a time with “Load more” (`tx.loadMore`) and a “showing N of M” counter, instead of materialising the whole history.
- **100k stress benchmark**: `src/__tests__/stress-100k.test.ts` generates 100,000 transactions across 10 years and asserts yearly sums, top categories, 50-item paging over the full set (no duplicates/skips), integrity detection and account-balance speed (~36 ms for 5 accounts). Whole suite runs in ~8–10 s.

### Changed
- Repository hygiene: the temporary `docs/planning/` set (brief, map, spec, state, tasks) was removed; the durable decisions now live only in this changelog and `docs/03-decisions.md`.
- Default account labels (“Cash” / “Cash USD”) follow the app language until the user renames them; the accounts totals read “Total in SYP” / “Total in USD”.

### Notes
- **No SQLite**: the app deliberately stores one encrypted JSON database per space in AsyncStorage. There is no SQL, so `journal_mode=WAL`, composite indexes and `PRAGMA integrity_check` do not apply; the equivalent guarantees are integer minor units (no floating drift), the pure pagination helper, the balance-recomputation integrity check and the 100k benchmark above. Introducing SQLite would be a storage migration and is not part of this release.
- The ABI check in CI uses `grep -q` (single-bracket glob comparisons compare literally in some shells).

## [3.2.1] — 2026-12-08

### Added
- **Tablet & large-screen support**: the app is no longer locked to portrait — `expo.orientation` is now `default`, so landscape and tablet layouts are allowed. A new config plugin `plugins/withTabletFeatures.js` (registered in `app.json`) declares the hardware the app may use but does not require — `android.hardware.fingerprint`, `android.hardware.biometrics`, `android.hardware.camera`, `android.hardware.telephony` and `android.hardware.camera.autofocus` — as `android:required="false"` in the generated `AndroidManifest.xml`, so Google Play no longer filters out devices without them. The plugin is idempotent: an existing entry is never duplicated, only normalized to `required="false"`.
- **Forbidden-permission guard**: the same plugin asserts that `android.permission.MANAGE_EXTERNAL_STORAGE` never appears in the manifest (ignoring `tools:node="remove"` entries) and fails `expo prebuild` with an explicit error instead of silently shipping broad file access. It never adds a storage permission.
- **Keyboard handling**: `android.softwareKeyboardLayoutMode: "resize"` plus keyboard-aware modals (`KeyboardAwareView`-style wrapper with `KeyboardAvoidingView`, `keyboardShouldPersistTaps="handled"` and `automaticallyAdjustKeyboardInsets`) so the keyboard never covers the field being typed in.
- **CI guard step**: after `Expo prebuild` in the `apk` job, `Verify generated Android config` fails the run when `arm64-v8a` is missing from `reactNativeArchitectures`/`abiFilters`, when `MANAGE_EXTERNAL_STORAGE` appears in the generated manifest, or when `android.hardware.fingerprint` is declared without `android:required="false"`.

### Changed
- **Versioning**: `expo.version` is now **3.2.1** and `android.versionCode` **5** (was 3.2.0 / 4). Icon background `#0B1914`, `blockedPermissions`, `expo-build-properties`, `scheme` and package `com.mahfazati.app` are unchanged.
- **UI/UX polish**: the home rate card is compact (only priced currencies, collapsible converter); the profile picker became a start-up **user gate** — one user skips it, more than one asks who is entering and requires that user's PIN/biometric; `profiles.tsx` manages the **spaces of the current user only** (delete disabled on the last space, logout returns to the gate); the first user is the **admin** and admins get a "device users" card in Settings; Settings restores inside a keyboard-aware modal, rates become a collapsible accordion, the CSV export saves quietly into the Mahfazati folder, and the full-wipe button is clearly red with a scope note; RTL is driven by an explicit root `direction` with bidi isolation (`\u2066…\u2069`) for numbers so mixed Arabic/Latin strings no longer scramble.
- **Docs**: `README.md` (Arabic + English), `CHANGELOG.md` and `PROJECT_HANDOVER.md` now describe v3.2.0 and v3.2.1 together.

### Notes
- Test-suite counts and check results for this release are recorded in `docs/02-progress-log.md`; no Android build was run locally (every build is produced by GitHub Actions).

## [3.2.0] — 2026-12-07

### Added
- **Dark-gold identity**: a new 1024×1024 icon (emerald `#0B1914 → #0F2A22` gradient, metallic gold shield holding a wallet) with every variant — `icon.png`, `adaptive-icon.png`, `android-icon-foreground/background/monochrome.png` and `splash-icon.png`. `src/components/Logo.tsx` was redrawn from the same artwork (and later made fully transparent, gold shield + wallet only), and the PDF exporter embeds the same SVG logo. `expo.android.adaptiveIcon.backgroundColor` is now `#0B1914`.
- **Users → spaces hierarchy**: a user owns several fully isolated spaces, each keeping its own encrypted keys (`mahfazati.profile.<id>.*`). A lazy, idempotent `ensureUserLayer()` migration maps existing profiles to a default user; CRUD exists for both users and spaces (deleting a space wipes all seven of its keys), and switching is immediate (`switchProfile` + `router.replace('/')`) with a biometric gate on user switching. `onboarding.tsx` asks for the user name and the first space name, and the home badge shows "user · space".
- **Dual lock (PIN + biometric)**: a 4–6 digit PIN is hashed with PBKDF2-HMAC-SHA256 (4,000 rounds, random 16-byte salt) and only the record is stored in SecureStore (`mahfazati.pin.v1`, with a read-back check for Xiaomi devices); 5 wrong attempts trigger a 30-second lockout. The biometric button is optional and is no longer auto-triggered when a PIN exists. Every previous loop protection is preserved (single auto attempt per process, render-storm watchdog, persistent-unlock window, overlay lock layer). The app lock can now be enabled with a PIN even on a device without enrolled biometrics.
- **`.mfz` encrypted backups**: one self-contained JSON container (`format: "mfz1"`) with a readable header (`version`, `kdf`, `rounds: 12000`, `salt`, `iv`, `mac`, `profileId`, `profileName`, `exportedAt`) and an encrypted payload — AES-256-CTR + HMAC-SHA256, constant-time MAC check before decryption, key = `PBKDF2-HMAC-SHA256(pin, salt, 12000, 32)`. It restores on another phone and after a PIN change, and its honest limit (a short PIN is offline-guessable) is documented in `SECURITY.md`.
- **Mahfazati folder (SAF)**: the user grants a dedicated folder once through Android StorageAccessFramework; only the tree URI is stored (`mahfazati.folder.uri.v1`). All access is `content://`, listing/saving/reading never throw, revoked grants are detected, file names are sanitized (`..`, separators and hidden names rejected) and the extension is forced to `.mfz`/`.pdf`. **No `MANAGE_EXTERNAL_STORAGE`** and no storage permission; the encrypted app database never goes there.
- **User-wide `.mfz` bundle**: since this release a backup is one file per **user**, not per space — the encrypted payload is `{ kind: "mahfazati-user", version: 1, user, exportedAt, spaces: [{ id, name, db }] }`. Restoring rebuilds every space (each database sanitized through the import validator, re-encrypted with the device key, colliding ids remapped, a damaged space skipped without failing the rest), takes a safety copy first and never downgrades lock/hideAmounts. Legacy single-space `.mfz` and old `.json` files still restore through a compatibility path. Backups are written **silently** into the internal Mahfazati folder and, when granted, the SAF folder; the share sheet opens only when you tap Share.
- **Rate card & converter on Home**: every active currency against the SYP with a fresh/stale badge (24h window), last-update time and source, the official rate as a secondary line, a manual refresh button, a single silent once-a-day refresh that fails quietly offline, and an instant converter with exactly one rounding that respects "hide amounts"; the converter can record its result as a transaction.
- **Professional PDF receipts and statements**: A4 dark-gold design with the embedded logo and full RTL/LTR support — `singleTxHtml` (receipt/payment/transfer with both sides and the applied rate), `monthlyStatementHtml` (summary + month table capped at 200 rows), `debtPersonHtml` (per-person debts and payments, totals at today's rate with a rate date/source footer) and `multiTxHtml` (hard cap of 300 transactions with a `truncated` flag and a historical-rate total). The `pdf-guard` confirmation prevents real amounts from being exported while "hide amounts" is on.
- **Multi-select export**: long-press in the transactions screen to enter selection mode, select all, see a counter (capped at 300) and export the selection as one document.

### Changed
- **Settings restructured**: backups and restore merged into one `.mfz`-only section (silent save, separate explicit share, PIN prompt without requiring the app lock), categories collapsed into an accordion with a summary count, security section shows "enabled (PIN / biometric)" and lets you set/change/remove the PIN before enabling the lock, and the footer reads the version from `Constants`.
- **Privacy and security documentation**: `PRIVACY_POLICY.md` and `SECURITY.md` were rewritten (Arabic + English) for the dual lock, the `.mfz` format and its limits, the SAF-only folder, optional rate fetching and PDF exports; the approved v3.2.0 decisions moved into `docs/03-decisions.md` and the frozen roadmap file was deleted.
- **Versioning**: `expo.version` `3.2.0`, `android.versionCode` `4`.

### Tests and CI
- `npx tsc --noEmit` clean, `npm run check:i18n` at **668/668** keys per language, `npm test` at **31 suites / 369 tests passing** (new suites for `pin-crypto`, `mahfazati-folder`, rate conversions and PDF templates). No Android build was run locally — the `v3.2.0` tag produced the signed bundle (versionCode 4) on GitHub Actions.

## 3.1.0 — 2026-12-06

### Added
- **Exchange-rate history**: every rate update now appends one point per currency/market per day to `DB.rateHistory`, and the Reports screen renders an interactive 7/30-day line chart (`src/components/RateChart.tsx`) in the dark-gold identity.
- **Frozen rate snapshots (`appliedRate`)**: every foreign-currency transaction stores the buy/sell rate and market that were in effect the moment it was recorded. All aggregations (`monthTotals`, `monthlySeries`, `budgetRows`, `categoryBreakdown`, `monthlyReport`) now use `txSypMinor()`, so historical reports never drift when the rate table is updated afterwards.
- **Encrypted receipts**: attach an invoice/receipt photo to any transaction. The image is downscaled and compressed (`expo-image-manipulator`), encrypted with the same AES-256 path as the database, and written to the app private `documentDirectory/receipts/<profile>/<txId>.enc`. Decryption happens in memory only; the file is removed together with the transaction, its account, or a full wipe.
- **Advanced search and filters**: new `transactions` screen with Arabic-aware text search (diacritics, hamza/alef/ya/ta-marbuta and Arabic-Indic digits normalized) plus filters by account, category, currency, kind and inclusive date range.
- **Monthly cash-flow comparison**: current month versus the previous one, with a percentage change per category and for totals, shown as a card in Reports.
- **CSV import wizard**: `expo-document-picker` then an RFC-4180 parser (BOM, CRLF, quoted multi-line fields, auto-detected comma/semicolon/tab), guessed column mapping (Arabic/English headers), per-row preview with explicit rejection reasons, and duplicate detection by fingerprint. Foreign-currency rows carry a frozen rate snapshot, exactly like manual entry.
- **Local notifications (offline)**: `expo-notifications` schedules reminders for debts due within 7 days and for recurring transactions whose day has arrived. Scheduling is de-duplicated by a data signature (`notificationSignature`) so startup and data changes never double-schedule; also available manually from Settings.

### Changed
- **Local-only backup folder**: `_backup_local/` (legacy APKs, old screenshots, a stale `app protected` folder) is now ignored in `.gitignore`, and the repository root matches `origin/main` exactly.
- **Signing path**: `signing/` now lives at the repository root (previously `mz/signing`); the generated `android/app/build.gradle` still resolves `../signing/keystore.properties`.

### Google Play readiness
- `app.json`: `version` bumped to **3.1.0**, `android.versionCode` set to **3**, and `blockedPermissions` now strips `READ/WRITE_EXTERNAL_STORAGE`, `RECORD_AUDIO`, `SYSTEM_ALERT_WINDOW` and **`CAMERA`** (the system photo picker is used instead) so no restricted-permission justification forms are triggered.
- **R8 enabled for release** through `expo-build-properties`: `enableMinifyInReleaseBuilds`, `enableShrinkResourcesInReleaseBuilds` and `enablePngCrunchInReleaseBuilds` — smaller, obfuscated release builds.
- CI uploads `android/app/build/outputs/mapping/release/mapping.txt` as the `mahfazati-r8-mapping` artifact for Play Console deobfuscation.
- `PRIVACY_POLICY.md` added (Arabic and English) with a store-ready statement: fully offline, AES-256 local encryption, no collection, no sharing, no sensitive permissions.

### Fixed
- **Residual state after a full wipe**: `resetAll()` now resets the profile scope to null, zeroes `profileCount`, and clears the in-memory derived keys (`resolvedKeys`, `fallbackState`) through the new `clearCryptState()` — no key material survives in memory after a wipe.
- **CSV imports missing rate snapshots**: imported foreign-currency transactions now carry `appliedRate` captured at import time, so they behave exactly like manually entered transactions in historical reports.
- **Duplicate notification scheduling**: the app-level effect is keyed on a stable data signature and replaces (never stacks) pending work, so a startup sync and a data-change sync can no longer overlap.

### Tests and CI
- New suites: `applied-rate`, `rate-history`, `tx-filter`, `monthly-compare`, `csv-import`, `notifications`, `receipts` and `final-polish`.
- Totals: **23 suites / 221 tests passing**, `tsc --noEmit` clean, i18n catalogs at **531/531 keys** per language, `expo prebuild --clean` warning-free.
- Verified in the generated manifest: blocked permissions carry the `tools:node` remove marker, `FLAG_SECURE` is injected into `MainActivity`, and `minifyEnabled` / `shrinkResources` resolve to true.

## 3.0.0 — 2026-11-25

### Added
- **Multi-profile users**: independent profiles, each with its own biometric lock and its own data. Legacy single-user data is migrated automatically into the first profile.
- **Monthly budgets**: per-category spending budgets with on-home budget rows and overspend tracking.
- **Recurring transactions**: repeating income/expense templates with due tracking from the new Recurring screen.
- **Debt netting (مقاصة الديون)**: offset what you owe against what you are owed across accounts, shown as netting pairs.
- **Currency exposure indicator**: home-screen breakdown of wealth concentration per currency.
- **PDF / CSV export**: reports and data export to PDF and CSV files for sharing or archiving.
- **Archiving**: archive accounts/goals without deleting them.
- **Full Arabic & English support with RTL/LTR**: complete UI localization of both languages, including currency labels (ل.س / SYP), default account names, month/day names, charts, and language switching with correct RTL/LTR layout direction.
- **Premium dark banking identity**: new dark theme as the default, with gold accents across all screens.
- Welcome/onboarding and profile-picker screens; global `RootErrorBoundary` showing a clear message instead of a blank screen.

### Fixed
- **Data loss on cold boot (critical)**: `aesjs.utils.utf8` corrupted 4-byte UTF-8 characters (emoji in default category names), so encrypted data failed to decrypt and the app surfaced an empty database. Replaced with correct UTF-8/UTF-16 handling in `src/lib/crypt.ts`; `loadDB` now also falls back to daily backups + the rescue box instead of showing an empty DB.
- **Splash-screen hang**: guaranteed `setReady(true)` via a bootstrap try/finally, a persistent RTL reload flag in the i18n provider, and unified `bootTarget` routing — the app now always reaches the profile picker or onboarding.
- **Black screen after onboarding**: the home screen no longer redirects to itself on every `ready` change; redirect loops between `onboarding.tsx` and `index.tsx` are gone.
- **English UI not fully localized**: currency amounts, default account names, report month/day names, chart legends and biometric prompts now follow the chosen language.

### Tests & CI
- New integration tests: cold boot → `ready === true` → navigation target; onboarding → home → profile switch → force close → reopen with data surviving; empty and filled home-screen renders via react-native-web.
- CI check for i18n keys (`npm run check:i18n`): Arabic and English catalogs at 438/438 matching keys.

## 2.0.0 — 2026-11-24

### Security
- Strengthened local key derivation: new fallback seeds now use 10,000 PBKDF2 rounds (previously 1,000). The rounds count is stored alongside the seed, so existing encrypted data remains fully readable.
- Documented that `pbkdf2Hex`/`hmacSha256Hex` are a custom PRF built on expo-crypto's UTF-8 digest (kept stable on purpose; changing them would break decryption of old data).

### CI & Quality
- New GitHub Actions workflow: TypeScript typecheck + Jest unit tests on every push/PR, debug APK artifact via `expo prebuild` + Gradle, unsigned release APK on `v*` tags.
- 23 unit tests for `src/lib/money.ts` (digit normalization, minor-unit math, currency conversion) and `src/lib/crypt.ts` (hex utils, HMAC/PBKDF2 consistency, tamper detection, legacy-seed compatibility).

### Docs
- `docs/ai-system/`: the 10 engineering-constitution prompt files adapted from the original Kotlin/Compose edition to this project's Expo/TypeScript stack, with a reader guide.
- README: CI badge.
