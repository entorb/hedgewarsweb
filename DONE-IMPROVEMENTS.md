# Done improvements of the web version compared to the original

One line per change: what differs from Hedgewars 1.0.3, where it lives.

## Controls

- Weapon menu fully keyboard and gamepad operable: E / Right Shift open it, arrows highlight,
  Enter/Space select, Esc closes; pad Y opens, d-pad/A/B navigate; original is right mouse
  button and mouse only (`src/input/actions.ts`, `src/render/ammoMenu.ts`,
  `src/render/scenes/Game.ts` `menuKey`).
- Mouse wheel zoom, trackpad two-finger pan and pinch zoom (`src/input/wheel.ts`).
- Comic-style weapon menu sized to screen height, icons on category mats
  (`src/render/ammoMenu.ts`).
- HUD extras: current weapon chip with count and timer, arrows to off-screen hogs, big 5 s
  countdown (`src/render/hudExtras.ts`).

## Discoverability

- Controls overlay listing keyboard, mouse and pad bindings: `?` key, HUD `?` button, shown
  once at the first game; blocks game keys while open (`src/ui/controlsOverlay.ts`).
- HUD "Weapons" button opens the weapon menu (`src/ui/touchControls.ts` `mountHudButtons`).
- One-time captions for weapons and power keys (`src/render/scenes/Hud.ts` `showHints`).
- Game-start rules as a modal dialog that pauses the game until OK; original shows a 5 s HUD
  panel (`src/ui/rulesNotice.ts`).

## Flow & menus

- "Next: <team>" banner when a human team's turn starts (`src/render/scenes/Hud.ts`
  `showBanner`).
- Pause menu on Escape: Resume / Controls / Volume / Fullscreen / Quit; original has a quit
  confirm dialog only (`src/ui/pauseMenu.ts`).
- One "New game" flow (Qt: Quick game + Local game pages): teams step, then "Random game" or
  map → rules steps with scheme/weapon-set descriptions; phone-sized team rows
  (`src/ui/teamsStep.ts`, `src/ui/setup.ts`, `src/ui/rulesInfo.ts`).
- Last setup (teams, scheme, weapon set, map settings) remembered between sessions
  (`src/ui/state.ts` `prefs`).
- Map step: seed with a dice, image-only "Background" chooser with dice (Qt: "New map" button
  and theme prompt) (`src/ui/setup.ts`).
- Team editor: grave, fort, flag and hats as image-only choosers (Qt: combo boxes)
  (`src/ui/teamEditor.ts` `imageChooser`).
- Team name dice and bot teams named "<adjective> <animals>" in the menu language
  (`src/data/teamNames.ts`).
- "Random hats" and "Random team" give every hog a different hat (`src/data/teams.ts`
  `randomHats`).
- Main menu tips include web-specific ones (weapon menu keys, `?`, pinch zoom, gamepad);
  main menu also has Fullscreen and Exit (`src/data/tips.ts`, `src/ui/menu.ts`).

## Touch

- Touch HUD: weapons button, timer buttons 1s–5s for timerable weapons, pause button
  (`src/ui/touchControls.ts`, `Game.ts`).
- Pinch zoom with two fingers; menus and overlays fit phone and small tablet screens
  (`src/render/scenes/Game.ts` `setupCamera`, `src/style.css`).

## Accessibility

- Settings "UI scale" 0.75–1.5 for menus and in-game HUD (`src/ui/state.ts` `applyUiScale`,
  `src/render/hudSize.ts`).
- Settings "Colorblind-safe team colors" (Okabe-Ito) applied to HUD bars, tags, banner, hat
  tint, finger and setup swatches (`src/render/teamColor.ts`, `src/ui/teamsStep.ts`).

## Gamepad

- Full in-game gamepad support: stick/d-pad move+aim, A jump, X attack, Y weapon menu, B
  backjump/close, LB/RB slot cycle, Start pause (`src/input/gamepad.ts`).
- Menu navigation with a gamepad (`src/ui/padNav.ts`).
