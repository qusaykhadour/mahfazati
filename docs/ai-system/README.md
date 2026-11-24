# AI System Prompts — Expo / TypeScript Edition

هذه هي النسخة الرسمية من «الدستور الهندسي» لمشروع محفظتي، مُكيَّفة بتاريخ 2026-11-24
من نظام Kotlin/Compose الأصلي إلى الحزمة الفعلية للمشروع:
**Expo SDK 58 + React Native + Expo Router + TypeScript (Jest للاختبارات).**

## الترتيب الزمني للاستخدام
| الملف | متى يُستخدم |
|---|---|
| `00_SESSION_BOOTSTRAP.md` | بداية كل جلسة (قراءة الحالة من الملفات) |
| `01_PHASE_0_SCAFFOLDING.md` | مشروع جديد / Intake + تجميد المعمارية |
| `02_EXECUTION_LOOP.md` | تنفيذ كل مهمة (vertical slice) |
| `03_PRE_RELEASE_AUDIT.md` | تدقيق أمني قبل كل إصدار (جلسة جديدة) |
| `04_RELEASE_GATE.md` | بوابة الإصدار النهائي |
| `AGENTS.md` | الدستور — يُقرأ أولاً ويُلتزم به دائماً |
| `DAILY_SYSTEM_PROMPT.md` | تذكير يومي يُلصق في بداية الجلسة |
| `HOW_TO_USE_AR.md` | دليل الاستخدام بلغة مبسطة لغير المبرمج |
| `IDE_POINTER_TEMPLATE.md` | قالب الإشارة لملفات المشروع داخل IDE |
| `README.md` | هذا الدليل |

## أهم الاختلافات عن النسخة الأصلية (Kotlin/Compose → Expo/TS)
- `./gradlew test lint` → `npx tsc --noEmit && npm test` (و`npx expo prebuild` + Gradle فقط لبناء الـ APK).
- Room/Hilt/Compose → AsyncStorage + `src/lib/store.tsx` + شاشات Expo Router في `src/app/`.
- `libs.versions.toml` → `package.json` + `app.json` (التثبيت دائماً عبر `npx expo install`).
- مجلدات `android/` و`ios/` مولَّدة (CNG) ولا تُعدَّل يدوياً ولا تُرفع للمستودع.
