# UI (`src/ui/`)

Playwright recipes: `src/render/AGENTS.md` "Browser checks". HUD scale and team color rules: same file.

## Basics

- Any UI behavior that differs from the Qt frontend (added screens, changed flow, dropped options): one line in `DONE-IMPROVEMENTS.md` (delta vs original + file), and fix lines that the change makes stale.
- Build DOM with `dom.ts` `el()`, no `innerHTML` (team/hog names are user input).
- Menu data (hats, graves, forts, flags, voices, themes, names) comes from `virtual:hw-data` (`vite.config.ts` `dataIndex`, types `src/hw-data.d.ts`). Not loadable in vitest: keep testable logic out of importing modules.
- Setup refers to teams by name: rename via `renameTeam`. Schemes/weapon sets: `state.schemes`/`state.weaponSets` (cloned from presets, persisted); `prefs.scheme`/`prefs.weapons` hold the chosen name, so renames must update prefs.
- Keys: `defaultBinds` < `settings.binds` < `Team.binds` (`effectiveBinds`, resolved per current team in `Game.setupInput`); editor `bindsEditor.ts` (settings + team editor); reference list `controlTabs(binds)`. Weapon slots F1-F10, digits are timers. Keypad 8/4/6/2 or pad right stick move target cursor (while choosing) else camera; P / pad RT = put.

## Language (EN + DE)

- Web strings: `i18n("English text", …args)` (`data/i18n.ts`), German in `data/de.ts`; engine names/goals/event texts come from `Locale/<lang>.txt`. `i18n.test.ts` finds missing literals only: strings passed via a table (`i18n(label)`) need their `de.ts` entry by hand.
- Language is fixed at module load (localStorage `hw-lang`), switching reloads the page: module-level `i18n()` is fine. `padNav` matches translated button labels.

## Layout

- `#ui` is a one-cell grid, `.menu`s stack. Fieldsets need `min-width: 0`, `.menu` `max-width: 100%`, or phones overflow.
- UI scale (`settings.uiScale`): `#ui` is `100%/scale` sized + `transform: scale` (not `zoom`).
- Debug layout by measuring (`getBoundingClientRect`, `scrollWidth > clientWidth`), one final screenshot per screen. "Back" button: `getByRole("button", {name:"Back", exact:true})`.

## Overlays over the running game

- `append` to `#ui`; `show()`/`clearUi()` wipe touch/HUD buttons (`touchControls.ts` lives there too).
- Block game keys with a `globalThis` capture listener + `stopImmediatePropagation`, key-ups too; dispatch `blur` first to release held keys. This also starves the overlay's own elements: handle their keys inside the blocker. Test with real `page.keyboard`.
- Escape handlers ignore `e.repeat`. Pause blocker returns early while controls is open (else Esc closes both). Overlay-from-overlay restores focus to its opener.
- `Game.update` skips ticks while `isPauseOpen() || isControlsOpen()`; HUD/touch presses are gated the same way (`Game.ts` `hudEmit`, releases pass).
- Listeners on `this.scale`/`this.game` need `off` on scene `shutdown` (Boot restarts per game).

## Gamepad

- `padNav.ts` runs only while `#ui .menu` exists; B finds buttons by label: Back/Close/Resume/Back to menu.
- In game, `createGamepad` is `muted` while overlays are open (releases only) and one extra frame after (`wasPaused`), else the closing press reaches the hog.

## New game wizard

- `teamsStep.ts` (step 1) → `setup.ts` `showMapStep`/`showRulesStep`, frame `showWizard` (`.wizard` is a size container: narrow rules use `@container`, not `@media`). Hog limit is only checked on the map step (teams step passes `maxHogs` 0).
- Steppers use `aria-disabled`, not `disabled` (a disabled button drops focus); team list redraws via `refocusing` to keep the focused control. `show()` focuses the first enabled `.primary`.
- `show()` redraws of the same screen (same `aria-label`) keep focus on the control at the same index; all code focus goes through `quietFocus` (`menuAudio.ts`), else the focus step sound plays twice per click.
- Back goes into `actionBar(...)` (last child of the `.menu`: its negative margins assume that).
- `.icon` is an empty `<i>` with a background: needs `display: inline-block` outside flex rows. Sprite-strip icons (graves) show the next frame in any padding: frame them with `outline`.
- Layout check: `tmp/wiz.mjs <url> [shots]` (EN+DE, 5 viewports, overflow/44 px/action-bar asserts).
- Map chooser example images for generated kinds: `public/map-examples/*.png`, regenerate with `GEN_MAP_EXAMPLES=sheet|final pnpm exec vitest run src/ui/mapExamples.gen.test.ts` (pick seeds in `PICK`).
