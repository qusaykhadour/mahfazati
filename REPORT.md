# Mahfazati v4.6.2 (`versionCode 35`) — تقرير الإغلاق المحلي: فيزياء الحركة الحريرية

> تاريخ التقرير: 2026-12-24 · الحالة: **مرشّح إصدار محلي** (`4.6.2` / `versionCode 35`)
> نُفّذت المراحل M0–M4 وإصلاح انتقالات v4.6.1 وترقية فيزياء الحركة الحريرية v4.6.2 محلياً. **لم يُنفَّذ** بناء محلي (`gradlew` / `expo prebuild`)، ولم يُلمس `signing/` أو الملفات المجمّدة الثلاثة.
> كل ما ورد تحت «قياس» هو قياس داخل بيئة الاختبار (Jest / fake-sqlite على Windows) ما لم يُذكر خلاف ذلك؛ لا توجد بعد نتائج على هاتف أو لوحي حقيقي.

## 0. تحديث v4.6.2 — فيزياء الحركة الحريرية (2026-12-24)

- **الإصدار:** `4.6.2` و`versionCode 35` في `app.json` و`package.json` و`package-lock.json`، مع مزامنة الوثائق وتواريخ `2026-12-24`.
- **الحركة:** تلاشي شاشة البداية الشعاعي (`scale 1→1.12` + `opacity 1→0` خلال `240ms`)، صعود البطاقة الرئيسية `16→0` خلال `200ms`، انضغاط العناصر 1..5 `-6→0` بنابض `springAccordion` (310/26/0.85) وتدرّج `18ms`، أقسام الإعدادات `22→0` بنابض `springSettings` (320/28/0.85)، انسدال الخيارات `-8→0` خلال `190ms` مع دوران السهم `0→180°`، محور أفقي دلالي بين التبويبات (`±10dp`، `200ms`) وعمق رأسي للإعدادات (`14→0`، `200ms`)، وضغط لمسي `0.97` برجعة `Light`؛ وكل حركات `withTiming` بمنحنى `Easing.out(Easing.cubic)` مع احترام `useReducedMotion` و`RTL/LTR` وبقاء `hideAmounts` على حاله.
- **الاختبارات:** `v461-motion-physics.test.tsx` (18 اختباراً) وتحديث اختبارات الحركة القائمة؛ النتيجة **1,942 اختباراً ناجحاً عبر 126 مجموعة، 0 متخطّاة**.
- **البوابات:** `tsc --noEmit` ✓ · `lint` ✓ (0 أخطاء، 0 تحذيرات) · `test -- --runInBand` ✓ · `check:i18n` ✓ · `check:docs` ✓ (18/18) · `check:headers` ✓ (384 مصدراً) · `git diff` للملفات المجمّدة الثلاثة = فارغ ✓.
- **المعلّق:** بناء `Release APK` السحابي وتجربة الهاتف و`Redmi Pad 2` (1280×800 و800×1280) بالعربية والإنجليزية والمظهرين. الأقسام التالية سجل إغلاق v4.6.1 وM0–M4 كما كان.

## 1. الخلاصة التنفيذية

- **الإصدار الرسمي:** `4.6.1` و`versionCode 34` في `app.json` و`package.json` و`package-lock.json`، مع تحديث المراجع المتزامنة في الوثائق وصفحتَي الموقع.
- **الاختبارات المحلية:** **1,942 اختباراً ناجحاً عبر 126 مجموعة، 0 متخطّاة** (كانت 1,915 / 124 قبل إصلاح v4.6.1؛ أُضيفت 9 حالات اختبار).
- **البوابات:** `tsc --noEmit` ✓ · `lint` ✓ · `test -- --runInBand` ✓ · `check:i18n` ✓ (1,363 مفتاحاً لكل لغة) · `check:docs` ✓ (18/18) · `check:headers` ✓ (383 ترويسة) · `git diff --exit-code HEAD` للملفات المجمّدة الثلاثة ✓ (صفر فرق).
- **الأداء المتوفر (داخل الاختبار فقط):** حفظ صفّي على 2,000 حركة بعد الترحيل، 30 تكراراً: `p50 = 8.4 ms` و`p95 = 13.3 ms`. ليس هذا قياس جهاز ولا قياس 50,000 حركة.
- **الملفات المجمّدة:** `src/lib/crypt.ts` · `src/lib/pin-crypto.ts` · `src/db/sqlite-crypto.ts` — بلا أي تعديل.
- **المعلّق:** بوابة الجهاز الحقيقي وبناء `Release APK` السحابي وتجربة الهاتف و`Redmi Pad 2` (1280×800 و800×1280) بالعربية والإنجليزية وفي المظهرين؛ انظر §5.

