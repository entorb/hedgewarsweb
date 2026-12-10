# Frontend data (`src/data/`)

- Qt sources (no re-research): schemes `QTfrontend/model/gameSchemeModel.cpp`; weapon sets `weapons.h` + `hwconsts.cpp.in` `cDefaultAmmos`; team colors `hwconsts.h` (last `#define HW_TEAMCOLOR_ARRAY`); engine config `ui/widget/gamecfgwidget.cpp` `getFullConfig`, `game.cpp` `commonConfig`, `team.cpp` `teamGameConfig`; random names `util/namegen.cpp`; credits `res/credits.csv`.
- `presets.ts`, `credits.ts` are generated (`scripts/gen_frontend_tables.mjs`): don't hand-edit; shared types go in `rules.ts`.
- Weapon set string = 4 parts × 59 digits, digit i = ammo type i+1 (`rules.ts`).
- `teams.ts` and `gameConfig.ts` must not import `virtual:hw-data` (vitest can't load it).
