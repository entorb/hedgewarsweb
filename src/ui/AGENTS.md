# UI (`src/ui/`)

Playwright recipes: `src/render/AGENTS.md` "Browser checks". HUD scale and team color rules: same file.

## Basics

- Any UI behavior that differs from the Qt frontend (added screens, changed flow, dropped options): one line in `DONE-IMPROVEMENTS.md` (delta vs original + file), and fix lines that the change makes stale.
- Build DOM with `dom.ts` `el()`, no `innerHTML` (team/hog names are user input).
- Menu data (hats, graves, forts, flags, voices, themes, names) comes from `virtual:hw-data` (`vite.config.ts` `dataIndex`, types `src/hw-data.d.ts`). Not loadable in vitest: keep testable logic out of importing modules.
- Never redraw a screen from a text field's `input` event (cursor jumps to the start): commit on `change` and patch the DOM in place.
- Setup refers to teams by name: rename via `renameTeam`. Schemes/weapon sets: `state.schemes`/`state.weaponSets` (cloned from presets, persisted); `prefs.scheme`/`prefs.weapons` hold the chosen name, so renames must update prefs.
- Keys: `defaultBinds` < `settings.binds` (`effectiveBinds`); editor `bindsEditor.ts` (Settings only); reference list `controlTabs(binds)`. Weapon slots F1-F10, digits are timers. Keypad 8/4/6/2 or pad right stick move target cursor (while choosing) else camera; P / pad A (while choosing) = put.

## Language (EN + DE)

- Web strings: `i18n("English text", …args)` (`data/i18n.ts`), other languages in `data/lang/<code>.ts` (`ui`, index-aligned `tips`, team `names`; loaded lazily by `main.ts` before `app.ts`, never import them elsewhere); engine names/goals/event texts come from `Locale/<lang>.txt`. `i18n.test.ts` finds missing literals only: strings passed via a table (`i18n(label)`) need their `lang/de.ts` entry by hand.
- Language is fixed at module load (localStorage `hw-lang`), switching reloads the page: module-level `i18n()` is fine. `padNav` matches translated button labels.

## Layout

- Enter in an input whose handler swaps screens also clicks the next screen's focused button: `preventDefault` in the keydown handler. `role="listitem"` on a `<button>` hides it from `getByRole("button")`.
- `#ui` is a one-cell grid, `.menu`s stack. Fieldsets need `min-width: 0`, `.menu` `max-width: 100%`, or phones overflow.
- Touch pads sit in corner grids (`.pad-move/.pad-aim/.pad-tools`), so wider labels (German) never overlap. The fuse timer is one `.touch-t` button (shown under `.timerable`) with a `#ui.timer-open` −/+ popup.
- `.touch` buttons are `min-width/height: 56px` plus label text: a canvas HUD element placed
  next to one must measure the box, not assume 56 (`teamBarsLayout.ts`).
- UI scale (`settings.uiScale`): `#ui` is `100%/scale` sized + `transform: scale` (not `zoom`).
- Debug layout by measuring (`getBoundingClientRect`, `scrollWidth > clientWidth`), one final screenshot per screen. "Back" button: `getByRole("button", {name:"Back", exact:true})`.

## Overlays over the running game

- `append` to `#ui`; `show()`/`clearUi()` wipe touch/HUD buttons (`touchControls.ts` lives there too).
- Block game keys with a `globalThis` capture listener + `stopImmediatePropagation`, key-ups too; dispatch `blur` first to release held keys. This also starves the overlay's own elements: handle their keys inside the blocker. Test with real `page.keyboard`.
- Escape handlers ignore `e.repeat`. Pause blocker returns early while controls is open (else Esc closes both). Overlay-from-overlay restores focus to its opener.
- Never use native `confirm()`/`alert()`: they are invisible in browser fullscreen. Use
  `dialog.ts` `openConfirm`/`openAlert` (keys blocked in capture, Esc/pad B cancels, Tab trap,
  focus returns to the opener). Redraw (`show()`) before opening one: `show()` wipes `#ui`.
- `Game.update` skips ticks while `overlays.pause || overlays.controls` (`data/overlays.ts`); HUD/touch presses are gated the same way (`Game.ts` `hudEmit`, releases pass).
- Listeners on `this.scale`/`this.game` need `off` on scene `shutdown` (Boot restarts per game).