## 2. ما نُفّذ في M4

### 2.1 توحيد سطح بطاقة الرصيد الحبرية

- المكوّن `JadeCard` في `src/components/JadeMotion.tsx` أصبح يرسم لبطاقات `hero` **سطحاً واحداً صافياً** من `inkHero.surface` (أو `warmDebt.hero[0]` لفرع الدين الدافئ) بلا أي `LinearGradient` داخلي، وبلا المستطيل الزخرفي المقصوص في الزاوية، وبلا الشريط الأبيض العلوي. البطاقات العادية غير الحبرية تحتفظ بتدرّجها الفاتح.
- نصف القطر `motion.radius.card = 20` و`overflow: 'hidden'`، والهالة توهّج **محيطي فقط**: حدّ شفاف مشتق من `motion.emeraldGlow` (35% في الداكن و28% في الفاتح) وظل خارجي خفيف. أُزيل `borderRadius` المكرر من `RoyalBalanceCard.tsx` ليبقى المصدر الوحيد للقيمة هو `motion.radius.card`.
- تشمل البطاقات: `إجمالي الرصيد` في الرئيسية (`RoyalBalanceCard.tsx`)، وملخص الحسابات (`accounts.tsx`)، وملخص الديون (`debts.tsx`).
- التباين: نصوص `inkHero.ink` و`inkHero.secondary` و`inkHero.link` على `#083327` تُفحص في اختبار M4 وتحقق WCAG AA ≥ 4.5:1.

### 2.2 تنظيف تحذيرات Reanimated في Strict Mode

- أُزيلت كتابة `store.opacity.value = 0` من جسم `NavCapsuleProvider` أثناء التصيير. صار المخزن يُعاد إنشاؤه عند تغيير `sessionKey` عبر `useCreateNavCapsuleStore(sessionKey)`، فتُعاد حالة `placed = false` تلقائياً، ويتولّى `useEffect` داخل `useNavCapsuleTransition` تثبيت أول قياس وكتابة القيم المشتركة.
- لا قراءة ولا كتابة على `sharedValue.value` أثناء التصيير في `NavCapsule.tsx` أو `JadeMotion.tsx`؛ القراءات محصورة في `useAnimatedStyle`/`useAnimatedProps` وفي `useEffect`/معالجات الأحداث.
- فُحصت مكوّنات الحركة الجديدة (`StaggerItem` و`RollingAmount` و`MotionPress` و`FloatingAddButton` و`SwipeableTransactionRow` و`AccountReorderList` و`AppModal` و`KeyboardAwareModal` و`LockGate` و`TabBar` و`ResponsiveNavigation` و`Chip`) فلم يظهر أي `.value` آخر في جسم تصيير.

### 2.3 فصل الرقم عن رمز العملة العربية

