# UI (`src/ui/`)

Playwright recipes: `src/render/AGENTS.md` "Browser checks". HUD scale and team color rules: same file.

## Basics

- Build DOM with `dom.ts` `el()`, no `innerHTML` (team/hog names are user input).
- Menu data (hats, graves, forts, flags, voices, themes, names) comes from `virtual:hw-data` (`vite.config.ts` `dataIndex`, types `src/hw-data.d.ts`). Not loadable in vitest: keep testable logic out of importing modules.
- Setup refers to teams by name: rename via `renameTeam`. Schemes/weapon sets: `state.schemes`/`state.weaponSets` (cloned from presets, persisted); `prefs.scheme`/`prefs.weapons` hold the chosen name, so renames must update prefs.
- Keys: `defaultBinds` < `settings.binds` < `Team.binds` (`effectiveBinds`, resolved per current team in `Game.setupInput`); editor `bindsEditor.ts` (settings + team editor); reference list `controlTabs(binds)`. Weapon slots F1-F10, digits are timers. Keypad 8/4/6/2 or pad right stick move target cursor (while choosing) else camera; P / pad RT = put.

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
