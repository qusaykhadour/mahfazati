# Changelog

## [4.6.10] — 2027-01-02 · versionCode 43

### المعاينة وسلامة التحويل واختبارات النشر · SESSION-001–009

- **المعاينة التفاعلية:** يظهر الرصيدان المخفيان بالقناع نفسه `•••••`. تحتفظ الأزرار بمساحة لمس لا تقل عن `48×48` بكسل حتى عند تصغير العرض. عولج تداخل زر الإخفاء مع تبديل العملة وتداخل أيام التقويم، وضُبط تمرير التقارير ورأس اللوحي وحصر التركيز داخل النافذة المفتوحة.
- **التحويل المقسّم:** لم يعد فحص السلامة يحتسب قيود التقارير ذات `affectsBalance: false` مرة ثانية. كان الخلل في التشخيص لا في الرصيد المحفوظ؛ لا تغيير للبيانات أو طريقة احتساب الرصيد.
- **الاختبارات:** ضُبطت بيئة `act` وانتُظرت تهيئة الحركة وفُكّت المكوّنات داخلها دون كتم التحذيرات. تغطي اختبارات التخزين حدود ١٩٬٩٩٩ و٢٠٬٠٠٠ و٢٠٬٠٠١ حركة وفشل الحفظ وإعادة المحاولة.
- **النشر:** تتحقق الاختبارات من إلزامية التوقيع قبل حفظ حزمة المتجر الخاصة ومن فشل الرفع عند غياب الملف. أُزيل من GitHub Releases في الجلسة التاسعة ٧٦ مرفقاً قديماً (٣٨ حزمة `AAB` و٣٨ خريطة `R8`) مع بقاء ملفات التثبيت الـ٤١ وإصداراتها ووسومها.
- **مختبر الأجهزة:** أُضيف مسار [Maestro اليدوي](.github/workflows/maestro.yml) بخمسة إجراءات مثبّتة على بصمات كاملة من ٤٠ محرفاً. يتحقق من مصدر حزمة المحاكي وهويتها قبل اختبار الإقلاع النظيف. يستهدف مرجع `v4.6.9` المحدد، ولا يعمل بدفع الوسم أو يثبت اجتياز أجهزة `4.6.10`.

**What changed:** The web preview keeps both balances masked, buttons tappable and keyboard focus inside dialogs. Split transfers no longer trigger a false integrity warning. Release checks now cover private artifact retention, and a separate manual Maestro workflow verifies a specific emulator build before launch.

**Local checks (2027-01-02):** 2,235 tests run across 151 suites: 2,235 passed, 0 failed, 0 skipped. Signed builds and device checks are separate.

## [4.6.9] — 2027-01-01 · versionCode 42

### إغلاق بنود التدقيق السبعة · Seven audit fixes

1. **تقويم الجهاز:** تتبع الحركات والفلاتر والتقارير والرسوم والتصدير يوم الجهاز وشهره، حتى عند منتصف الليل ورأس السنة. تعتمد المتكرّرات الشهر المحلي لتحديد الاستحقاق وتعرض يوم التنفيذ المحلي. تبقى التواريخ بلا وقت على يومها الأصلي.
2. **السعر المفقود:** لم يعد المبلغ غير القابل للتحويل يظهر صفراً. تميّز الميزانيات والتقارير بين إجمالي جزئي وإجمالي غير متاح، ويحفظ التصدير المبلغ بعملته الأصلية.
3. **سوق الصرف:** تعرض بطاقة الرصيد الشراء والبيع للدولار في صفّين للرسمي والموازي وتحدّد سوق الحساب. لا يُستكمل سعر مفقود من السوق الآخر، ولا تتغيّر اللقطات التاريخية.
4. **خصوصية التذكيرات:** عند الإخفاء يُحجب اسم المتكرّرة ويظهر عنوان عام و`•••••` بدل اسم صاحب الدين والمبلغ. تُحدَّث الطلبات المعلّقة عند تغيّر الإخفاء. لا تعيد المزامنة التلقائية جدولة تذكير دين فات موعده، حتى لو انقضى أثناء انتظار الإذن أو تجهيز الطلب.
5. **توزيع العملات والتصنيفات:** تُوزّع ١٠٠ نقطة بأكبر البواقي على القيم المطلقة لأرصدة العملات المسعّرة عندما يكون مجموع الأوزان موجباً. يبقى صافي الرصيد بإشارته، وتتفق حصص التصنيفات في التقريرين الشهري والسنوي على طريقة التقريب.
6. **الميزانيات والمعاينة والرسوم:** تُحسب مؤشرات الميزانيات بمرور واحد عند الحاجة، ولا تُحسب عند الإخفاء. لأزرار المعاينة مساحة لمس لا تقل عن `48×48 dp`، وتوحّدت خطوط الرسم ومقاييس التسميات.
7. **سير النشر:** ثُبّتت استدعاءات الإجراءات الخارجية الـ١٩ على بصمات كاملة. يُرفق بالإصدار العام ملف `APK` الموقّع فقط. تُحفظ حزمة `AAB` الموقّعة للمتجر كمُخرَج بناء خاص (`Artifact`) لسبعة أيام في المستودعات الخاصة فقط. ويبقى الاحتفاظ بخريطة `R8` خاصاً واختيارياً لسبعة أيام.

**What changed:** Reports and recurring entries follow the device calendar. Missing quotes no longer count as zero or fall back to another market. Pending reminders respect privacy changes, and automatic refresh never revives expired debt reminders. Currency shares and category rounding are consistent. Budget summaries, preview touch targets and chart labels were improved. Only the signed APK goes into the public release.

**Local checks (2027-01-01):** 2,230 tests run across 151 suites: 2,230 passed, 0 failed, 0 skipped. Signed builds and device tests are verified separately.

## [4.6.8] — 2026-12-31 · versionCode 41

- **الإقلاع والتنقّل:** شعار `WalletMark` موحّد في الإقلاع والقفل، وسطح داكن `#0D1715`. أُلغي التلاشي المزدوج لمنع ومضة التبويبات والإعدادات. تُثبّت الكبسولة من عرض الحاوية الداخلية مقسوماً على عدد التبويبات الظاهرة، وتنساب النوافذ مع لوحة المفاتيح.
- **الحسابات والادخار:** بقي حساب المدخرات معزولاً عن رصيد الحسابات. يتشارك الملخّصان قالب `BalanceSummaryCard`، وتظهر خطوط الهوية على بطاقات الحسابات النشطة والمؤرشفة.
- **المخططات:** كشف أفقي خلال ٥٢٠ ملّي ثانية بمنحنى `Easing.out(Easing.cubic)`، يحافظ على تقطّع خط المصروف وتزامن تظليل السعر. يظهر الرسم كاملاً فور تقليل الحركة، ويزيل إخفاء المبالغ الرسم والتلميح واللمس.
- **Interface:** Launch and lock share a mark. Opaque tabs and Settings, a softer dark canvas, measured navigation slots and keyboard-aware slides replace flashing transitions. Savings and accounts share a card design but not totals. Charts reveal in 520 ms, respect Reduce Motion and discard hidden selections.
- **Release baseline (2026-12-31):** 2,104 tests run across 145 suites: 2,104 passed, 0 failed, 0 skipped. Package and physical-device checks are separate.

## [4.6.7] — 2026-12-31 · versionCode 40

- **السوق السوري:** عاد تحديث `sp-today.com` من إعدادات الأسعار والتحديث التلقائي. تُعتمد أزواج الدولار واليورو الجديدة من ٥٠ إلى أقل من ١٠٠٠ بلا تغيير؛ ويُقسم طرفا الزوج القديم، من ٥٬٠٠٠ إلى أقل من ١٠٠٬٠٠٠، على ١٠٠ قبل حارس القفزات والحفظ. تتحوّل التركية القديمة فقط إذا أكّد زوج رئيسي أن الرد بالوحدة القديمة. القفزات الشاذة والأسعار الملتبسة تُرفض بلا مساس بالأسعار اليدوية أو التاريخية.
- **الإقلاع والتنقّل:** تتطابق خلفيات نافذة أندرويد والشعار والمكدّس ومشاهد التبويبات مع المظهر الفاتح أو الداكن. تبقى شاشة النظام حتى تخطيط سطح القفل أو غطاء إعادة المحاولة الآمن، ولا تُصفّر شفافية المشهد المغادر أثناء الانتقال. يُحترم تقليل الحركة ولا يتغيّر سلوك المصادقة.
- **SP Today:** Restores the Damascus feed in Settings and automatic refresh. Converts verified legacy provider pairs before validation and persistence; keeps direct new-SYP values, per-currency freshness, the durable cooldown, and offline fallback.
- **Startup and navigation:** Carries the same theme through the Android launch background, the safe first React layout, and the persistent navigator. One layer owns the fade; reduced motion remains supported.
- **Historical verification:** The initial run had ten failures in four suites. See the dated progress log for the original results, not the current release badge.

## [Audit closeout] — 2026-12-31

<a id="audit-closeout"></a>

### محفظتي · إغلاق التدقيق الشامل: ٢٦ إصلاحاً (٧ حرجة، ١٠ متوسطة، ٩ تحسينية)

**حرجة**

1. ح١: يخفي نموذج تعديل الحركة المبلغ والصافي والعمولة والحصص والتلميحات قبل تركيب الحقول، بما في ذلك التحويل والتقسيم.
2. ح٢: يخفي نموذج الحساب رصيد الافتتاح ويحفظه كما هو عند تعديل غير مالي.
3. ح٣: يخفي نموذج الدين الأصل والمدفوع والمتبقّي والنسبة المشتقّة.
4. ح٤: يخفي نموذج الهدف المبلغ المستهدف والمدّخر وملخّص التقدّم، ولا يدخل القناع في الحساب أو الحفظ.
5. ح٥: لا رجوع من `SQLite` عند غياب لقطة الدفتر أو تعذّر التحقق منها؛ نجاح الرجوع مشروط بمطابقة النسخة المقروءة قبل قلب علم المصدر.
6. ح٦: يفصل تحديد مصدر الدفتر بين غياب العلم المشروع وبين تلفه أو تعذّر قراءته، ويمنع التوجيه غير المؤكّد ويحفظ أعلام المساحات الأخرى.
7. ح٧: أُلغي تحجيم الأسعار القديمة الصامت؛ تُرفض القيم غير الصالحة ولا تستبدل آخر سعر صالح.

**متوسطة**

