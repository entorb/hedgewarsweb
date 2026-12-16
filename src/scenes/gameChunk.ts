// Lazy game chunk (Phaser + engine + render): app.ts loads it at idle time after the menu shows.
import { AUTO, Game, Scale } from "phaser"
import type { GameSetup } from "../data/gameConfig.ts"
import { loadLocale, mergeEventStrings, parseEventStrings } from "../data/locale.ts"
import { setEventStrings } from "../engine/eventStrings.ts"
import { attachDampen } from "../render/audio/sound.ts"
import { attachFps } from "../render/fps.ts"
import { Boot, booted } from "./Boot.ts"
import { Game as GameScene } from "./Game.ts"
import { Hud } from "./Hud.ts"

const game = new Game({
  type: AUTO,
  parent: "game-container",
  backgroundColor: "#131252",
  scale: { mode: Scale.RESIZE },
  input: { activePointers: 3 },
  // engine time = wall time: smoothing clamps delta to 16.7 ms while Phaser thinks the window is
  // blurred (iOS Safari misses the focus event), so below 60 fps the game ran in slow motion
  fps: { smoothStep: false },
  scene: [Boot, GameScene, Hud],
})
attachDampen(game.sound)
attachFps(game)

// Dev-only handle for browser debugging (Playwright `page.evaluate`).
if (import.meta.env.DEV) {
  ;(globalThis as unknown as { __game: Game }).__game = game
}

const eventStrings = loadLocale().then(([en, local]) => {
  setEventStrings(mergeEventStrings(parseEventStrings(en), parseEventStrings(local)))
})

// Menu "start" callback: waits for Boot (assets) and the engine's event strings.
export async function startGame(setup: GameSetup): Promise<void> {
  const [boot] = await Promise.all([booted, eventStrings])
  await boot.startGame(setup)
}
