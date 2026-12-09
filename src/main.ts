import { AUTO, Game, Scale } from "phaser"
import { Boot } from "./render/scenes/Boot.ts"
import { Game as GameScene } from "./render/scenes/Game.ts"
import { Hud } from "./render/scenes/Hud.ts"
import { attachPadNav } from "./ui/padNav.ts"

const game = new Game({
  type: AUTO,
  parent: "game-container",
  backgroundColor: "#131252",
  scale: { mode: Scale.RESIZE },
  input: { activePointers: 3 },
  scene: [Boot, GameScene, Hud],
})

attachPadNav()

// Dev-only handle for browser debugging (Playwright `page.evaluate`).
if (import.meta.env.DEV) {
  ;(globalThis as unknown as { __game: Game }).__game = game
}
