# Session Bootstrap (Mandatory Reading Order)

Before reading any source code or editing any file, read ONLY these root files in exact order:
1. `AGENTS.md` (strict rules, tech stack, communication rules)
2. `PROJECT_BRIEF.md` (approved project scope — if it exists)
3. `STATE.md` (progress, decisions, versions lock, SDK/Data Safety log)
4. `PROJECT_MAP.md` (exact folder/file locations)
5. `SPEC.md` (locked architecture, flows, DB schema)
6. `TASKS.md` (task checklist)

## Strict Constraints
- New-project exception: if `STATE.md` / `SPEC.md` / `TASKS.md` / `PROJECT_MAP.md` do not exist yet, skip this bootstrap and execute `01_PHASE_0_SCAFFOLDING.md` instead (Intake Mode first if inputs are empty). Never fabricate their contents.
- Do NOT scan or read `app/src/` source files yet.
- Do NOT generate or modify any code yet.
- Rely only on these files, never on session memory.

## Required Output (Arabic Only — Max 5 Lines)
0. قدراتك الحالية: قراءة ملفات / كتابة ملفات / تنفيذ أوامر (نعم/لا).
1. آخر مهمة مكتملة (من `STATE.md`).
2. المهمة التالية المطلوبة بالضبط (أول عنصر غير مكتمل في `TASKS.md`).
3. الملفات المحددة التي ستحتاج قراءتها أو إنشاءها لهذه المهمة فقط (بناءً على `PROJECT_MAP.md`).
4. أي بند `UNVERIFIED` مفتوح في `STATE.md` (إن وجد).

Stop and await my confirmation. After confirmation, execute `02_EXECUTION_LOOP.md` for the confirmed task only.