# Scripts (`scripts/`)

- Generate tables from Pascal/Qt source, never type them out: `gen_engine_tables.mjs` (enums `uTypes.pas`, sin table, fixed consts; runs `biome check --write`), `gen_ammoz.mjs` (`Ammoz` from `uVariables.pas`), `gen_templates.mjs` (`uLandTemplates.pas`), `gen_sprites.mjs` (`uVariables.pas`/`uSound.pas`; count check fails on parse drift), `gen_frontend_tables.mjs` (QTfrontend presets, credits).
- New generator: `scripts/gen_*.mjs`, import `root`, `readOriginal`, `writeFormatted` from `lib.mjs` (copied boilerplate = Sonar duplication), add output to `sonar.cpd.exclusions` in `.sonarcloud.properties`.
- UI review: `gen_screen_exports.mjs` (PNG + text snapshot per screen, desktop + mobile; needs dev server).
- Parse Pascal line by line with `split`/`indexOf`.
- `parity_symbols.mjs [--merge|--report]`: which 1.0.3 engine symbols lack a pendant in `src/` (summary: DONE.md §12, open items: PLAN.md). Hand verdicts live in `parity_verdicts.tsv` (`Unit.Name<TAB>ported|na|missing<TAB>evidence`); no args lists only unclassified ones.
- `sr_accept.mjs [desktop|touch]`: UI acceptance (weapon menu keys, pause timer freeze, controls tabs, touch pads, pinch clamp, UI scale); needs dev server on :5173, exit 1 on FAIL/page error, screenshots `tmp/sr_*.png`.
