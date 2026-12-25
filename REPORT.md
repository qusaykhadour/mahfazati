# Mahfazati v4.6.5 (`versionCode 38`) — تقرير الإغلاق المحلي: المرحلة البصرية الأولى ومزامنة الوثائق

> تاريخ التقرير: 2026-12-25 · الحالة: **مرشّح إصدار** (`4.6.5` / `versionCode 38`) · الإصدار السابق المنشور على الفرع الرئيسي: `v4.6.4` (`versionCode 37`).
> أُغلق في `v4.6.5`: المرحلة البصرية الأولى المعتمدة من المالك — شعار البداية `WalletMark` في `SplashIntro` وحده، ورسومات الفراغ `EmptyStateArt` في الحركات والديون والادخار والتقارير عبر خاصية `art` الاختيارية في `Empty`، مع رموز `motion.art` الإضافية. أذن المالك الصريح بالإيداع والدفع والوسم بعد اجتياز البوابات الست؛ لم يُنفَّذ بناء محلي (`gradlew` / `expo prebuild`)، ولم يُلمس `signing/` أو `_backup_local/` أو الملفات المجمّدة الثلاثة.
> كل ما ورد تحت «قياس» هو قياس داخل بيئة الاختبار (Jest / fake-sqlite على Windows) ما لم يُذكر خلاف ذلك؛ لا توجد بعد نتائج على هاتف أو لوحي حقيقي.

## 0. تحديث v4.6.5 — المرحلة البصرية الأولى ومزامنة الوثائق (2026-12-25)

- **الإصدار:** `4.6.5` و`versionCode 38` وتاريخ `2026-12-25` في `app.json` و`package.json` و`package-lock.json` والوثائق وصفحتَي الموقع والرسومات المرجعية.
- **شعار البداية:** `WalletMark` في `SplashIntro` — هندسة محفظة خطّية (الجسم والبطاقة والإبزيم) ونقطة ذهبية بنابض البيت وتوهّج زمردي من `motion.emeraldGlow`، بدل أيقونة الدرع. أيقونة المشغّل و`BrandLogo` لم تتغيّرا.
- **رسومات الفراغ:** `EmptyStateArt` في الحركات والديون والادخار والتقارير عبر خاصية `art` الاختيارية في `Empty` وبمقاس 96، برسومات خطّية بلا أرقام، مع إبقاء الشكل القديم لكل نداء بلا الخاصية.
- **رموز الحركة:** كتلة `motion.art` إضافية فقط في `design-tokens.ts`، وكل الألوان من رموز التصميم، واحترام تقليل الحركة وقاعدة إخفاء المبالغ. لا تبعيات ولا مفاتيح ترجمة جديدة.
- **الاختبارات:** 6 اختبارات جديدة في `visual-identity-phase1.test.tsx`؛ الإجمالي **1,969 اختباراً ناجحاً عبر 132 مجموعة، 0 متخطّاة**.
- **البوابات:** `tsc --noEmit` ✓ · `lint` ✓ · `test` ✓ · `check:i18n` ✓ · `check:docs` ✓ · `check:headers` ✓ · `git diff` للملفات المجمّدة و`signing/` و`_backup_local/` = فارغ ✓.
- **ملاحظة تشغيل:** التشغيل الأول الكامل لـ`npm test` واجه تجاوز مهلة 5000ms في اختبار قديم واحد (`v440-payment-integrity`) تحت الحمل المتوازي؛ نجحت المجموعة وحدها (8/8) ثم نجح التشغيل الكامل: 132/132 مجموعة و1,969/1,969 اختباراً، 0 متخطّاة. لم يُعدّل أي اختبار قديم.
- **المعلّق:** بوابة الجهاز الحقيقي وبناء `Release APK` السحابي كما هي.

## 1. الخلاصة التنفيذية

- **الإصدار الرسمي:** `4.6.5` و`versionCode 38` في `app.json` و`package.json` و`package-lock.json`، مع تحديث المراجع المتزامنة في الوثائق وصفحتَي الموقع والرسومات.
- **الاختبارات المحلية:** **1,969 اختباراً ناجحاً عبر 132 مجموعة، 0 متخطّاة** (أُضيفت 6 حالات اختبار للمرحلة البصرية الأولى).
- **البوابات:** `tsc --noEmit` ✓ · `lint` ✓ · `test` ✓ · `check:i18n` ✓ (1,394 مفتاحاً لكل لغة) · `check:docs` ✓ (18/18) · `check:headers` ✓ (394 مصدراً) · `git diff` للملفات المجمّدة الثلاثة ✓ (صفر فرق).
- **الأداء المتوفر (داخل الاختبار فقط):** حفظ صفّي على 2,000 حركة بعد الترحيل، 30 تكراراً: `p50 = 8.4 ms` و`p95 = 13.3 ms`. ليس هذا قياس جهاز ولا قياس 50,000 حركة.
- **الملفات المجمّدة:** `src/lib/crypt.ts` · `src/lib/pin-crypto.ts` · `src/db/sqlite-crypto.ts` — بلا أي تعديل.
- **المعلّق:** بوابة الجهاز الحقيقي وبناء `Release APK` السحابي وتجربة الهاتف و`Redmi Pad 2` (1280×800 و800×1280) بالعربية والإنجليزية وفي المظهرين؛ انظر §5.

## 1.1 سجل تحديث v4.6.4 — ثبات الاختبارات وبوابات الجودة (تاريخي، 2026-12-25)