- في `src/lib/money.ts` أُضيف الثابت `MONEY_NBSP = '\u00A0'` واستُخدم بين الرقم والرمز العربي في `moneyText` (داخل عزل `LRI…PDI` القائم).
- أُضيفت `moneyDisplayParts`: تُغلِّف الرقم بـ`LRI…PDI` والرمز بـ`LRI…PDI` كلٌّ على حدة، وتضع الفاصل `U+00A0` للرمز العربي فقط؛ الرموز اللاتينية (`$`/`€`/`¥`/`₺`) وكود `SYP` تبقى بلا فاصل.
- `MoneyText` في `src/components/ui.tsx` يرسم الرقم والرمز المعزولين والفاصل كعقدة نصية مستقلة بينهما (مع `gap: 4` القائم)، ويستخدم الأجزاء الخام في قياس `fitNumber` كي لا تدخل محارف العزل في حساب العرض.
- `formatMoney` الخام (CSV/PDF) لم يتغيّر: مسافة عادية بلا محارف عزل، ويبقى «0 ل.س».
- حُدّثت توقعات `v4a1-palette-money-spacing.test.ts` و`v4a4-design-contract.test.ts` إلى `U+00A0` وفق طلب المالك، وأُضيفت 4 حالات في `src/lib/__tests__/v460-m4-final-polish.test.ts`.

### 2.4 إصلاح انتقالات v4.6.1

- `src/app/_layout.tsx`: `animation: 'fade'` و`animationDuration: motion.duration.nav` (240ms) و`animationTypeForReplace: 'push'` على `<Stack>`.
- `TabBar.tsx` و`ResponsiveNavigation.tsx`: تجاهل النقر على التبويب النشط وتوحيد `/savings` مع `/accounts`.
- `JadeMotion.tsx`: جلسة تدرّج جديدة عند كل تركيز عبر `ScreenTransition` و`useLayoutEffect` آمن لـStrict Mode؛ و`KeyboardAwareModal.tsx`: ستارة بتلاشٍ 200ms وصفيحة بنابض `motion.spring` مع `animationType="none"`.
- `design-tokens.ts`: `duration.nav = 240` و`duration.backdrop = 200` و`stagger = { step: 45, maxItems: 8, offset: 16, spring: { stiffness: 220, damping: 20, mass: 1 } }` و`screen.offset = 12`.
- الاختبارات: `src/lib/__tests__/v460-hotfix-transitions.test.tsx` الجديد وتحديث `v460-motion-ui.test.tsx`.

### 2.5 رفع الإصدار والوثائق والأرشفة

- `app.json`: `version = 4.6.1` و`android.versionCode = 34`؛ و`package.json` و`package-lock.json` (جذرا القفل) إلى `4.6.1`.
- `scripts/verify-docs-sync.cjs`: النسخة المتوقعة `4.6.1`، `versionCode 34`، التاريخ `2026-12-23` (بالإنجليزية `December 23, 2026` وبالعربية `٢٣ ديسمبر ٢٠٢٦`)، الاختبارات `1,942` والمجموعات `126` و`0` متخطّاة.
- `CHANGELOG.md`: قسم **ثنائي اللغة كامل لـ`v4.6.1`** يلخّص إصلاح الانتقالات، مع بقاء سجل `v4.6.0` (M0–M4) في مكانه.
- `docs/03-decisions.md`: قرارات v4.6.1 (الانتقالات، إعادة التدرّج، الستارة، الإغلاق والتحقق)؛ و`docs/02-progress-log.md`: سجل v4.6.1 والبوابات.
- `README.md` (عربي/إنجليزي) و`AGENTS.md` و`PROJECT_HANDOVER.md` §15 و`docs/01-architecture.md` و`docs/01-workplan.md` (عقد F4) و`docs/04-file-map.md` و`docs/08-sqlite-architecture.md` و`docs/10-motion-performance-v4.6.0.md` و`docs/index.html` و`docs/demo.html`: تحديث الإصدار و`versionCode` والتواريخ والأرقام ووصف 4.6.1.
- `PRIVACY_POLICY.md` و`SECURITY.md`: تحديث الترويسة والنسخة المدعومة وأرقام الاختبارات. حُدّث اختبار `ws-b-extraction-rules` ليتوقّع `4.6.1` / `34`.
- **أرشفة التخطيط:** نُقلت ملفات التخطيط المؤقتة غير المتتبعة من جذر المستودع (`00-START-HERE.md` … `24-ICON-ATLAS.html` ونسخ Blueprint وMockup وComparison-Report بصيغ HTML/PDF) إلى `_backup_local/planning-archive/` بنقلٍ لا حذف. بقيت `REPORT.md` و`docs/10-motion-performance-v4.6.0.md` وكل ملفات `v4.6.0` في أماكنها.

