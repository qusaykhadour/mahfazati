Read `AGENTS.md`, `SPEC.md`, `STATE.md`, and `TASKS.md`.
Execute ONE vertical slice: the first unchecked task in `TASKS.md` by default. A named task ([رقم/اسم المهمة]) overrides the default ONLY on explicit user instruction.

## Execution Checklist
1. Read ONLY this slice's files (per `PROJECT_MAP.md`) + their direct imports. No full-repo scans.
2. Restate the task's Acceptance Criteria in one line, then implement completely (NEW files = full content; EXISTING files = surgical edits; no `// TODO` or `// ...`).
3. Write mandatory Unit Tests (Jest) covering `Success`, `Empty`, and `Error` cases for pure logic (`src/lib/*`: money math, selectors, crypto format). For UI slices, verify Arabic locale + RTL and dark mode (Maestro flow in `maestro/` or a manual device check, logged in the progress log).
4. Output exact verification commands (`npx tsc --noEmit && npm test`) and state clearly whether you executed them or the human/CI must run them. Device/emulator checks run locally or in the pre-release gate — never claim they ran in CI if they did not.
5. Done Gate: keep the task `[ ]` until verification output is confirmed green. On failure apply the `AGENTS.md` Failure Protocol (max 2 attempts, then STOP + 1 question; propose revert if patches stack).
6. Only after green verification: update `PROJECT_MAP.md` (new files), `STATE.md` (progress, new SDKs/permissions, closed `UNVERIFIED` items), and mark the task `[x]` in `TASKS.md`.
7. If `STATE.md` exceeds ~60 lines, move older decisions to `DECISIONS_ARCHIVE.md` (keep the last 5).
8. One slice = one commit: `feat(scope): short description` (or `fix(scope): ...`). Never commit keystores or `local.properties`.