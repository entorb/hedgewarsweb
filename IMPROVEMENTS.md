# Ideas for improvements of the web version compared to the original

All ideas are view/input only: engine commands (`ammomenu`, `setweap`, `put`, `slot`,
`timer`) and the server protocol stay unchanged. Done items move to
[DONE-IMPROVEMENTS.md](DONE-IMPROVEMENTS.md) (one line: delta vs original + file).
Session details at the end; sessions run one after another (shared `Game.ts`/`Hud.ts`).
Blocked/not completed tasks stay here.

Decisions: no key rebinding at all (global and per-team `Team.binds` removed), fixed
default keys shown read-only; Quick game = last remembered setup with a new seed.
Dropped: reduced camera shake (neither 1.0.3 nor the port shakes the camera).

## Session details

Worked through directly in one session, parallel to the Phase 8 session (no shared PROMPTS.md/PLAN.md edits; overlap: PLAN.md [8i] "ammo menu tooltip" and "pinch zoom" are done here). Checks: own test files only, no full suite while Phase 8 runs.