### 2.6 مقتطف سابق من M4 (تاريخي)

## 3. ملخص M0–M3 (موروث من المراحل السابقة ومُغلق محلياً)

- **M0:** إعادة تفعيل `react-native-gesture-handler` و`expo-haptics` عبر إكسوب، حذف الاستبعاد من الربط الأصلي، `GestureHandlerRootView` في الجذر، ورموز الحركة الموحّدة (`motion.spring` · `motion.duration` · `motion.stagger` · `motion.press` · `motion.radius.card` · `motion.emeraldGlow`).
- **M1:** سحب صفوف الحركات للتعديل/الحذف مع اتجاه دلالي من لغة التطبيق وعتبة 35% واندفاع سريع، تراجع ذرّي لخمس ثوانٍ، إعادة ترتيب الحسابات بالمقبض مع إجراءات وصول، صفائح تفاعلية، وخريطة رجعات لمسية بحدّ 150 ملّي ثانية ولا شيء منها على الويب.
- **M2:** كبسولة تنقّل منزلقة مُقاسة من `onLayout` في RTL/LTR مع قفزة فورية في Reduce Motion؛ دخول متدرّج 35ms لأول 8 عناصر في جلسة الفتح فقط؛ عدّاد رصيد جدولي؛ توحيد دخول النوافذ (العليا وحدها تتحرك)؛ زر إضافة عائم؛ واحترام حي لتقليل الحركة عبر `MotionProvider`.
- **M3:** دفتر صفّي في `src/db/live-ledger.ts` يطبّق فرقاً دلالياً داخل معاملة `SQLite` واحدة لكل عملية، بطابور كاتب واحد لكل مساحة ومراجعة تصاعدية ترفض الكتابة المتأخرة. علم الميزة لكل مساحة (`mahfazati.ledger.source.v1`، الافتراضي `async`) لا يُفعَّل إلا بعد ترحيل بحالة `verified` ومطابقة مالية كاملة (معرّفات، أرصدة `BigInt` لكل حساب وعملة، تقسيمات، روابط تحويل ودفع، إعدادات وترتيب). الترحيل بدفعات قابلة للاستئناف وidempotent، مع نسخة طوارئ مشفّرة قبل أول كتابة، والرجوع بقلب العلم فقط. حمولة `AsyncStorage` المشفّرة المصدر لا تُمسّ. التفاصيل الكاملة في `docs/03-decisions.md` و`docs/02-progress-log.md` (§M3).

## 4. التحقق المحلي — ما قيس فعلاً

| البوابة | النتيجة |
|---|---|
| `npx.cmd tsc --noEmit` | ✓ صفر أخطاء |
| `npm.cmd run lint` | ✓ صفر أخطاء |
| `npm.cmd test -- --runInBand` | ✓ **126/126 مجموعة** · **1,942/1,942 اختباراً** · **0 متخطّاة** |
| `npm.cmd run check:i18n` | ✓ `ar.json` 1,363 مفتاحاً · `en.json` 1,363 مفتاحاً |
| `npm.cmd run check:docs` | ✓ 18/18 فحصاً (نسخة `4.6.1` · `versionCode 34`) |
| `npm.cmd run check:headers` | ✓ 383 مصدراً |
| `git diff --exit-code main -- src/lib/crypt.ts src/lib/pin-crypto.ts src/db/sqlite-crypto.ts` | ✓ صفر فرق |

**القياس الوحيد المتوفر للأداء (داخل الاختبار، fake-sqlite/Node، ليس جهازاً):**

| البند | القيمة |
|---|---|
| حجم الدفتر | 2,000 حركة بعد الترحيل |
| عمليات الحفظ المقاسة | 30 تكراراً (منها تقسيمات) |
| p50 | 8.4 ms |
| p95 | 13.3 ms |
| أقصى كتابات SQLite لدفعة واحدة | 5 صفوف |
| زمن الترحيل | 4 دفعات لـ2,000 حركة (500 لكل دفعة) |