1. م١: تتطابق الإفصاحات العربية والإنجليزية بشأن `.mfz` المشفّر و`PDF` و`CSV` غير المشفّرين، ووجهات الحفظ والمشاركة والتنظيف.
2. م٢: يُتحقّق من ملف التقرير الداخلي المرحلي قبل الاستبدال الذرّي؛ لدى مزوّد `SAF` يُحفظ البديل باسم مستقل دون حذف النسخة السابقة.
3. م٣: تعرض معاينة التقرير `•••••` لكل مبلغ مخفي، بغض النظر عن طول العدد أو الكسور أو نظام الأرقام.
4. م٤: تتشارك الرئيسية والحسابات محدِّد الرصيد؛ يجمع الوحدات الصغرى حسب العملة ويحوّل مرة لكل وعاء، بلا تقريب وسيط.
5. م٥: تميّز الأرصدة وملخّصات الشهر الإجمالي الجزئي والقيمة غير المتاحة عن الصفر الصحيح عند غياب سعر الصرف.
6. م٦: توحّدت التحويلات المالية على `convertMinor`، بتقريب نصف القيمة بعيداً عن الصفر وحفظ أسعار الحركات التاريخية.
7. م٧: تُحفظ الحمولة الأصلية قبل التنقية، ويُمنع ترحيل الدفتر أو تفعيله عند اختلاف المعرّفات أو الأعداد أو المبالغ أو الروابط.
8. م٨: يشترك التفعيل والحفظ في طابور كتابة، ويُعاد فحص المصدر والمساحة وأحدث حمولة قبل القلب.
9. م٩: تُسجّل نية دائمة قبل أول التزام في الدفعات المختلطة بين `SQLite` و`AsyncStorage`، ويُستأنف الجزء المتبقي بعد الانقطاع دون تكرار الصفوف.
10. م١٠: تُفحص حداثة كل عملة قابلة للجلب مستقلةً مع بقاء قفل الشبكة العام ٣٠ دقيقة؛ لا يخفي سعر حديث قِدَم سعر آخر.

**تحسينية**

1. ت١: وُصفت محاولة تنظيف الملفات المؤقتة وتوقيتها دون وعد بحذف مضمون؛ لا يشمل التنظيف النسخ الدائمة.
2. ت٢: صُحّحت تسمية مجلّد التصدير المختار في الإعدادات؛ التحقق من الإذنين المقيّدين والعتاد الاختياري يبقى شرطاً مستقلاً على بيان الحزمة المدمج.
3. ت٣: تذكر رسالة الحفظ الوجهة الفعلية وتفرّق بين نجاح الوجهتين والنجاح الجزئي.
4. ت٤: توحّد احتساب نسب الفئات وتوزيع البواقي وكسر التعادل بين الرئيسية والتقارير.
5. ت٥: أُضيف اليوان الصيني إلى منتقي عملتَي بطاقة الرصيد.
6. ت٦: تُلغى حركات الضغط عند فكّ التركيب ويحترم المقياس تقليل الحركة.
7. ت٧: نُقلت مدد ونابض شاشة البداية إلى رموز الحركة المشتركة مع إبقاء التنظيف.
8. ت٨: يُربط قياس مؤشر التنقّل بجيل التخطيط لمنع اعتماد قياس قديم عند التدوير أو تبديل اللغة.
9. ت٩: تُحسب ملخّصات الحسابات بمسح واحد للحركات؛ لا يُعدّ ذلك قياس أداء على جهاز فعلي.

### Mahfazati · December 31, 2026 · Comprehensive audit fixes

- **Privacy:** masks the four edit forms and report preview before rendering financial values, without changing saved amounts during non-financial edits.
- **Financial accuracy:** rejects obsolete exchange-rate scales without rescaling; tracks freshness per fetchable currency; shares one balance selector and distinguishes partial totals, unavailable totals and genuine zero balances.
- **Exports:** verifies staged internal replacements; keeps prior files when saving through SAF; distinguishes actual destinations, partial success, temporary cleanup and unencrypted reports from encrypted backups.
- **Ledger resilience:** verifies rollback and activation before switching sources; preserves originals; durably records mixed-storage batches and resumes them without duplicating transactions.
- **Validation baseline:** 2,065 tests passed across 138 suites, 0 skipped in the closing audit. Signed-package checks and physical-device results are tracked separately.

## [4.6.5] — 2026-12-25 · versionCode 38 · Release candidate

### محفظتي v4.6.5 · ٢٥ ديسمبر ٢٠٢٦ · المرحلة البصرية الأولى: شعار البداية ورسومات الفراغ

- **شعار البداية `WalletMark`:** شعار خطّي جديد بهندسة محفظة مبسّطة (الجسم والبطاقة والإبزيم) ونقطة ذهبية بنابض البيت وتوهّج زمردي من `motion.emeraldGlow`، يحلّ محل أيقونة الدرع في `SplashIntro` وحده. أيقونة المشغّل و`BrandLogo` لم تتغيّرا، والعلامة ثابتة الاتجاه في اللغتين.
- **رسومات الفراغ `EmptyStateArt`:** رسومات خطّية زخرفية في الحركات والديون والادخار والتقارير عبر خاصية `art` الاختيارية الجديدة في `Empty`، داخل خانة الأيقونة نفسها وبمقاس 96 المعتمد من المالك. النداءات بلا الخاصية تبقى بشكلها السابق، والرسومات بلا أرقام وتُخفى عن قارئ الشاشة.
- **رموز الحركة:** أُضيفت كتلة `motion.art` في `src/theme/design-tokens.ts` (إضافات فقط) وكل الألوان من رموز التصميم، مع احترام كامل لتقليل الحركة وقاعدة إخفاء المبالغ. لا تبعيات جديدة ولا مفاتيح ترجمة جديدة.
- **الاختبارات والبوابات:** 6 اختبارات جديدة في `visual-identity-phase1.test.tsx`؛ الإجمالي **1,969 اختباراً ناجحاً عبر 132 مجموعة، 0 متخطّاة**، مع بوابات الأنواع والتدقيق والترجمة وتزامن الوثائق والترويسات.
- **الإصدار والوثائق:** `4.6.5` و`versionCode 38` وتاريخ `2026-12-25` في `app.json` و`package.json` و`package-lock.json` والوثائق والموقع والرسومات المرجعية، دون تعديل أي سجل تاريخي لإصدار سابق.

### Mahfazati v4.6.5 · December 25, 2026 · Visual identity phase 1: splash mark and empty-state art

- **`WalletMark` splash mark:** a new line-art mark with a simplified wallet geometry (body, card, clasp), a golden dot on the home spring and an emerald glow from `motion.emeraldGlow`, replacing the shield icon in `SplashIntro` only. The launcher icon and `BrandLogo` are unchanged, and the mark is direction-stable in both languages.
- **`EmptyStateArt` empty-state art:** decorative line art in transactions, debts, savings and reports through the new optional `art` prop of `Empty`, inside the same icon slot at the owner-approved 96 box. Calls without the prop keep their previous look; the art contains no numbers and stays out of the accessibility tree.
- **Motion tokens:** added the `motion.art` block in `src/theme/design-tokens.ts` (additions only); every color comes from design tokens, with full respect for Reduce Motion and the hidden-amount contract. No new dependencies and no new translation keys.
- **Tests and gates:** 6 new tests in `visual-identity-phase1.test.tsx`; total **1,969 tests passed across 132 suites, 0 skipped**, with the typecheck, lint, i18n, docs-sync and headers gates.
- **Release and docs:** `4.6.5` and `versionCode 38` on `2026-12-25` across `app.json`, `package.json`, `package-lock.json`, docs, site and reference SVGs, without modifying any historical record of a previous release.

## [4.6.4] — 2026-12-25 · versionCode 37 · Release candidate

### محفظتي v4.6.4 · ٢٥ ديسمبر ٢٠٢٦ · إصلاح حفظ الرمز وصقل الحركة وربط الدفتر الصفّي والرؤى المحلية

- **إصلاح جذري لحفظ رمز القفل على أندرويد:** استُبدل استدعاء `crypto.subtle.digest` و`TextEncoder` في `src/core/registry/migrations.ts` باستهلاك `sha256Hex` من `src/lib/crypt.ts` (بلا لمس أي ملف مجمّد)، ما يحل فشل `ensurePinReady()` و`runSwarmMigrations()` على محرك Hermes ويطابق البصمة بايتاً ببايت. أُضيف `PinBootstrapError` وتمرير أسباب الفشل الدقيقة في `src/lib/pin-access.ts` و`PINSetupModal.tsx` بمفاتيح عربية وإنجليزية (`bootstrapFailed`، `busy`، `storeFailed`، `insecureWeb`).
- **صقل الحركة والنوافذ:** منع ومضة الدخول قبل حسم `useMotionReady` في `AppModal.tsx` و`KeyboardAwareModal.tsx`؛ إضافة `cancelAnimation` عند التفكيك في `TabBar.tsx` و`ResponsiveNavigation.tsx` و`SettingsUnfoldChevron` و`FloatingAddButton.tsx` و`LockGate.tsx` (مع `reduceMotion: ReduceMotion.System` في ومضة الفتح وتنظيف مؤقّت عاصفة التصيير)؛ وربط مؤقّت خروج `SplashIntro.tsx` بـ`useMotionReady`.
- **إغلاق فجوة الرجوع وربط الدفتر الصفّي:** يحفظ `rollbackLiveLedger` / `rollbackSqliteLedgerToAsync` أحدث لقطة من SQLite إلى `AsyncStorage` بتحقق قراءة كامل **قبل** قلب العلم (Fail-Closed)، فلا يضيع أي سجل مالي كُتب بعد التفعيل. أُضيفت بطاقة `LiveLedgerCard` في الإعدادات لإظهار الحالة والتفعيل والرجوع الآمن.
- **ربط محرك الرؤى المحلية في التقارير:** أُضيفت بطاقة `LocalInsightsCard` في `src/app/reports.tsx` بالوسم الصادق وزر إعادة التحليل وطابع آخر تشغيل، مع حجب صارم `•••••` قبل تركيب أي رقم وفي خصائص الوصول عند `hideAmounts === true`.
- **الاختبارات والبوابات:** أُضيفت مجموعتا `v464-pin-hermes.test.ts` (محاكاة غياب `crypto.subtle`) و`v464-ui-and-insights.test.tsx` واختبار فشل الرجوع في `v460-live-ledger-storage.test.ts`؛ الإجمالي **1,963 اختباراً ناجحاً عبر 131 مجموعة، 0 متخطّاة**. حُدّثت الوثائق والرسومات المرجعية وبوابات التحقق.

### Mahfazati v4.6.4 · December 25, 2026 · PIN bootstrap fix, motion polish, safe rollback and offline insights UI

