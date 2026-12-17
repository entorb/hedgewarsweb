# Done improvements of the web version compared to the original

One line per change: what differs from Hedgewars 1.0.3, where it lives.

## Controls

- Weapon menu fully keyboard and gamepad operable: E / Right Shift open it, arrows highlight,
  Enter/Space select, Esc closes; pad Y opens, d-pad/A/B navigate; original is right mouse
  button and mouse only (`src/input/actions.ts`, `src/render/hud/ammoMenu.ts`,
  `src/scenes/Game.ts` `menuKey`).
- Mouse wheel zoom, trackpad two-finger pan and pinch zoom (`src/input/wheel.ts`).
- Comic-style weapon menu sized to screen height, icons on category mats; ammo count and turns
  left as readable `3x` / `2⏳` badges instead of 16 px sprite digits, keyboard slot letters
  hidden on touch (`src/render/hud/ammoMenu.ts`).
- HUD extras: current weapon chip with a 52 px icon, bold name, count and a large amber fuse
  timer, arrows to off-screen hogs, big 5 s countdown (`src/render/hud/hudExtras.ts`).
- Team energy list bottom-left in turn order with the current team first; on touch it opens
  from a `Teams` button, drops rows that would reach the weapon chip
  (`src/render/hud/turnOrder.ts`, `src/scenes/Hud.ts` `drawEnergy`).
- Hog tags show hog name and health only: the team name line is cut from the engine tag mask
  (`src/render/viewState.ts`).

## Discoverability

- Controls overlay listing keyboard, mouse and pad bindings: `?` key, HUD `?` button, shown
  once at the first game; blocks game keys while open (`src/ui/overlays/controlsOverlay.ts`).
- HUD "Weapons" button opens the weapon menu (`src/ui/overlays/touchControls.ts` `mountHudButtons`).
- One-time captions for weapons and power keys (`src/scenes/Hud.ts` `showHints`).
- Game-start rules as a modal dialog that pauses the game until OK; original shows a 5 s HUD
  panel (`src/ui/overlays/rulesNotice.ts`).

## Flow & menus

- "Next: <team>" banner when a human team's turn starts (`src/scenes/Hud.ts`
  `showBanner`).
- Pause menu on Escape: Resume / Controls / Volume / team voices / Fullscreen / Quit; original has a quit
  confirm dialog only (`src/ui/overlays/pauseMenu.ts`).
- Pause button on the HUD, top left (`src/ui/overlays/touchControls.ts`).
- Confirm/alert dialogs drawn inside the page: native `confirm()`/`alert()` do not show in
  browser fullscreen; Esc cancels, pad B cancels (`src/ui/overlays/dialog.ts`).
- One hog-count slider for all teams above "Number of teams" (Qt: one slider per team row)
  (`src/ui/setup/teamsStep.ts` `hogSlider`).
- One "New game" flow (Qt: Quick game + Local game pages): teams step, then "Random game" or
  map → rules steps with scheme/weapon-set descriptions; phone-sized team rows
  (`src/ui/setup/teamsStep.ts`, `src/ui/setup/setup.ts`, `src/ui/overlays/rulesInfo.ts`).
- Last setup (teams, scheme, weapon set, map settings) remembered between sessions
  (`src/ui/core/state.ts` `prefs`).
- The battle counter counts every started battle, also after "Play again"; quitting from the
  menu does not count (`src/scenes/Game.ts` `create`, `src/data/webStats.ts`).
- Map step: seed with a dice, image-only "Background" chooser with dice (Qt: "New map" button
  and theme prompt) (`src/ui/setup/setup.ts`).
- Team editor: grave, fort, flag and hats as image-only choosers (Qt: combo boxes)
  (`src/ui/setup/teamEditor.ts` `imageChooser`).
- Team name dice and bot teams named "<adjective> <animals>" in the menu language
  (`src/data/teamNames.ts`).
- New teams (slider and editor "New": Level 1 computer) get random hats, hog names and (except the first) a random voice without `Default_*`; Qt:
  no hats, localized default voice (`src/data/teams.ts`, `src/ui/core/state.ts`).
- "Random hats" and "Random team" give every hog a different hat (`src/data/teams.ts`
  `randomHats`).
- Main menu tips include web-specific ones (weapon menu keys, `?`, pinch zoom, gamepad);
  main menu also has Fullscreen and Exit (`src/data/tips.ts`, `src/ui/core/menu.ts`).

## Touch

- Touch HUD: weapons button, timer buttons 1s–5s for timerable weapons, pause button, team
  energy toggle