- **الإصدار:** `4.6.4` و`versionCode 37` وتاريخ `2026-12-25` في `app.json` و`package.json` و`package-lock.json` والوثائق وصفحتَي الموقع.
- **الدفعة الثالثة (مُتحقَّق منها):** تمرير `Easing.out(Easing.cubic)` لكل `withTiming` في `KeyboardAwareModal` و`AppModal` و`FloatingAddButton` و`LockGate` و`ResponsiveNavigation` و`TabBar`، وحماية إغلاق السحب بـ`finished === true`، وحسم `useMotionReady` قبل حركات الدخول، و`cancelAnimation` عند التفكيك. أُصلحت اختبارات `v460-motion-ui` و`v461-motion-physics` بتركيب العناصر بعد `useMotionReady`.
- **الدفعة الرابعة:** مهلة 20 ثانية وتنظيف مؤقّتات في `v460-live-ledger-haptic` و`v460-undo-atomic`؛ `lint` و`check:headers` في CI؛ تحديث تعليقات `design-tokens` (Ink & Jade ونسب التباين المقاسة) و`LockGate` و`legacy`؛ ربط `SplashIntro` بـ`useReducedMotionSetting`/`useMotionReady` وتدرّج `jadeSurfaces.dark.hero`؛ وإضافة مفتاح GTS Root R4 الاحتياطي إلى `withRatePins` مع خطة التدوير (بدون إزالة أو إضعاف المفاتيح الثلاثة الصارمة).
- **الاختبارات:** **1,963 اختباراً ناجحاً عبر 131 مجموعة، 0 متخطّاة** (الدفعات الثلاث أضافت 13 اختباراً: 5+4+4).
- **البوابات:** `tsc --noEmit` ✓ · `lint` ✓ · `test -- --runInBand` ✓ · `test` بالتوازي ✓ · `check:i18n` ✓ · `check:docs` ✓ · `check:headers` ✓ · `git diff` للملفات المجمّدة و`signing/` و`_backup_local/` = فارغ ✓.
- **المعلّق:** بوابة الجهاز الحقيقي وبناء `Release APK` السحابي كما هي.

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

> تفاصيل المراحل السابقة وتحديثات الانتقالات محفوظة في `CHANGELOG.md` و`docs/02-progress-log.md` و`docs/03-decisions.md`.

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
| `npm.cmd test -- --runInBand` | ✓ **132/132 مجموعة** · **1,969/1,969 اختباراً** · **0 متخطّاة** |
| `npm.cmd run check:i18n` | ✓ `ar.json` 1,394 مفتاحاً · `en.json` 1,394 مفتاحاً |
| `npm.cmd run check:docs` | ✓ 18/18 فحصاً (نسخة `4.6.5` · `versionCode 38`) |
| `npm.cmd run check:headers` | ✓ 394 مصدراً |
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

هذه البنود من `docs/10-motion-performance.md` §1 و§5.5 و§9 و§12 ولم تُنفَّذ في هذه الجولة المحلية:

- بناء `Release APK` سحابياً وتثبيته على الهاتف و`Redmi Pad 2` بالعربية والإنجليزية وفي المظهرين، بمقاسي `1280×800` و`800×1280` للوحي.
- مصفوفة الأحجام 19,999 / 20,000 / 20,001 / 50,000 / 100,000 حركة على جهاز، و p95 الحقيقي للحفظ الصفّي (< 500ms عند 50k)، وأول صفحة بعد فتح القفل (< 2s)، والصفحة التالية (< 300ms).
- اختبارات `adb shell am kill` أثناء الحفظ والترحيل، امتلاء التخزين الحقيقي، رفض إذن المجلد، تلف أحدث لقطة، تبديل المساحة أثناء الكتابة على جهاز.
- دورة النسخ الاحتياطي `.mfz` ذهاباً وإياباً بين الإصدار السابق و`4.5.1` على جهاز فعلي (اختُبرت الصيغة محلياً فقط).
- قياس الإطارات (> 32ms)، ذروة الذاكرة وحجم القرص في تقرير الجهاز؛ ومعاينة المالك البصرية النهائية للشاشات الحية.
- أي نشر أو رفع للحزمة: `app.json` صار `4.6.5` و`versionCode 38`، ولم تُنشر أي حزمة بناء.

## 6. ملفات M4 الرئيسية

- `src/components/JadeMotion.tsx` · `src/components/NavCapsule.tsx` · `src/components/RoyalBalanceCard.tsx` · `src/components/ui.tsx` · `src/lib/money.ts`
- `src/lib/__tests__/v460-m4-final-polish.test.ts` · `src/lib/__tests__/v4a1-palette-money-spacing.test.ts` · `src/lib/__tests__/v4a4-design-contract.test.ts` · `src/core/__tests__/ws-b-extraction-rules.test.ts`
- `app.json` · `package.json` · `package-lock.json` · `CHANGELOG.md` · `README.md` · `AGENTS.md` · `PROJECT_HANDOVER.md` · `PRIVACY_POLICY.md` · `SECURITY.md` · `REPORT.md`
- `docs/01-architecture.md` · `docs/01-workplan.md` · `docs/02-progress-log.md` · `docs/03-decisions.md` · `docs/04-file-map.md` · `docs/08-sqlite-architecture.md` · `docs/index.html` · `docs/demo.html` · `scripts/verify-docs-sync.cjs`
- **دفعات v4.6.4:** `src/components/{KeyboardAwareModal,AppModal,FloatingAddButton,LockGate,ResponsiveNavigation,TabBar,JadeMotion,SplashIntro}.tsx` · `src/theme/design-tokens.ts` · `src/core/adapters/legacy.ts` · `plugins/withRatePins.js` · `.github/workflows/ci.yml` · `src/lib/__tests__/v463-batch{1-integrity,2-ui,3-motion}*` · `v460-motion-ui.test.tsx` · `v461-motion-physics.test.tsx` · `v460-live-ledger-haptic.test.tsx` · `v460-undo-atomic.test.tsx`
