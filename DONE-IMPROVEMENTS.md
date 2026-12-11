# Done improvements of the web version compared to the original

One line per change: what differs from Hedgewars 1.0.3, where it lives.

## Controls

- Right Shift opens the weapon menu (`src/input/actions.ts` `defaultBinds`); original
  `binds.cpp` binds `ammomenu` to the right mouse button only.
- Target cursor keys also scroll the camera outside target selection (follow-camera pauses 1.5 s); `put` key P / pad RT, right stick = cursor; screen-edge scroll (24 px) while choosing a target, mouse and keyboard (`src/input/cursor.ts`, `Game.ts`); original binds cursor keys to Numpad only and uses relative mouse mode.
- Zoom reset also on V (original: middle mouse only) (`src/input/actions.ts`).
- Open weapon menu takes arrow key-downs (highlight), Enter/Space select, Esc/Right Shift
  close; original is mouse-only (`src/render/ammoMenu.ts` `stepHighlight`,
  `src/render/scenes/Game.ts` `menuKey`).
- Weapon tooltip (port of `uStore.pas` `RenderWeaponTooltip`, without the icon) also follows
  the keyboard highlight; English strings from `Locale/en.txt` (`src/data/locale.ts`).
- Team health bars show a split line per hedgehog (`src/render/scenes/Hud.ts` `splitLines`); original bar is one block.
- Comic-style weapon menu, scaled with screen height (max 2.5x), icons on category mats (utility blue, melee orange, ranged pink, air slot green) (`src/render/ammoMenu.ts`).
- E also opens the weapon menu; a Shift with `location` 2 counts as Right Shift (`src/input/actions.ts`).
- Trackpad two-finger swipe pans, pinch zooms, mouse wheel zooms (`src/input/wheel.ts`).
- Screen-edge scroll continues 1.5 s after the mouse leaves the window (`src/input/edgeMouse.ts`).
- Crosshair hidden while walking (`src/render/gearView.ts`); original shows it.
- Ring on the power bar at the team's previous shot strength (`src/render/shotMemory.ts`).
- HUD chip with current weapon, count and timer; arrows to off-screen hogs; big 5 s countdown (`src/render/hudExtras.ts`).

## Discoverability HUD

- Desktop HUD button "Weapons" (hint "E / Right Shift / right-click") opens the weapon menu
  (`src/ui/touchControls.ts` `mountHudButtons`); original has no on-screen button.
- Controls overlay (tabs from `controls.ts`): `?` key (by `KeyboardEvent.key`), HUD `?`
  button, auto-shown once at the first game (`settings.seenControls`); blocks game keys
  while open (`src/ui/controlsOverlay.ts`). Original: none.
- One-time captions "E / Right Shift / right-click: weapons" (first human turn) and "Hold
  Space: power" (first power weapon), touch wording on coarse pointers
  (`src/render/scenes/Hud.ts` `showHints`, `settings.hintsShown`).
- Touch timer buttons 1s–5s, shown only for `ammoprop_Timerable` weapons on a human turn
  (`touchControls.ts`, `#ui.timerable` toggled in `Game.update`).

## Flow & comfort

- "Next: <team>" banner (clan color, 2 s, fades) when a human team's turn starts; original
  has only the "Get ready" caption (`src/render/scenes/Hud.ts` `showBanner`).
- Turn finger arrow (`sprFinger`, 2x scale, offscreen clamp) over the driven hog; fades out
  when `bShowFinger` turns false; `AfterSwitchHedgehog` now sets `bShowFinger` as uTeams.pas:465
  (`src/render/fingerView.ts`, `src/engine/teams.ts`). Tag offset uses the web name tag only.
- Zoom out stops when the whole land fits the screen (was fixed 0.1x minimum)
  (`src/render/scenes/Game.ts` `zoomBy`, wheel and zoom keys).
- Last setup (playing teams, scheme, weapon set, map settings) is remembered between
  sessions: `src/ui/state.ts` `prefs` in IndexedDB (`savePrefs`/`loadState`).
- One "New game" button (Qt: Quick game + Local game pages): teams step (count slider,
  team, Human/Computer level, hog slider; extra teams become random bot teams), then
  "Random game" (Qt StartQuick) or custom steps map → rules with one-line scheme/weapon-set
  descriptions; touch-sized, two-line team rows on phones (`src/ui/teamsStep.ts`,
  `src/ui/setup.ts`, `src/ui/rulesInfo.ts`).
- Picking a scheme always selects the weapon set of the same name, else keeps the current
  set; no "Lock weapon set to scheme" checkbox (Qt: only while that is checked,
  `gamecfgwidget.cpp:664`) (`src/ui/setup.ts` `rulesPanel`).