- **Root-cause Android PIN fix:** replaced `crypto.subtle.digest` and `TextEncoder` in `src/core/registry/migrations.ts` with `sha256Hex` imported from `src/lib/crypt.ts` (frozen file untouched), fixing `ensurePinReady()` and `runSwarmMigrations()` on Hermes with byte-for-byte SHA-256 parity. Added `PinBootstrapError` and explicit failure-cause messages in `src/lib/pin-access.ts`, `PINSetupModal.tsx`, `ar.json` and `en.json`.
- **Motion and modal polish:** gated `AppModal.tsx` and `KeyboardAwareModal.tsx` entrance on `useMotionReady` to prevent cold-start flashes; added `cancelAnimation` cleanup on unmount in `TabBar.tsx`, `ResponsiveNavigation.tsx`, `SettingsUnfoldChevron`, `FloatingAddButton.tsx` and `LockGate.tsx` (plus `reduceMotion: ReduceMotion.System` on the unlock burst and clearing the render-storm timer); tied `SplashIntro.tsx` exit timer to `useMotionReady`.
- **Zero-loss live-ledger rollback and Settings UI:** `rollbackLiveLedger` / `rollbackSqliteLedgerToAsync` now syncs and read-back-verifies the latest SQLite snapshot into `AsyncStorage` **before** flipping the flag (fail-closed). Added `LiveLedgerCard` in Settings for status, verified activation and safe rollback.
- **Offline insights UI in Reports:** added `LocalInsightsCard` to `src/app/reports.tsx` with the honest offline badge, re-analyze button and last-run timestamp, strictly rendering `•••••` before any numeric value and in accessibility labels when `hideAmounts === true`.
- **Tests and gates:** added `v464-pin-hermes.test.ts` (no `crypto.subtle`), `v464-ui-and-insights.test.tsx` and the fail-closed rollback test in `v460-live-ledger-storage.test.ts`; total **1,963 tests passed across 131 suites, 0 skipped**. Docs and reference SVGs synced to `4.6.4` (`versionCode 37`).

## [4.6.3] — 2026-12-25 · versionCode 36 · Release candidate

### محفظتي v4.6.3 · ٢٥ ديسمبر ٢٠٢٦ · ثبات الاختبارات وبوابات الجودة

- **ثبات الاختبارات:** مهلة 20 ثانية في `v460-live-ledger-haptic.test.tsx` و`v460-undo-atomic.test.tsx`، وتنظيف المؤقّتات في `afterEach` عبر `jest.clearAllTimers()`، وربط اختبارات الحركة ببوابة `useMotionReady` عبر `Ready` حتى لا تُركّب العناصر قبل حسم تقليل الحركة.
- **CI:** أُضيف `npm run lint` و`npm run check:headers` إلى وظيفة `check` في `.github/workflows/ci.yml`.
- **التعليقات وتقليل الحركة:** `src/theme/design-tokens.ts` يستعيد توثيق Ink & Jade ونسب التباين المقاسة؛ `LockGate.tsx` يوثّق 180ms وشرط PIN+بصمة؛ `src/core/adapters/legacy.ts` يشرح الافتراضيات المؤجلة بوضوح؛ `SplashIntro.tsx` يربط حركته الداخلية بـ`useMotionReady`/`useReducedMotionSetting` ويتدرّج بـ`jadeSurfaces.dark.hero`.
- **تدوير شهادات الأسعار:** `plugins/withRatePins.js` يُبقي تثبيت GTS WE1/WE2/WR1 الصارم ويضيف مفتاح GTS Root R4 الاحتياطي مع خطة التدوير ومراجعة دورية بتاريخ 2027-03-25 (السلسلة المرصودة: `sp-today.com → WE1 → GTS Root R4 → GlobalSign Root CA`).
- **الإصدار:** `4.6.3` و`versionCode 36` وتاريخ `2026-12-25` في `app.json` و`package.json` و`package-lock.json` والوثائق وصفحتَي الموقع، وتحديث `scripts/verify-docs-sync.cjs` إلى 1,955 اختباراً في 129 مجموعة.
- **الاختبارات والبوابات:** **1,955 اختباراً ناجحاً عبر 129 مجموعة، 0 متخطّاة**؛ البوابات السبع خضراء ولم تُلمس الملفات المجمّدة ولا `signing/` ولا `_backup_local/`، ولم يُنفَّذ commit أو push أو tag أو بناء.

### Mahfazati v4.6.3 · December 25, 2026 · Test stability and quality gates

- **Test stability:** 20-second timeouts in `v460-live-ledger-haptic.test.tsx` and `v460-undo-atomic.test.tsx`, `jest.clearAllTimers()` in `afterEach`, and the motion tests now mount entries behind `useMotionReady` through `Ready`.
- **CI:** `.github/workflows/ci.yml` runs `npm run lint` and `npm run check:headers` in the `check` job.
- **Comments and Reduce Motion:** `src/theme/design-tokens.ts` restores the Ink & Jade documentation and measured contrast ratios; `LockGate.tsx` documents the 180 ms shake and the PIN+biometric condition; `src/core/adapters/legacy.ts` explains the intentionally deferred adapters; `SplashIntro.tsx` ties its entrance to `useMotionReady`/`useReducedMotionSetting` and uses the `jadeSurfaces.dark.hero` gradient.
- **Certificate rotation:** `plugins/withRatePins.js` keeps the strict GTS WE1/WE2/WR1 pins and adds the backup GTS Root R4 key with the rotation plan and a 2027-03-25 periodic review (observed chain: `sp-today.com → WE1 → GTS Root R4 → GlobalSign Root CA`).
- **Release:** `4.6.3`, `versionCode 36` and `2026-12-25` across `app.json`, `package.json`, `package-lock.json`, docs and both site pages; `scripts/verify-docs-sync.cjs` now expects 1,955 tests in 129 suites.
- **Tests and gates:** **1,955 tests passed across 129 suites, 0 skipped**; all seven gates green, the frozen files, `signing/` and `_backup_local/` untouched, and no commit, push, tag or build performed.

## [4.6.2] — 2026-12-24 · versionCode 35 · Release candidate

### محفظتي v4.6.2 · ٢٤ ديسمبر ٢٠٢٦ · فيزياء الحركة الحريرية: Spring Cascade & Accordion بمنحنى Flutter

- **تلاشي شاشة البداية الشعاعي:** `scale 1→1.12` + `opacity 1→0` خلال `240ms` بمنحنى `Easing.out(Easing.cubic)` (`Curves.easeOutCubic`).
- **البطاقة الرئيسية والانضغاط المتتابع:** البطاقة الأولى (index 0) تصعد `16→0` خلال `200ms` بـTiming، والعناصر 1..5 تنضغط `-6→0` بنابض `springAccordion` (310/26/0.85) بتدرّج `18ms`.
- **أقسام الإعدادات:** صعود الأقسام الستة `22→0` بنابض `springSettings` (320/28/0.85) وتلاشٍ `Timing` (200ms)، وانسدال الخيارات `-8→0` خلال `190ms` مع دوران السهم `0→180°` بالمنحنى نفسه.
- **الانتقالات الدلالية:** محور مشترك أفقي بين التبويبات الخمسة (`±10dp` تُعكس في RTL، `200ms`) وعمق رأسي للإعدادات (`14→0`، `200ms`).
- **الاستجابة اللمسية:** `scale 0.97` بنابض `motion.spring` (300/26/0.9) مع رجعة `Light` للأزرار والمبدّلات و`FAB`، واحترام حيّ لتقليل الحركة و`RTL/LTR`، وخصائص `transform`/`opacity` فقط.
- **الاختبارات والبوابات:** `v461-motion-physics.test.tsx` (18 اختباراً) مع تحديث `v460-motion-ui.test.tsx` و`v450-update.test.tsx` و`v460-hotfix-transitions.test.tsx`؛ النتيجة **1,942 اختباراً ناجحاً عبر 126 مجموعة، 0 متخطّاة**، والبوابات السبع خضراء.

### Mahfazati v4.6.2 · December 24, 2026 · Silky Spring Cascade & Accordion motion with Flutter's easeOutCubic

- **Radial splash exit:** `scale 1→1.12` + `opacity 1→0` over 240 ms with `Easing.out(Easing.cubic)`.
- **Hero card and accordion cascade:** index 0 rises `16→0` over 200 ms with Timing, while items 1..5 compress `-6→0` with `springAccordion` (310/26/0.85) at an 18 ms step.
- **Settings sections:** six sections lift `22→0` with `springSettings` (320/28/0.85) and a 200 ms Timing fade; options unfold `-8→0` over 190 ms with the chevron rotating `0→180°` on the same curve.
- **Semantic transitions:** shared-axis X tabs (`±10dp`, mirrored in RTL, 200 ms) and vertical-depth settings (`14→0`, 200 ms).
- **Tactile press:** `scale 0.97` with `motion.spring` (300/26/0.9) and a light haptic for buttons, switches and the FAB; live Reduce Motion and RTL/LTR honored, GPU-only `transform`/`opacity`.
- **Tests and gates:** `v461-motion-physics.test.tsx` (18 tests) plus updated `v460-motion-ui.test.tsx`, `v450-update.test.tsx` and `v460-hotfix-transitions.test.tsx`; result **1,942 tests passed across 126 suites, 0 skipped**, all seven gates green.

## [4.6.1] — 2026-12-23 · versionCode 34 · Release candidate

### محفظتي v4.6.1 · ٢٣ ديسمبر ٢٠٢٦ · إصلاح انتقالات التنقّل وإعادة تدرّج التركيز

- **انتقالات الشاشات:** استُبدل الوضع الافتراضي `default` لواجهة `Stack` في `src/app/_layout.tsx` بـ`animation: 'fade'` مع `animationDuration: motion.duration.nav` (`240ms`) و`animationTypeForReplace: 'push'`؛ فأصبح تغيير التبويبات و`router.replace` تلاشياً هادئاً من دون انزلاق أفقي يتعارض مع RTL/LTR أو حركة مزدوجة.
- **منع التكرار:** يتجاهل الشريط والـRail النقر على التبويب النشط، وتوحّد `/savings` مع `/accounts` فلا يُعاد تركيب الشاشة نفسها.
- **إعادة تدرّج عند التركيز:** `JadeMotion.tsx` يعيد جلسة ظهور جديدة عند كل تركيز للشاشة (`useLayoutEffect` آمن لـStrict Mode) عبر `StaggerSessionProvider`، وأُضيف `ScreenTransition` يدمج تلاشي الشفافية مع إزاحة رأسية صغيرة (`screen.offset = 12`) واحترام حيّ لتقليل الحركة؛ ولفّت الشاشات الست الرئيسية به.
- **رموز الحركة:** `design-tokens.ts` يضيف `duration.nav = 240` و`duration.backdrop = 200` و`stagger = { step: 45, maxItems: 8, offset: 16, spring: { stiffness: 220, damping: 20, mass: 1 } }` و`screen.offset = 12` ضمن `motion` فقط.
- **الستارة والصفيحة:** `KeyboardAwareModal.tsx` يفصل ستارة الخلفية (`200ms` تلاشٍ) عن الصفيحة (نابض `motion.spring` وتكبير لطيف) مع `animationType="none"` لتفادي الحركة المزدوجة، وتبقى ملكية الطبقات في `modal-layers.ts`.
- **الاختبارات والبوابات:** أُضيف `v460-hotfix-transitions.test.tsx` وحُدّث `v460-motion-ui.test.tsx`. النتيجة **1,942 اختباراً ناجحاً عبر 126 مجموعة، 0 متخطّاة**. `tsc --noEmit` و`lint` و`check:i18n` و`check:docs` و`check:headers` و`git diff --exit-code HEAD` للملفات المجمّدة الثلاثة خضراء. لم تُلمس `signing/` ولا الملفات المجمّدة الثلاثة، ولم يُنفَّذ بناء جهاز بعد.