## Gamepad

- All pads are one input: `padsHeld()` unions every connected pad (per-pad edges send a release while another pad still holds).
- `padNav.ts` runs only while `#ui .menu` exists; B finds buttons by label: Back/Close/Resume/Cancel/Back to menu/OK.
- D-pad always moves focus (only range sliders take left/right). A/X on a `<select>` opens it as an inline list (`size`, `.pad-open`; the native popup ignores pads): up/down pick, A/X commit (`change`), B reverts.
- `padNav` geometry is in the menu's scroll coordinates: the sticky `.actions` bar counts at the menu end (else it catches up/down and covered items are unreachable), items clipped by a nested scroll box are candidates only from inside it, sideways overlap = no offset. New screen with columns/grids: check reachability with a fake `navigator.getGamepads` (addInitScript) pressing d-pad buttons 12-15 from every focusable (BFS).
- In game, `createGamepad` is `muted` while overlays are open (releases only) and one extra frame after (`wasPaused`), else the closing press reaches the hog.

## New game wizard

- `teamsStep.ts` (step 1) → `setup.ts` `showMapStep`/`showRulesStep`, frame `showWizard` (`.wizard` is a size container: narrow rules use `@container`, not `@media`). Hog limit is only checked on the map step (teams step passes `maxHogs` 0).
- Steppers use `aria-disabled`, not `disabled` (a disabled button drops focus); team list redraws via `refocusing` to keep the focused control. `show()` focuses the first enabled `.primary`.
- `show()` redraws of the same screen (same `aria-label`) keep focus on the control at the same index; all code focus goes through `quietFocus` (`menuAudio.ts`), else the focus step sound plays twice per click.
- Back goes into `actionBar(...)` (last child of the `.menu`: its negative margins assume that).
- `.icon` is an empty `<i>` with a background: needs `display: inline-block` outside flex rows. Sprite-strip icons (graves) show the next frame in any padding: frame them with `outline`.
- Map chooser example images for generated kinds: `public/map-examples/*.png`, regenerate with `GEN_MAP_EXAMPLES=sheet|final pnpm exec vitest run src/ui/__tests__/mapExamples.gen.test.ts` (pick seeds in `PICK`).
- Phones: `#ui` padding and `.touch` inset use `--safe` (safe-area insets / ui-scale; status bar and notch take no taps). Touch weapon menu margins: `ammoMenu.ts` `margins`, buttons hidden by `.ammo-open`. Mobile probe: Playwright `hasTouch/isMobile` 390x844 → `setViewportSize(844x390)`; headless shell path `/opt/ms-playwright/chromium_headless_shell-*/…` (`executablePath`, bundled version may be missing).

## Startup / lazy game chunk (R9)

- `app.ts` shows the menu without Phaser; `scenes/gameChunk.ts` (Phaser.Game, Boot/Game/Hud, `__game` in dev) loads at idle after the menu or on the first start. Boot's first `create` only resolves `booted`; later Boot starts (return from a game) reopen the menu.
- Menu code must not statically import engine/render beyond the `menuEngine` list in `vite.config.ts` (types, consts, fixed, sinTable, land/land): anything else in the `game` group makes the startup chunk import the whole game chunk. Need more engine → `await import(...)` (see `mapPreview.genPreview`, `setup.ts openWeaponEditor`). Check: `pnpm build && node tmp/r9_startup.mjs` (~47 kB gzip, no `game-`/`phaser-`).
- The FS is case-insensitive: a new `scenes/game.ts` overwrites `scenes/Game.ts`. Never create names differing only in case.
- Locale texts: `data/locale.ts loadLocale()` (fetched once by app.ts; `tr()` users on the menu path await it).
- iOS Safari does not focus tapped buttons, and focusing a `<select>` from a tap opens its picker: `show()` keeps no focus on a redraw with nothing focused and, on touch, never auto-focuses a select/input. Reproduce in Chromium with JS `el.click()` (no focus) instead of `page.click()`.
- iOS standalone landscape (black-translucent, viewport-fit=cover) can lay out fixed `#app` taller than the visible area: canvas bottom (team bars) off-screen. `app.ts fitAppToViewport` caps `#app` to `visualViewport.height`; Chromium emulation never shows it (no browser bars), check missing bottom HUD in user screenshots.