- Touch devices show no keyboard labels: weapon slots lose the `F` prefix, the controls
  overlay drops its key column (`src/render/hud/ammoMenu.ts`, `src/ui/overlays/controlsOverlay.ts`).
- Pinch zoom with two fingers; menus and overlays fit phone and small tablet screens
  (`src/scenes/Game.ts` `setupCamera`, `src/style.css`).

## Accessibility

- Settings "UI scale" 0.75–1.5 for menus and in-game HUD (`src/ui/core/state.ts` `applyUiScale`,
  `src/render/hud/hudSize.ts`).
- Settings "Colorblind-safe team colors" (Okabe-Ito) applied to HUD bars, tags, banner, hat
  tint, finger and setup swatches (`src/data/teamColor.ts`, `src/ui/setup/teamsStep.ts`).

## Gamepad

- Full in-game gamepad support: left stick walk+aim, analog right-stick target cursor (max 6 px/frame, LT slows),
  A jump (places target while a target weapon waits), B timer cycle/close, X attack, Y weapon menu,
  LB/RB previous/next usable weapon across slots, d-pad ←/→ timer 1–5 s, ↑/↓ zoom, LT precise, R3 find hog,
  Back switch hog, Start pause; all connected pads act as one (`src/input/gamepad.ts`, `src/input/cursor.ts`).
- Menu navigation with a gamepad, hold d-pad/stick to repeat (`src/ui/core/padNav.ts`).
- Touch weapon menu sits left of the right button column and the other pads hide while it is open; tooltip goes above it on portrait phones; touch HUD respects safe-area insets (`src/render/hud/ammoMenu.ts`, `src/style.css`).
- German voice pack `Default_de` (Piper TTS, Thorsten emotional voice, CC0, one emotion per line, pitched up with vibrato; grunts fall back to Default), first team on a German first start uses it (`assets/Data/Sounds/voices/Default_de`, `scripts/gen_voice_de.sh`, `vite.config.ts`).
- Human hog starts its turn with a weapon: last one if still usable, else first usable in slot order; original leaves amNothing (`src/engine/teams.ts` `autoSelectWeapon`, `src/engine/ammos.ts` `TurnStartAmmo`).
- Rules box at every game start with scheme · weapons · map · theme line and a Controls button; in-game help moved into it and the pause menu (`src/ui/overlays/rulesNotice.ts`, `src/ui/overlays/rulesInfo.ts`).
- HUD: energy list dropped; team bars ordered by next turn; no Teams button, names hidden when bars + names do not fit between the touch button groups (`src/scenes/Hud.ts`, `src/render/hud/teamBarsLayout.ts`).
- Fire button shows the selected weapon icon; desktop gets clickable bottom-right Weapons + hold-to-charge Fire (`src/ui/overlays/touchControls.ts`, `src/render/assets/ammoIconUrl.ts`).
- Touch: Jump-back button dropped (high jump: keyboard only); Weapons above Fire left of the aim arrows (`src/ui/overlays/touchControls.ts`).
- Crosshair gets a white outline (`src/render/views/gearView.ts`).
- Weapon menu key default Right Shift only (E dropped) (`src/input/actions.ts`).
- PWA rechecks for updates on resume while the main menu is shown, for iOS standalone apps (`src/ui/core/menu.ts`, `src/ui/core/pwa.ts`).
- Round timer as a ring top left (red under 5 s, green while ready; same visibility as `uWorld.pas`), team name and top-left weapon chip dropped (weapon shown on Fire), wind bar top center (`src/scenes/Hud.ts`, `src/render/hud/timerRing.ts`).
- Touch fuse timer: one button above Weapons with a −/+ popup instead of five 1s–5s buttons, on the desktop HUD left of Fire; desktop Weapons button shows the bomb icon (`src/ui/overlays/touchControls.ts`).
- 147 extra event quips in English, 80 in German, ideas from the other languages' Locale files, as overlays `assets/Data/Locale/{en,de}.txt` (`scripts/gen_quips.mjs`).
- Team select offers "New team" (randomized bot team, like raising the team count); setup saved on every change (`src/ui/setup/teamsStep.ts`).
- Voice packs listed by language: Default = English, Default_de = Deutsch …; every new team gets the menu language voice, not only the first (`src/data/teams.ts`, `src/ui/setup/teamEditor.ts`).
- Gamepad menus: d-pad only moves focus, A/X opens a select as an inline list (up/down, A/X keep, B cancel) (`src/ui/core/padNav.ts`).