### Mahfazati v4.6.1 · December 23, 2026 · Smooth transitions, focus stagger and modal motion

- **Screen transitions:** replaced the default `Stack` animation with `animation: 'fade'`, `animationDuration: motion.duration.nav` (240 ms) and `animationTypeForReplace: 'push'`; tab changes and `router.replace` now cross-fade without a horizontal slide fighting RTL/LTR.
- **No duplicate navigation:** the tab bar and rail ignore taps on the active tab, and `/savings` is normalized to `/accounts`.
- **Focus stagger:** `JadeMotion.tsx` starts a fresh reveal session on every focus through `StaggerSessionProvider` (`useLayoutEffect`, Strict Mode safe), and `ScreenTransition` merges a soft fade with a 12 px vertical offset while honoring live Reduce Motion; the six main screens are wrapped in it.
- **Motion tokens:** `design-tokens.ts` defines `duration.nav = 240`, `duration.backdrop = 200`, `stagger = { step: 45, maxItems: 8, offset: 16, spring: { stiffness: 220, damping: 20, mass: 1 } }` and `screen.offset = 12` inside `motion`.
- **Backdrop and sheet:** `KeyboardAwareModal.tsx` separates the backdrop fade (200 ms) from the sheet (`motion.spring` and gentle scale) and uses `animationType="none"` to avoid a double animation; `modal-layers.ts` remains the single window-layer owner.
- **Tests and gates:** added `v460-hotfix-transitions.test.tsx` and updated `v460-motion-ui.test.tsx`. Result: **1,942 tests passed across 126 suites, 0 skipped**. `tsc --noEmit`, `lint`, `check:i18n`, `check:docs`, `check:headers` and `git diff --exit-code HEAD` for the three frozen crypto files are green. `signing/` and the frozen files were untouched; no device build was run.

## [4.6.0] — 2026-12-23 · versionCode 33 · Release candidate

### محفظتي v4.6.0 · ٢٣ ديسمبر ٢٠٢٦ · نظام الحركة والأداء

- **المرحلة M0 — التأسيس:** أُعيد تفعيل `react-native-gesture-handler` و`expo-haptics` عبر إكسوب، وحُذف الاستبعاد من الربط الأصلي، ووُلِّف كل مزوّدي الجذر بـ`GestureHandlerRootView`. أُضيفت رموز الحركة الموحّدة في `src/theme/design-tokens.ts` (`motion.spring` و`motion.duration` و`motion.stagger` و`motion.press` و`motion.radius.card` و`motion.emeraldGlow`) وبقيت Reanimated وWorklets مرتبطتين.
- **المرحلة M1 — الإيماءات واللمس:** سحب صفوف الحركات للتعديل/الحذف مع اتجاه دلالي من لغة التطبيق، عتبة ٣٥٪ واندفاع سريع وتراجع ذرّي لخمس ثوانٍ، إعادة ترتيب الحسابات بالمقبض مع إجراءات وصول بديلة، صفائح تفاعلية قابلة للسحب، وخريطة رجعات لمسیة بحدّ ١٥٠ ملّي ثانية ولا شيء منها على الويب. لا حذف صامت ولا كتابة قبل الإفلات.
- **المرحلة M2 — الحركة البصرية:** كبسولة تنقّل منزلقة تُقاس من التخطيط الفعلي في RTL/LTR وتقفز فوراً عند تقليل الحركة؛ دخول متدرّج ٣٥ms لأول ٨ عناصر في جلسة الفتح فقط؛ عدّاد رصيد جدولي؛ توحيد دخول النوافذ مع بقاء النافذة العليا وحدها متحركة؛ زر إضافة عائم؛ واحترام حي لتقليل الحركة عبر `MotionProvider`. كل نشاط رقمي يحترم `hideAmounts` من أول إطار.
- **المرحلة M3 — الدفتر الصفّي في SQLite:** `src/db/live-ledger.ts` يطبّق فرقاً دلالياً داخل معاملة SQLite واحدة لكل عملية، بطابور كاتب واحد لكل مساحة ومراجعة تصاعدية ترفض الكتابة المتأخرة. التفعيل لكل مساحة خلف علم `mahfazati.ledger.source.v1` (الافتراضي `async`) لا يحدث إلا بعد ترحيل بحالة `verified` ومطابقة مالية كاملة (معرّفات، أرصدة بـ`BigInt` لكل حساب وعملة، تقسيمات، روابط تحويل ودفع، إعدادات وترتيب). الترحيل بدفعات ٥٠٠ حركة قابل للاستئناف وidempotent، ونسخة طوارئ مشفّرة تُؤخذ قبل أول كتابة، والرجوع بقلب العلم فقط؛ حمولة `AsyncStorage` المشفّرة المصدر لا تُمسّ.
- **المرحلة M4 — صقل المعاينة والإغلاق:** سطح بطاقة الرصيد الحبرية موحّد بلا أي تدرّج داخلي أو مستطيل زخرفي مقصوص في الرئيسية والحسابات والديون، مع هالة زمردية محيطية خفيفة (`motion.emeraldGlow`) وحدود شفافة ونصف قطر `motion.radius.card = 20`، وتباين نصوص يحقق WCAG AA. نُقلت كتابة `sharedValue` خارج التصيير في مزوّد كبسولة التنقل (متوافق مع Strict Mode)، وفُصل الرقم عن رمز العملة العربية بمسافة غير قابلة للكسر `U+00A0` وعزل bidi لكلٍّ منهما في `money.ts` و`MoneyText`.
- **التحقق المحلي:** 1,915 tests passed across 124 suites, 0 skipped. بوابات `tsc --noEmit` و`lint` و`check:i18n` و`check:docs` و`check:headers` و`git diff --exit-code main` للملفات المجمّدة الثلاثة خضراء. قياس الحفظ الصفّي داخل بيئة الاختبار (fake-sqlite، ٢٠٠٠ حركة، ٣٠ تكراراً): `p50 = 8.4ms` و`p95 = 13.3ms`؛ وليس قياساً على جهاز.
- **معاينة الويب الحية:** من الترحيب إلى الرئيسية والتبويبات والعربية والوضع الداكن: 0 أخطاء و**0 تحذيرات Reanimated** (بقيت 3 تحذيرات منصّية غير ذات صلة)؛ وDOM بطاقة الرئيسية سطح حبري صافٍ بنصف قطر 20px وظل زمردي محيطي وبلا تدرّج داخلي.
- **ما لم يُنفَّذ بعد:** بناء `Release APK` سحابياً وتجربته على الهاتف ولوحي `Redmi Pad 2` (`1280×800` و`800×1280`)، قياس p95 الحقيقي عند ٥٠٬٠٠٠ حركة ومصفوفة الأحجام، اختبارات القتل/الامتلاء على جهاز، ودورة النسخ `.mfz` ذهاباً وإياباً مع `4.5.1`. هذه البوابات معلّقة للمالك، ولم يُنفَّذ commit أو push أو tag أو نشر.

### Mahfazati v4.6.0 · December 23, 2026 · Motion and performance

- **M0 — foundation:** re-enabled `react-native-gesture-handler` and `expo-haptics` through Expo, removed the native autolinking exclusion and wrapped the root in `GestureHandlerRootView`. Added the single motion token contract in `src/theme/design-tokens.ts` (`motion.spring`, `motion.duration`, `motion.stagger`, `motion.press`, `motion.radius.card`, `motion.emeraldGlow`); Reanimated and Worklets remain linked.
- **M1 — gestures and touch:** semantic swipe-to-edit/delete on transaction rows, 35% threshold plus fast-fling rule, five-second atomic undo, grip-based account reordering with accessibility actions, draggable interactive sheets and a central haptics map (150 ms minimum gap, web no-op). No silent deletion and no write before release.
- **M2 — motion polish:** measured sliding navigation capsule for RTL/LTR with an instant jump under Reduce Motion; 35 ms staggered entry for the first eight items of a reveal session only; tabular balance counter; unified modal entrance with only the top layer moving; floating add button; live Reduce Motion support through `MotionProvider`. Every numeric surface respects `hideAmounts` from the first frame.
- **M3 — row-level SQLite live ledger:** `src/db/live-ledger.ts` applies one semantic diff inside one SQLite transaction per operation, with a single writer queue per space and a monotonic revision that rejects late writes. Activation is per space behind `mahfazati.ledger.source.v1` (default `async`) only after a `verified` migration with full financial parity (ids, per-account/currency BigInt balances, splits, transfer/payment links, settings and order). Migration runs in 500-row batches, is resumable and idempotent, takes an encrypted pre-migration backup before the first write, and rolls back by a flag flip; the encrypted `AsyncStorage` source payload is never modified.
- **M4 — preview polish and closeout:** one solid hero-ink balance surface with no inner clipped gradient rectangles on Home, Accounts and Debts, a soft peripheral emerald glow (`motion.emeraldGlow`) with a translucent border and `motion.radius.card = 20`, and AA text contrast. Moved the navigation-capsule shared-value reset out of render (Strict Mode safe) and separated the number from the Arabic currency symbol with a non-breaking space `U+00A0` and per-part bidi isolation in `money.ts` and `MoneyText`.
- **Local verification:** 1,915 tests passed across 124 suites, 0 skipped. `tsc --noEmit`, `lint`, `check:i18n`, `check:docs`, `check:headers` and `git diff --exit-code main` for the three frozen crypto files are green. The in-test row-level measurement (fake-sqlite, 2,000 movements, 30 iterations) is `p50 = 8.4ms`, `p95 = 13.3ms`; it is not a device measurement.
- **Not yet executed:** cloud `Release APK` build and phone/`Redmi Pad 2` runs (1280×800 and 800×1280), real-device p95 at 50,000 movements and the full size matrix, kill/fill device tests, and the `.mfz` backup round-trip with 4.5.1. These owner gates remain pending; no commit, push, tag or publication was performed.

## [4.5.1] — 2026-12-22 · versionCode 32 · Release candidate

- إعادة ربط حزمتَي الحركة الأصليتين على أندرويد بعد تعليق الإصدار السابق عند الشعار قبل رسم أول إطار. أضيف اختبار يفحص حزم الربط الفعلية بمعزل عن محاكاة الاختبارات.
- مهلة ٢٫٥ ثانية لإخفاء الشعار وتجاوز انتظار الخطوط. لا تسمح المهلة بالدخول إلى المحفظة، ويظل المحتوى محجوباً إذا تأخر التحقق.
- عزل تخزين المتصفح عن المنصات الأصلية، وضبط مهلات فحص تفضيلات التحديث وتقليل الحركة.
- Local verification confirmed 1,911 tests passed across 123 suites, 0 skipped. Signed Android verification is pending for both fresh installs and biometric upgrades.