أمر إعادة القياس:

```powershell
$env:LIVE_LEDGER_PERF_REPORT='1'
npx.cmd jest src/db/__tests__/v460-live-ledger-perf.test.ts --runInBand
```

**معاينة `Expo Web` الحية (تحقق إضافي في هذه الجولة):** شُغّل `expo start --web --port 8089` واختُبر عبر Playwright من شاشة الترحيب إلى الرئيسية، ثم تبديل التبويبات، ثم التحويل إلى العربية والوضع الداكن. النتيجة: **0 أخطاء** و**0 تحذيرات Reanimated**؛ بقيت 3 تحذيرات منصّية غير ذات صلة (تحذيرا `expo-file-system` على الويب وتحذير `expo-notifications`). فحص DOM لبطاقة الرئيسية أعاد: `backgroundColor: rgb(8, 51, 39)` و`borderRadius: 20px` و`overflow: hidden` و`borderColor: rgba(52, 211, 153, 0.35)` و`boxShadow: rgba(52, 211, 153, 0.22) 0px 0px 18px 0px`، وجميع أبنائها بخلفية شفافة وبلا `background-image`؛ وظهرت عقدة الرقم المعزولة ثم NBSP ثم الرمز المعزول (`⁦0⁩` · `⁦ل.س⁩`). هذه معاينة ويب وليست بديلاً عن قياس جهاز فعلي عند 50,000 حركة.

## 5. ما لم يُقَس — بوابة المالك المعلّقة

هذه البنود من `docs/10-motion-performance-v4.6.0.md` §1 و§5.5 و§9 و§12 ولم تُنفَّذ في هذه الجولة المحلية:

- بناء `Release APK` سحابياً وتثبيته على الهاتف و`Redmi Pad 2` بالعربية والإنجليزية وفي المظهرين، بمقاسي `1280×800` و`800×1280` للوحي.
- مصفوفة الأحجام 19,999 / 20,000 / 20,001 / 50,000 / 100,000 حركة على جهاز، و p95 الحقيقي للحفظ الصفّي (< 500ms عند 50k)، وأول صفحة بعد فتح القفل (< 2s)، والصفحة التالية (< 300ms).
- اختبارات `adb shell am kill` أثناء الحفظ والترحيل، امتلاء التخزين الحقيقي، رفض إذن المجلد، تلف أحدث لقطة، تبديل المساحة أثناء الكتابة على جهاز.
- دورة النسخ الاحتياطي `.mfz` ذهاباً وإياباً بين `4.6.1` و`4.5.1` على جهاز فعلي (اختُبرت الصيغة محلياً فقط).
- قياس الإطارات (> 32ms)، ذروة الذاكرة وحجم القرص في تقرير الجهاز؛ ومعاينة المالك البصرية النهائية للشاشات الحية.
- أي نشر أو رفع للحزمة: `app.json` صار `4.6.1` و`versionCode 34`، ولم تُنشر أي حزمة بناء.

## 6. ملفات M4 الرئيسية

- `src/components/JadeMotion.tsx` · `src/components/NavCapsule.tsx` · `src/components/RoyalBalanceCard.tsx` · `src/components/ui.tsx` · `src/lib/money.ts`
- `src/lib/__tests__/v460-m4-final-polish.test.ts` · `src/lib/__tests__/v4a1-palette-money-spacing.test.ts` · `src/lib/__tests__/v4a4-design-contract.test.ts` · `src/core/__tests__/ws-b-extraction-rules.test.ts`
- `app.json` · `package.json` · `package-lock.json` · `CHANGELOG.md` · `README.md` · `AGENTS.md` · `PROJECT_HANDOVER.md` · `PRIVACY_POLICY.md` · `SECURITY.md` · `REPORT.md`
- `docs/01-architecture.md` · `docs/01-workplan.md` · `docs/02-progress-log.md` · `docs/03-decisions.md` · `docs/04-file-map.md` · `docs/08-sqlite-architecture.md` · `docs/index.html` · `docs/demo.html` · `scripts/verify-docs-sync.cjs`