- Map step: seed under the preview with a dice (Qt: "New map" button), theme as image-only
  "Background" chooser with dice (Qt: theme prompt + random button) (`src/ui/setup.ts`).
- Team editor: grave, fort, flag and hats as image-only choosers (grid opens from the current
  image, closes on pick); Qt uses combo boxes with names (`src/ui/teamEditor.ts` `imageChooser`).
- Team name dice and new bot teams roll "<adjective> <animals>" in the menu language
  ("Sleepy Cows", "Schläfrige Kühe"); Qt rolls themed names from `Names/types.ini`
  (`src/data/teamNames.ts`).
- "Random hats" and "Random team" give every hog a different hat (themed hats half the time
  for "Random team"); Qt gives all hogs one hat often (`src/data/teams.ts` `randomHats`).
- Main menu tips: curated list (`src/data/tips.ts`) of the original's `tips_<lang>.xml` minus
  tips on missing features (online, demos, missions, chat, platforms), with key names instead of
  `[precise]` placeholders, plus web tips (weapon menu keys, `?`, pinch zoom, gamepad, bug report).
- "Bug / Idea" button in main and pause menu opens the GitHub issues
  (`src/ui/dom.ts` `reportButton`); original has none.
- Every menu screen has its Back button bottom left in a sticky bar (`src/ui/dom.ts` `actionBar`).
- Pause menu on Escape (weapon menu closed): Resume / Controls / Volume / Fullscreen /
  Quit; the open controls overlay pauses too (`src/ui/pauseMenu.ts`, `Game.update`);
  original has a quit confirm dialog only, no pause.
- Main menu has Fullscreen and Exit (Exit only in standalone PWA or script-opened window); original has Exit only (`src/ui/menu.ts`).

## Touch

- Weapon menu scaled 1.5x on `(pointer: coarse)` and shrunk to fit small/portrait viewports, rebuilt on resize (`src/render/ammoMenu.ts`); the original has one fixed size.
- Pinch zoom with two fingers, no pan/"put" during the pinch (`src/render/scenes/Game.ts` `setupCamera`); original has no touch zoom.
- Menus fit 390x844 and 1024x768: fieldset `min-width: 0`, controls tabs wrap, overlays (pause over controls) stack in a `#ui` grid instead of side by side (`src/style.css`); original Qt menus are desktop-only.
- Pause button "II" on touch HUD (`src/ui/touchControls.ts`, `Game.ts`); original pauses via keyboard only.

## Accessibility

- Settings "UI scale" 0.75-1.5: `#ui` CSS var (`src/style.css`, `applyUiScale` in `src/ui/state.ts`) + Hud camera zoom (`src/render/hudSize.ts`); original has no UI scale.
- Settings "Colorblind-safe team colors": view-side Okabe-Ito remap of the teamColors index in HUD bars, banner, name/health tags, hat tint, finger (`src/render/teamColor.ts`); engine `eaddteam` color unchanged.
- Controls overlay tabs: ArrowLeft/Right/Home/End move between tabs, roving tabindex, `aria-controls`/`aria-labelledby` (original Qt frontend has no such overlay; `src/ui/controlsOverlay.ts`).
- Setup screen team swatches follow the colorblind remap (`viewColor`/`cssColor`, `src/ui/teamsStep.ts`).

## Gamepad

- In-game gamepad (stick/d-pad move+aim, A jump, X attack, Y weapon menu, B backjump/close menu, LB/RB slot cycle, Start pause; weapon menu via d-pad/A/B): original 1.0.3 has no gamepad support; `src/input/gamepad.ts`, polled in `Game.update`.
- Menu gamepad nav: `src/ui/padNav.ts` (rAF poll while a `.menu` is in `#ui`; d-pad/stick = spatial focus, left/right adjust range/select, A click, B = Back/Close/Resume button by text).
- Pad column in `controls.ts` (`ControlRow.pad`), glyphs shown in the controls overlay; LB/RB slot cycling starts from the hog's current slot.

## SR browser acceptance

- `tmp/sr.mjs desktop|touch` (960x540 / 390x844): weapon menu keys, pause freeze, controls overlay tabs, timer pads, pinch clamp, UI scale, no page errors: all pass.
- HUD/touch buttons inert while pause/controls are open (`Game.ts` `hudEmit`); controls overlay arrow-key tab switching fixed.
- Game-start rules notice: modal HTML dialog (opaque, larger text) that pauses the game until OK, opened after the first-game controls overlay; original shows a 5 s HUD panel (mission key still does) (`ui/rulesNotice.ts`, `Hud.ts`).