## [4.5.0] — 2026-12-21 · versionCode 31 · Release candidate

- توحيد بطاقات الرصيد والثروة والحسابات وتخفيف أزرار الإجراءات الثانوية مع الحفاظ على هوية الحبر واليشم والتبويبات الخمسة.
- ملخّص للدخل والمصروف والصافي يطابق مرشّحات الحركات، وبطاقات حسابات بحسب العملة، وتمييز اتجاه الديون وحالة الصافي في التقارير.
- تحسين تباين المظهرين وتخطيط الهاتف واللوحي بالعربية والإنجليزية. إصلاح قصّ المبالغ الطويلة وفتح أقسام الرئيسية من أول ضغطة.
- إتاحة إخفاء إشعار نجاح ترقية التشفير لكل مساحة، وفصل تخزين معاينة الويب المشفّر عن بيئة الاختبار، ومزامنة الموقع والعرض التفاعلي.
- حركة دخول واستجابة ضغط وعدّاد رصيد يحترم إعداد تقليل الحركة وإخفاء الأرقام.
- فحص اختياري لآخر إصدار مستقر مع مهلة خمس ثوانٍ وشارة في الإعدادات وإمكانية تأجيل التنبيه ٢٤ ساعة. يفتح زر التحديث صفحة الإصدار في المتصفح الخارجي.
- Automatic checks default to on and can be disabled in Settings. Manual checks remain available. The app sends no wallet data or telemetry and downloads no application packages.
- Local verification confirmed 1,821 tests passed across 114 suites, 0 skipped. Device frame rates require hardware profiling.

## [4.4.0] — 2026-12-20 · versionCode 30 · Release candidate

### محفظتي · ٢٠ ديسمبر ٢٠٢٦ · December 20, 2026

- استرداد الدفعات واستعادة المساحات بعد الانقطاع بسجل تراجع مشفّر. عند تعذّر قراءته يبقى الدفتر محمياً من الكتابة.
- تجهيز مغلّفات المفاتيح قبل تغيير رمز الدخول، واستئناف التغيير عند الإقلاع، والتحقق من مفاتيح المساحات المحمية قبل حذف الرمز.
- تشديد فحص ملفات النسخ، والتحقق من حفظها قبل اعتبار العملية ناجحة، وحجب تفاصيل أخطاء التخزين وإلغاء تفويض التصدير عند القفل.
- تجميع الأرصدة والموازنات بمرور واحد، وتقليل استهلاك ذاكرة البحث، وتقييد عدد صفوف العرض في اختبار ١٠٠ ألف حركة.
- توحيد المساحة الآمنة فوق العناوين واختبار تخطيط الجهاز اللوحي بالعربية والإنجليزية. مواصفات جولة الهاتف واللوحي موثّقة في خطة العمل.
- **سلامة دفعات الديون** منع تعديل حركة السداد أو حذفها منفردة، وحماية الدفعات عند حذف الحساب أو دمجه والحفظ من نسخة قديمة. تتيح شاشة الديون تسجيل دفعات إضافية. ثُبّت مستوى استهداف أندرويد ٣٦ في إعدادات البناء.
- Re-enabled all four benchmark tests and cleaned up authorization timers. Local baseline of 1,806 tests passed across 113 suites, 0 skipped. Signed package checks and device QA remain separate.


## [4.3.2] — 2026-12-20 · versionCode 29

### محفظتي v4.3.2 · 20 ديسمبر 2026 · December 20, 2026

1. ربط دفعة الدين بحركتها في كتابة جماعية مع التحقق والتراجع ومنع تسجيل المحاولة نفسها مرتين.
2. التحقق من جميع المساحات قبل الاستعادة، ورفض ما يتجاوز ٥٠ مساحة دون اقتطاع، وتأجيل تنظيف سجلات الاسترداد إلى ما بعد نجاح الكتابة.
3. استمرار حظر الكتابة بعد تعذّر قراءة الدفتر حتى إعادة تحميل صريحة ناجحة أو استعادة موثوقة.
4. إيقاف تهيئة مفاتيح الدفتر وقاعدة البيانات والجهاز عند خطأ القراءة أو نقص زوج المفاتيح.
5. التحقق من تثبيت مغلّف المفاتيح قبل حذف المفاتيح السابقة، وتأكيد زوال رمز الدخول بعد حذفه.
6. تقريب التحويل مرة واحدة وتوزيع أكبر البواقي، ورفض الخانات الزائدة وتجاوز الحدود الآمنة للأرصدة.
7. توحيد التحقق الحيوي للتصدير مع القفل وفحص مهلة الحظر عند كل إرسال لرمز التطبيق.
8. توضيح الفرق بين دعم الجهاز للوسيلة الحيوية وتسجيلها فعلياً.
9. إيقاف فحص الإصدار عند تعذّر إثبات سلامة البيان أو محاذاة ١٦ كيلوبايت، والسماح بتكبير عناوين التبويبات حتى ١٣٥٪. احتُفظ بمكوّن المساحات لاعتماد اختبارات المصدر عليه.
10. مزامنة الترقيم والوثائق والموقع وفحوص الإصدار. 1,771 tests passed across 107 suites, 4 tests skipped.

## [4.3.1] — 2026-12-19 · versionCode 28 · official release

### المصادقة الحيوية وتفضيل الوسيلة
- **إصلاح قراءة مستوى أندرويد:** `checkBiometric()` يقرأ `getEnrolledLevelAsync()` كقيمة رقمية (`0 NONE`، `1 SECRET`، `2 BIOMETRIC_WEAK`، `3 BIOMETRIC_STRONG`) بدل تحويلها نصاً إلى `NONE`، ويعيد `supportedTypes` الرقمية مميّزاً `FINGERPRINT` من `FACIAL_RECOGNITION`.
- **تفضيل وسيلة الفتح الحيوي:** خيار «تلقائي / بصمة الإصبع / بصمة الوجه» داخل بطاقة الأمان، محفوظ مع إعدادات المساحة ولا يُطبَّق إلا عند تفعيل قفل رمز الدخول والفتح الحيوي. تعرض البطاقة الوسائل المسجّلة فعلياً وتعطّل غير المتاح منها.
- **سياسة Android الصادقة:** عندما يكون تفضيل الوجه فعّالاً (بعد التحقق من أن الوجه ما زال ضمن الوسائط المدعومة) أو عند المستوى `BIOMETRIC_WEAK` يُمرَّر `biometricsSecurityLevel: 'weak'` مع إبقاء `disableDeviceFallback: true`؛ وفي بقية الحالات `strong`. هكذا لا يفرض تفضيل وجه قديم مستوى `weak` بعد إلغاء تسجيل الوجه من إعدادات النظام. رمز تطبيق المحفظة هو الاحتياطي الوحيد.
- **أيقونة ونص واضحان:** يعرض `LockGate` أيقونة وعبارة بصمة الإصبع أو بصمة الوجه المناسبة للوسيلة الفعلية.
- **إصلاح UX-2:** جملة «هذا الجهاز يعتمد على رمز PIN للحماية. البصمة غير مسجلة للتطبيقات.» تظهر مرة واحدة، ومفتاح البصمة يُعطَّل بصرياً ووظيفياً عند عدم توفر/تسجيل وسيلة حيوية.

### مغلّف المفاتيح والنسخ الاحتياطي والاسترجاع
- **إزالة PIN آمنة:** عند إزالة `PIN` تُفحص حالة `S3_COMMITTED` أولاً، ويُستدعى `removePinMigration` بعد التحقق من الرمز لفك التغليف وإعادة `S0_LEGACY` قبل مسح الرمز. فشل الفك يبقي الرمز ويعرض رسالة واضحة.
- **إعادة محاولة متزامنة بعد تغيير PIN:** إذا نجح تغيير الرمز وفشل `changePinMigration` تظهر رسالة مخصصة مع زر «إعادة المحاولة» يستخدم الزوج القديم/الجديد دون تشغيل `changePin` مرة أخرى.
- **كسر الاستيراد الدائري:** نُقل `boundedPinTask` إلى `src/lib/pin-timeout.ts` وأُعيد تصديره من `pin-access`، وصار `backup-fast` يستورد الوحدة المستقلة. رُفعت مهلة النسخ السريع الافتراضية إلى **45 ثانية** (`45_000ms`).
- **تنظيف الاسترجاع:** أُزيل الفرع الميت بعد نجاح حفظ لقطة الأمان، واستُبدل النص المدمج بمفتاح `backup.snapshotFailed` في العربية والإنجليزية.

### الاختبارات والوثائق والإصدار
- أُضيفت اختبارات للمصادقة الحيوية (القيم الرقمية، الوسائل، مستوى الطلب، عدم السماح ببديل رمز الجهاز)، ولمغلّف المفاتيح (إزالة/إعادة تغليف وفشلهما)، ولمهلة النسخ السريع وكسر الاستيراد، ولنص الاسترجاع. النتيجة: **1,743 اختباراً ناجحاً عبر 104 مجموعات ناجحة**، و4 اختبارات ومجموعة واحدة متخطّاة، بلا فشل.
- `package.json` و`app.json` و`package-lock.json`: الإصدار **4.3.1** و`android.versionCode` **28**.
- `.github/workflows/ci.yml`: خطوة صريحة تشغّل `zipalign -c -P 16 -v 4` على ملفات `APK` المبنية في مهام اختبار APK والإصدار الموقّع وQA.
- `scripts/verify-docs-sync.cjs`: يثبّت الأعداد الجديدة (1,743 / 104 / 4) ويتحقق من تطابق الإصدار و`versionCode` والتاريخ في `docs/index.html` و`AGENTS.md`، إضافة إلى فحص الرسوم السابقة.
- مُزامنة `docs/index.html` و`docs/demo.html` والرسوم المتجهة (أرقام نصية فقط) و`AGENTS.md` و`SECURITY.md` و`PRIVACY_POLICY.md` و`README.md` و`ROADMAP.md` و`PROJECT_HANDOVER.md` مع **4.3.1 / versionCode 28** وتاريخ **19 ديسمبر 2026 / December 19, 2026**.
- `SECURITY.md` يوثّق الفرق بين `BIOMETRIC_STRONG` و`BIOMETRIC_WEAK`، وسياسة `BiometricPrompt`، وترتيب فك مغلّف المفاتيح، وفحص محاذاة 16KB في CI. أُضيفت القرارات المعمارية إلى `docs/03-decisions.md`.

## [4.3.0] — 2026-12-19 · versionCode 27 · official release

### التشفير والنسخ الاحتياطي (النسخ السريع المربوط بـ `PIN`)
- **تسريع النسخ الاحتياطي المشفر (`backup-fast.ts`):** نفس البنية بايت-ببايت مع `pin-crypto.ts` المجمّد (`formatVersion 2`، 150,000 دورة `PBKDF2-HMAC-SHA256`، فصل `:enc`/`:mac`، توقيع `HMAC` قبل أي فك) مع محرك اشتقاق محسّن يدعم الإلغاء ومهلة أمان 15 ثانية.
- **الربط التلقائي الحقيقي برمز `PIN`:** إنشاء النسخة يتحقق من `verifyPin` قبل التشفير عند اختيار رمز التطبيق؛ النسخ المشفرة برمز التطبيق يمكن استعادتها على أي هاتف برمزها الصحيح.
- **إحكام الاسترجاع `Fail-Closed`:** إذا أعادت `saveRestoreSnapshot(db)` القيمة `false` في `restoreBackup` أو `legacyImport` يتوقف الاسترجاع فوراً قبل استبدال قاعدة البيانات ويعرض رسالة خطأ واضحة.
- **عزل لقطات الجلسة:** `isSessionSnapshotName()` يستبعد لقطات الجلسة (`mahfazati-<slug>-YYYYMMDD-HHmm-seq.mfz`) من قائمة النسخ القابلة للاسترجاع.

### المصادقة الحيوية الذكية (التابلت `Redmi Pad 2` والموبايل)
- `checkBiometric()` يفحص `getEnrolledLevelAsync()` ويميّز بين `NONE/SECRET` (لا بصمة للتطبيقات)، `BIOMETRIC_WEAK` (وجه ثنائي الأبعاد)، و`BIOMETRIC_STRONG` (بصمة/وجه قوي).
- عند `BIOMETRIC_WEAK` يُمرّر `disableDeviceFallback: false` حتّى لا يرفض أندرويد بصمة الوجه الثنائية الأبعاد.
- في `LockGate` بقي زر البصمة متاحاً لإعادة المحاولة في أي وقت (أُزيل شرط `!failedOnce`)، وتصحيح شرط الفتح التلقائي لاحترام `biometricFirst`، وإعادة فحص البصمة عند عودة التطبيق للواجهة (`AppState === 'active'`).
- عندما لا تتوفر بصمة مسجلة (`Redmi Pad 2`) يُعرض نص حيادي يوضح أن الجهاز يعتمد على `PIN` للحماية بدلاً من صيغة الخطأ المزعجة.

### تزامن تغيير `PIN` مع `KeyEnvelope`
- عند نجاح تغيير `PIN` (`mode === 'change'` في `PINSetupModal`)، يُستدعى `changePinMigration` إذا كان `keyEnvelopeV1` مفعّلاً والمساحة في حالة `S3_COMMITTED` لمنع انحراف المفاتيح.
- تنبيه واضح عند نجاح تغيير `PIN`: «تم تغيير رمز القفل. نسخ `.mfz` القديمة تبقى محمية برمزك السابق؛ احتفظ به لفتحها أو أنشئ نسخة احتياطية جديدة الآن.»

### لوحة الإعدادات
- فصل بطاقة إدارة التصنيفات (`cats.title`) إلى بطاقة `SettingsGroupCard` مستقلة (`settings.group.categories`) قبل بطاقة النسخ الاحتياطي، بنفس سلوك الطيّ والفتح (`Accordion`) ونفس الظلال والألوان والحدود المعتمدة (`Ink & Jade`).
- توحيد زر الاسترجاع (`backup2.restoreTitle`) داخل بطاقة النسخ الاحتياطي وإزالة الزر المكرر من قائمة الملفات (التي بقيت للعرض والمعاينة فقط).

### الإحصاءات
- 1,724 اختباراً ناجحاً عبر 101 مجموعة ناجحة، 4 اختبارات ومجموعة واحدة متخطّاة، بصفر فشل. الأنواع، اللطيف، الترجمة، الترويسات، الوثائق جميعها ناجحة بالرمز 0.

## [4.2.4] — 2026-12-19 · versionCode 26 · local checks passed, ready for preview, unpublished

- نسخة محلية اجتازت الفحوص وأصبحت جاهزة للمعاينة، غير منشورة. يبقى الإصدار المنشور المعتمد `4.2.3` / `25` وروابط تنزيله كما هي.
- تصحيح وصف التخزين: الدفتر الحي يمر عبر `store.tsx` ثم `storage.ts` إلى حمولة مشفّرة في `AsyncStorage`؛ أما `SQLite` فهي بنية تحتية للتهيئة والمخطط والهجرات ومغلف المفاتيح، وليست الدفتر الحي.
- تصحيح بوابة المستخدم لتغلق عند تعذّر التهيئة أو الفحص، مع حالات خطأ ومهلة انتظار وإعادة محاولة واضحة، دون فتح واجهة غير محققة.
- تجهيز التدقيق الساكن وفحص الترويسات وربطهما بالتحقق المحلي.
- The user gate fails closed on initialization/probe errors and timeouts, with explicit error and retry states. Lint configuration and header checks are part of local validation.
- Documentation now follows the live encrypted AsyncStorage payload route and scopes SQLite to infrastructure. Schema existence does not prove UI ledger migration or improved performance.
- Local verification: 1,724 tests passed across 101 passing suites; 4 tests and 1 suite skipped, zero failures. Typecheck, lint, headers, i18n and docs gates passed.

## [4.2.3] — 2026-12-18 · versionCode 25

- يُقاس الجزء المحجوب من كل نافذة بعد تقليص النظام لها، وتُمرّر التسمية والحقل معاً عند الانتقال بين الحقول.
- تبقى إجراءات الحفظ والتأكيد الخاصة بالنموذج النشط فوق اللوحة، وتستجيب حاويات التمرير للنقرة الأولى.
- Keyboard-aware forms and dialogs use the remaining viewport, scoped focus and accessible save actions. The five navigation tabs are unchanged.
- 1,707 tests passed across 98 suites, 4 skipped.

## [4.2.2] — 2026-12-18 · versionCode 24 · توقيع APK بمخططات V1/V2/V3 والتحقق من V1/V2

- v4.2.2 · versionCode 24 · 1,695 tests passed · 4 skipped · 97 suites passed.

- تفعيل توقيع V1 (JAR) وV2 وV3 في إعداد الإصدار لمعالجة بلاغات تعذّر التثبيت على أجهزة HyperOS. يتوقف نشر الوسم عند غياب بيانات توقيع الإصدار أو اختلاف رقم النسخة.
- توضيح تعذّر الحفظ في المتصفح عند غياب مفتاح التشفير، مع إبقاء زر إعادة المحاولة.
- فحص صارم للحزمة المبنية: وجود `META-INF/MANIFEST.MF` داخل الـ`APK`، ونجاح `apksigner verify --verbose --min-sdk-version 21` مع إثبات توقيع V1 (JAR) وV2، وفشل مغلق عند غياب الحزمة أو الأداة.
- إعادة بناء `assembleRelease` في مهمة بناء الاختبار بعد رقعة التوقيع بدل الاكتفاء بحزمة الاختبار الموقّعة بمفتاح debug، وترقية سكربت التحقق المحلي بتغطية حالات الغياب ورفض V1/V2.
- توسيع بوابة الوثائق لفحص نصوص ملفات `SVG` في `docs/assets/` و`assets/` ورفض أي إصدار أو رقم اختبارات قديم، مع التحقق من تطابق النسخ المشتركة بايتاً ببايت.
- مزامنة `README.md` و`docs/index.html` و`docs/demo.html` والشارات والرسوم مع الإصدار `4.2.2` والبناء `24` والنتيجة الفعلية `1,695` اختباراً ناجحاً في `97` مجموعة.
- Android signing now explicitly enables V1 (JAR), V2 and V3; the built package gate requires `META-INF/MANIFEST.MF` and a passing `apksigner verify --min-sdk-version 21` with V1/V2. Docs, banners and both web surfaces move to 4.2.2 / versionCode 24 with 1,695 passing tests across 97 suites.

## [4.2.1] — 2026-12-18 · versionCode 23 · تحسينات الرمز والتحويل والتابلت

- v4.2.1 · versionCode 23 · 1,695 tests passed · 4 skipped · 97 suites passed.

- اشتقاق رمز الدخول في مهمة أصلية خارج خيط الواجهة على أندرويد، مع الإبقاء على المحرك المفسح بديلاً عند غياب الوحدة.
- قيود مستقلة لفرق التصريف والعمولة ضمن مجموعة التحويل بوسم `affectsBalance: false`، مع دعم التراجع والدمج دون خصم مزدوج.
- توسيع شريط التابلت الإنجليزي، وإضافة تنبيه الويب، وحصر تظليل صف الحساب المحدد داخل بطاقة الحسابات.
- PIN derivation runs in a native background task on Android, with the software engine as fallback.
- Separate FX spread and commission entries in one transfer group carry `affectsBalance: false`; undo and merge stay consistent without double debits.
- Wider English tablet rail, web alert and account-card highlight contained within the rounded list card.

## [4.2.0] — 2026-12-18 · versionCode 22 · الدفتر الموحّد

- v4.2.0 · versionCode 22 · 1,682 tests passed · 4 skipped · 94 suites passed.

- دفتر موحّد لكل مستخدم، واختيار عملتَي الرصيد وتحديث السعر من البطاقة.
- توثيق صافي التحويل وفرق الصرف بعملة الوجهة دون خصم إضافي.
- فصل الرمز عن بصمة الإصبع أو الوجه، مع رجوع تلقائي للرمز.
- حماية سجل الحركات الطويل، وتنبيه فشل الحفظ مع إعادة المحاولة.
- تفعيل دعم مغلف المفاتيح دون تحويل قسري، وتثبيت مفاتيح شهادات مصدر الأسعار على أندرويد.

## [4.1.1] — 2026-12-17 · ضبط الجلسة وسلامة البيانات

- توحيد القفل لمساحات المستخدم، وفصل البصمة الاختيارية عن إعداد الرمز الجديد من ستة أرقام. تبقى الرموز السابقة صالحة للفتح.
- ربط البحث والإحصاءات والنسخ ومصادر الصرف بالمساحة النشطة، وتصحيح وحدات أسعار الليرة مع حفظ آخر سعر صالح عند تعذّر التحديث.
- حفظ سعر الحركة المتكررة، وتنظيف قواعد الحساب المحذوف، وتأجيل حذف الإيصال إلى انتهاء فرصة التراجع.
- تحديث إعدادات الوحدات باللغتين، وضبط شريط التنقل والأيقونات والنصوص ورقم البناء. صُرّح بإذن الإشعارات للتذكيرات المحلية.
- تفويض استرجاع أحادي الاستخدام مرتبط بالمساحة والإجراء، وفحص ملكية اللقطات ووجهات روابط التحديث واستجابات أسعار الصرف.
- إصلاح تعطل إقلاع الويب عند تحميل وحدات التشفير والمساحات والتخزين، مع اختبار المسح الاحتياطي عند تعذّر تعداد المفاتيح.
- `versionCode 21` · Ink & Jade · 1,675 tests passed, 4 skipped. Includes startup, recovery authorization, session isolation and network origin checks.

## [4.1.0] — 2026-12-17 · «الحبر واليشم · Ink & Jade»

يقدم هذا الإصدار واجهة الحبر واليشم ومعاينة تفاعلية ببيانات وهمية. يمكن فتح الحسابات والحركات والتقارير مباشرة من صفحة المشروع. بقي رقم البناء `versionCode` **20**، ولم تتغيّر ملفات التشفير الثلاثة في جولة الاستعادة.

- تحديث الرئيسية وصفوف الحسابات والديون والحركات والتفاصيل، وإعادة توزيع الأعمدة في التابلت.
- توحيد اختيار التصنيفات والنماذج والدفعات والقوالب ورسائل التأكيد. إضافة عرض سجل سعر الصرف داخل البطاقة وتبديل العملتين.
- توسيع حجب التفاصيل في المعاينة والتصنيفات والقوالب والأسعار، وإضافة اختبارات تصيير محلية ببيانات اصطناعية دون نشر المراجع الخاصة.

### Added

- **هوية «الحبر واليشم»:** أسطح حبرية داكنة وورقية فاتحة مع لمسة يشم، وبطاقة رصيد بموجات حبر مرسومة (٢٢ موجة)، وتدرّجات وحوافّ ونصوص من رموز التصميم وحدها في `src/theme/design-tokens.ts`.
- **الخطوط المحلية:** `src/theme/local-fonts.ts` يسجّل `Plex` بأوزان 400/500/600/700 و`Inter` للأرقام ذات العرض الثابت و`Mono 500` للاسترداد، كلها من ملفات داخل `assets/fonts/` — **لا طلب شبكة ولا مزوّد خطوط خارجي**، وغلاف نص يمنع التثخين المصطنع للعربية.
- **الأيقونات المتجهة:** `src/components/AppIcon.tsx` يحمل مسارات 24×24 بسماكة 1.75 من ورقة Lucide المعتمدة (رخصة ISC/MIT مضمّنة)، مع خريطة توافق للأيقونات التعبيرية القديمة حتى لا يُكسر أي مخزون قائم.
- **نظام النوافذ:** `src/lib/modal-layers.ts` + `AppModal`/`KeyboardAwareModal` — نافذة واحدة تملك التأكيد والستارة، وإغلاق الأعلى قبل الأب، واستعادة التركيز، وحصر `Tab` على الويب، واحترام «تقليل الحركة».
- **اختبارات عقود جديدة:** `ink-jade-layout.test.ts` · `modal-layers.test.ts` · `confirm-lifecycle.test.ts` · `whole-percentages.test.ts` · `v410-web-console-clean.test.ts`.

### Changed

- **٢٢ شاشة:** الرئيسية والحركات والحسابات والديون والتقارير والإعدادات والنماذج والترحيب والمساحات والاستيراد والمتكررة والأهداف والموازنات — ترويسات وإجراءات وملخصات موحّدة، و«أحدث حركات اليوم»، وتفاصيل العملات داخل نافذة محمية.
- **٥٢ نافذة/ورقة:** أوراق سفلية وملء تام للحوارات، ونقل دمج الحسابات ودفعات الديون وإيداع/سحب الأهداف إلى أوراق محمية مرتبطة بإجراءات التأكيد القائمة.
- **المحاسبة:** جمع الثروة يبقى `BigInt` في كل خطوة مع تقريب نصف-بعيداً-عن-الصفر، ونسب القطاعات صارت **أكبر البواقي** (`wholePercentages`) فتصل مجموعها إلى 100% بلا انزلاق، وإشارة صافي التقرير صريحة.
- **الترجمات:** مزامنة كاملة عربي/إنجليزي للهوية الجديدة، وتنظيف النصوص من الرموز الزخرفية التي صارت أيقونات متجهة.

### Fixed

- **تحذير Console على الويب:** `Received false for a non-boolean attribute accessible`. السبب الجذري أن `react-native-svg` على الويب يبثّ بقية السمات على عنصر `<svg>` في DOM عبر `prepare()`، فكانت `accessible={false}` تصل إلى DOM. صارت `accessible={Platform.OS === 'web' ? undefined : false}` في `AppIcon` و`RoyalBalanceCard` مع `aria-hidden`، وبقاء `accessibilityElementsHidden` و`importantForAccessibility="no-hide-descendants"` على الحاوية — فلا يتغيّر سلوك TalkBack ولا تُضعَّف حماية «إخفاء المبالغ».
- **إخفاء المبالغ في كل سطح جديد:** أيقونات الحركة وأنواعها وملاحظاتها وشرائح العملات وأشرطة الموازنات ونِسب الادخار مقيَّدة بالقناع نفسه، ويبقى شرط إثبات الحضور قبل أي تصدير غير مشفّر.
- **التدوير وفقدان الحالة:** شجرة عرض واحدة عبر `MasterDetailView`، فالقائمة والتفاصيل لا تُفكَّك عند تغيير حدّ التقسيم، مع إبقاء حشوة أسفل الهاتف لشريط التنقل.
- **الإيصال والتصدير:** مسار الإيصال يُنشئ من الحركة المحفوظة فقط، والكتابة والمشاركة من قرار صريح بعد المعاينة والحارس.

### Repository and documentation

- `README.md` و`docs/index.html` يعرضان **رسومين مزدوجين (فاتح/داكن)** بهوية الحبر واليشم، مع رابط بارز للمعاينة التفاعلية الحية `docs/demo.html`.
- `docs/demo.html` **محلي 100%**: الخطوط والأنماط والسكربتات مضمّنة داخل الملف (`data:` URIs)، ولا `@import` ولا خطوط أو سكربتات أو صور من أي نطاق خارجي، ولا كوكي ولا تحليلات.
- تستبعد حزمة النشر ملفات العمل والمراجعات المحلية. تتوفر [التجربة التفاعلية](https://qusaykhadour.github.io/mahfazati/demo.html) و[إشعارات حقوق الخطوط والأيقونات](assets/fonts/THIRD-PARTY-NOTICES.txt).

### Release checks

- `expo.version` = **4.1.0** و`android.versionCode` = **20** (`package.json` · `package-lock.json` · `app.json`)، وبوابة الوثائق تثبّت `versionCode` **20**.
- `npx tsc --noEmit` ✓ · `npm run check:i18n` ✓ · `npm run check:docs` ✓ · `npm test` ✓ — التفاصيل في `docs/02-progress-log.md`.
- لا `QR` ولا كاميرا، والملفات المجمّدة `src/lib/crypt.ts` و`src/lib/pin-crypto.ts` و`src/db/sqlite-crypto.ts` لم تُعدّل.

## [4.0.0] — 2026-12-16

إصدار **الهوية الفيروزية والياقوتية وتجربة الاستخدام على الهاتف والتابلت**، `versionCode` **19**. يجمع إغلاق `Phase 4A` واستكمال `Phase 4B`، دون تعديل الملفات المشفّرة المجمّدة أو إضافة تبعيات أو صلاحيات أو نطاقات شبكة.

### Added and changed

- **هوية بصرية موحّدة:** `Deep Teal` في الوضع الفاتح و`Royal Sapphire` في الداكن، مع رموز تصميم مركزية وبطاقات وأزرار وحالات تنقّل متناسقة.
- **تنقّل بخمسة تبويبات:** تسميات ظاهرة للحالات النشطة وغير النشطة على الهاتف، وشريط تنقّل مناسب للتابلت مع دعم RTL/LTR.
- **بحث عربي مطبّع:** تجاهل فروق التشكيل والهمزات وتوحيد أشكال الحروف والأرقام للعثور على السجلات محلياً.
- **إعدادات `Inline Accordion`:** أقسام قابلة للفتح داخل الصفحة لتقليل التنقّل والحفاظ على سهولة الوصول إلى الإعدادات.
- **أسعار الليرة السورية الجديدة:** قبول القيم الحديثة الأقل من `1000` دون إعادة تحجيم الأسعار القديمة، مع قفل دائم مشترك لمحاولات التحديث التلقائي كل 30 دقيقة وتسجيل المحاولة قبل الشبكة.
- **حذف المساحة ذرياً:** تثبيت المساحة النشطة المتبقية وتحديث الحالة مرة واحدة، ومنع الرجوع إلى الترحيب ما دامت مساحة باقية.
- **تحسين تجربة التابلت والنماذج:** عرض مركزي للنماذج، أهداف لمس واضحة، وتذييلات وأقسام إعدادات أسهل استخداماً.

### Release checks

- `expo.version` = **4.0.0** و`android.versionCode` = **19** (`package.json` · `package-lock.json` · `app.json`).
- لا `QR` ولا كاميرا؛ الملفات المجمّدة `src/lib/crypt.ts` و`src/lib/pin-crypto.ts` و`src/db/sqlite-crypto.ts` لم تُعدّل.

## [3.9.3] — 2026-12-14

إصدار **إصلاح أعطال فحص `v3.9.2`**: جولة الفحص السحابي رقم `49306713509` شغّلت خمس شخصيات على محاكيات أجهزة وأصدرت ٢٩ ملاحظة؛ هذا الإصدار يعالج كل عطل حقيقي ثبت سببه في الكود، وأهمّه **ثغرة القفل التلقائي** التي كانت تُرجع التطبيق مفتوحاً بلا رمز بعد الخروج، و**تعطيل مفتاح استرداد الطوارئ على أي تثبيت جديد**، و**استحالة إتمام التحويل** لأن زر الحفظ يقع تحت حدّ الشاشة، و**ميزة الموازنات بلا أي مدخل** للمستخدم الجديد. `versionCode` **18**. **صفر تبعية جديدة، وصفر صلاحية جديدة، وصفر نطاق شبكة جديد، وصفر جمع بيانات**، والملفات المجمّدة الثلاثة (`src/lib/crypt.ts` · `src/lib/pin-crypto.ts` · `src/db/sqlite-crypto.ts`) **لم تُمسّ**، ولم يحدث أي بناء أندرويد محلي.

### Fixed

- **القفل التلقائي «الفوري» كان لا يُقفل بعد الخلفية (P0).** السبب ليس في قرار القفل بل في **فترة السماح** (٤ ثوانٍ بعد نجاح المصادقة): كانت تُهمل **كل** أحداث `AppState` — بما فيها ضغط زر «الرئيسية» الحقيقي — فلا يُسجَّل وقت خروج (`backgroundedAt` يبقى فارغاً)، وعند العودة بعد ١١–٣٦ ثانية يجد الحارس غياباً مجهولاً فيفتح التطبيق بلا رمز. أُضيف القرار `transient` في `decideAppStateEvent` (`src/lib/lock-guard.ts`): الخروج داخل فترة السماح **يُسجَّل ولا يُقفل**، فتُقرَّر العودة بمدّة الغياب الفعلية، ويبقى زوج `inactive → active` المتأخر على أجهزة MIUI مُهمَلاً فلا تعود حلقة البصمة.
- **رمز `PIN` مضبوط وقفل التطبيق معطّل (P0/سبب جذري ثانٍ).** زرّ «تعيين الرمز» المستقل كان يحفظ الرمز ويترك `lockEnabled = false`، وكل مستمع `AppState` في `LockGate` مشروط بـ`enabled` ⇒ القفل التلقائي ميت تماماً وصفّ الإعدادات يقول «معطّل» مع رمز فعّال. الآن حفظ رمز `PIN` **يُفعّل** القفل، وأُضيف سطر حالة صريح (`security.lockState.on/off`) يقرأ نفس القيمة التي تقرأها البوابة.
- **مفتاح استرداد الطوارئ يفشل قبل بوابة `PIN` (P0).** مفاتيح المساحة تُولَّد عند أول كتابة مشفّرة، وعلى تثبيت جديد لم تكن موجودة، فقراءة `loadSpaceKeyRing` الصارمة ترمي `space-keys-unavailable`. أُضيفت `ensureSpaceKeyRing` في `src/security/recovery/recovery-host.ts` تستعمل الواجهة العامة لـ`ensureSpaceCryptoKeys` (idempotent، لا تُبدّل مفتاحاً قائماً)، ورسالة خطأ مستقلة `recovery.keysUnavailable`، مع بقاء القراءة الصارمة لمسارات المقارنة والاختبار.
- **زر حفظ التحويل غير قابل للوصول (P0).** كان آخر عنصر داخل منطقة التمرير فيقع تحت حدّ الشاشة (y≈2399/2400 على الهاتف، وتحت 1600px على التابلت). أُضيفت خاصية `footer` إلى `Screen` في `src/components/ui.tsx`: شريط إجراءات **ثابت خارج التمرير** يحترم المنطقة الآمنة، ونُقل إليه زر الحفظ ورسالة الخطأ في `TxForm`.
- **الموازنات بلا أي مدخل للمستخدم الجديد (P1).** الطريق الوحيد إلى `/budgets` كان محجوباً بـ`budgetRows(db).length > 0` في `src/app/index.tsx` — أي لا يمكن إنشاء أول موازنة أبداً. صارت البطاقة مدخلاً دائماً وتعرض «أنشئ أول موازنة شهرية» عند خلوّها.
- **الدين يُرفض بمبلغ صحيح (P1).** `normalizeDigits` في `src/lib/money.ts` كانت تتجاهل الفواصل والأرقام العربية لكن لا **محارف الاتجاه صفرية العرض** (`U+200E`/`U+200F`…) التي تُدرجها لوحات المفاتيح العربية، فيرجع `Number()` قيمة `NaN` وتظهر «أدخل مبلغ الدين» مع `50,000` ظاهر في الحقل.
- **بطاقة «تفاصيل إضافية» لا تتغيّر (P1).** حارس نقرة مزدوجة (٣٥٠ مللي) و`hitSlop` في `CollapsibleSection` — كانت نقرتان متقاربتان تُنفّذان `onToggle` مرتين فتُحفظ الحالة ثم تُرجَع.
- **«+ جزء» في الحركة المقسمة (P1).** الزر صار بعرض كامل وارتفاع ≥48dp بدل قرص صغير تُفوَّت نقرته.
- **صافي التقرير بلا إشارة `+` (P2).** `moneySigned` و`pdfAmount(..., sign)` في `src/lib/export.ts` — الموجب يُسبق `+` في HTML وPDF كما في الرئيسية.
- **هيدر الرئيسية يبقى قديماً بعد حذف مساحة (P2).** `performDelete` في `src/app/profiles.tsx` يستدعي `reloadActiveProfile()` بعد الحذف (فيتحدّث عدّاد المساحات في المتجر)، وأُضيف `profileCount` كاعتماد لقراءة ثروة المستخدم في `RoyalBalanceCard` — كانت البطاقة تُبقي «٢ مساحة» لأن `db` لا يتغيّر عند حذف مساحة غير نشِطة.
- **اسم المستخدم يضيع إلى «User 1» (P2).** `src/app/onboarding.tsx` لم يعد يمرّر `userName: undefined` إلى `updateSettings` (كان يُحذف الحقل عند الحفظ).

### Changed

- **نصوص القفل:** `security.on` و`settings.security.lockOn` ذكرتا «قفل تلقائي بعد غياب ربع ساعة» — نصّ قديم لا يطابق `v3.9.2`؛ صارا يذكران المهل الفعلية (فوري · ٣٠ ثانية · دقيقة · ٥ دقائق).
- `expo.version` → **3.9.3** و`android.versionCode` → **18** (`app.json` · `package.json` · `package-lock.json`).
- **`scripts/verify-docs-sync.cjs`:** الفحص ٣ يثبّت `versionCode` **18**، و**فحص جديد رقم ١٤** يمنع `UTF-8 BOM` في كل ملفات النص (باستثناء `.ps1/.bat/.cmd` التي تحتاجه) ويمنع المحارف المشوّهة (`Mojibake`) ومحارف الاستبدال `U+FFFD`.
- **الترجمات:** ٤ مفاتيح جديدة (`security.lockState.on` · `security.lockState.off` · `budgets.createEmpty` · `recovery.keysUnavailable`) — تطابق تام (1190/1190).

### Added

- **اختبارات جديدة:** `src/lib/__tests__/v393-qa-report-fixes.test.ts` — ٢٧ اختباراً تثبّت كل إصلاح أعلاه، منها خمسة لعطل القفل التلقائي بالضبط (خروج داخل فترة السماح، عودة بعدها، زوج MIUI المتأخر، وأثناء نافذة البصمة).

### Notes

- **البوابات الأربع:** `npx tsc --noEmit` ✓ صفر أخطاء · `npm run check:i18n` ✓ (1190/1190) · `npm run check:docs` ✓ (14/14 على `3.9.3` و`versionCode 18`) · `npm test` ✓ (73 حزمة ناجحة، 1342 اختباراً ناجحاً، 4 متجاوزة، رمز الخروج 0).
- **ملاحظات لم تُعالَج بقصد:** عدّاد «١ حساب» سلوك مقصود موثَّق في `src/lib/account-count.ts`؛ وطلب `PIN` عند تبديل مساحات نفس المستخدم يغطّيه عقد الجلسة `markUserSessionUnlocked`/`isUserSessionUnlocked` ولم يُغيَّر منطق الأمان بلا إعادة إنتاج على جهاز حقيقي؛ وفقدان تركيز حقل الملاحظة لم يُعثر له على سبب برمجي (لا إعادة تركيب ولا `key` متغيّر) ويحتاج إعادة إنتاج على جهاز.
- **صفر UTF-8 BOM** في كل ملف معدَّل أو مضاف، والملفات المجمّدة الثلاثة `git diff` صفري.
- **لا بناء محلي:** لا `gradlew` ولا `expo prebuild` — الحزم تُبنى في GitHub Actions عند الوسم `v3.9.3`.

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

---

## README release archive · 2026-12-16

نُقلت أوصاف الإصدارات السابقة من الصفحة التعريفية إلى هذا الأرشيف للحفاظ على التفاصيل مع ترك الصفحة مركّزة على الإصدار الحالي. هذه ملاحظات تاريخية؛ القيم والألوان والفحوص فيها تصف إصدارها الأصلي.

<details>
<summary>Historical release descriptions · أوصاف الإصدارات السابقة</summary>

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

### 📦 إصدار سابق — 3.9.3 (`versionCode` 18)

`3.9.3` هو **إصدار إصلاح أعطال الفحص السحابي**: جولة `49306713509` أصدرت ٢٩ ملاحظة، وعولجت الأعطال التي ثبت سببها في الكود — بلا تغيير في التشفير أو صيغة البيانات أو الصلاحيات، والملفات المجمّدة الثلاثة (`crypt.ts` · `pin-crypto.ts` · `sqlite-crypto.ts`) **لم تُمسّ**، وصفر تبعية جديدة وصفر نطاق شبكة جديد.

- **القفل التلقائي:** تُسجّل المغادرة الحقيقية أثناء مهلة السماح ويُعاد القفل بعد الرجوع؛ وإصلاح تهيئة مفاتيح مفتاح الاسترداد على التثبيت الجديد.
- **واجهة الاستخدام:** زر حفظ التحويل ثابت، ومدخل الموازنات دائم، والأرقام المنسقة تُقبل، وهيدر الرئيسية يتحدث بعد حذف مساحة.
- **الملفات المجمّدة:** بقيت دون تعديل، بلا تبعية أو صلاحية أو نطاق شبكة جديد.

- **المظهر واللغة تلقائيان:** التثبيت الجديد يبدأ بمظهر «حسب النظام» (فاتح/داكن تلقائياً) ولغة مكتشفة من الجهاز، العربية إذا كانت لغة النظام عربية وإلا الإنجليزية، بلا أي سؤال، وكلاهما يُحفظ في التخزين الدائم ويُطبَّق عالمياً بعد الإغلاق الكامل.
- **زرّا رأس سريعان:** زر الشمس والقمر لتبديل المظهر بجانب زر ع/EN لتبديل اللغة في رأس الرئيسية، بهدف لمس 48×48dp وحفظ فوري.

### 📦 إصدار أقدم — 3.9.1 (`versionCode` 16)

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

### 📦 Previous release — 3.9.3 (`versionCode` 18)

`3.9.3` is the **cloud-QA fixes release**: run `49306713509` produced 29 findings, and this release fixes those whose root cause was confirmed in code — with no change to encryption, the data format or permissions. The three frozen files (`crypt.ts` · `pin-crypto.ts` · `sqlite-crypto.ts`) stay **untouched**, with zero new dependency and zero new network scope.

- **Auto-lock and recovery:** real background exits during the grace window are recorded and relock on return; recovery-key setup provisions keys safely on a fresh install.
- **Interface fixes:** the transfer save bar is fixed, budgets have a permanent entry, formatted amounts are accepted, and the home header refreshes after a space deletion.
- **Frozen crypto files:** remain untouched, with no new dependency, permission or network scope.

- **Theme and language are automatic:** a new install starts on system appearance, following the device light/dark mode, and a device-detected language, Arabic when the system language is Arabic and English otherwise, with no prompt; both are stored durably and applied app-wide after a full close.
- **Two quick header toggles:** sun/moon for appearance next to an ar/EN language toggle in the home header, both with 48x48dp touch targets and immediate persistence.

### 📦 Earlier release — 3.9.1 (`versionCode` 16)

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

</details>
