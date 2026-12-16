import { AUTO, Game, Scale } from "phaser"
import { lang } from "./data/i18n.ts"
import { statsFlush } from "./data/webStats.ts"
import { attachFps } from "./render/fps.ts"
import { Boot } from "./render/scenes/Boot.ts"
import { Game as GameScene } from "./render/scenes/Game.ts"
import { Hud } from "./render/scenes/Hud.ts"
import { attachDampen } from "./render/sound.ts"
import { attachPadNav } from "./ui/padNav.ts"
import { captureInstallPrompt } from "./ui/pwa.ts"

document.documentElement.lang = lang.replace("_", "-")
captureInstallPrompt()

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

attachPadNav()
attachDampen(game.sound)
attachFps(game)
// iOS can keep a page offset after turning the phone (body is not scrollable by hand)
globalThis.addEventListener("resize", () => globalThis.scrollTo(0, 0))
void statsFlush()

// Dev-only handle for browser debugging (Playwright `page.evaluate`).
if (import.meta.env.DEV) {
  ;(globalThis as unknown as { __game: Game }).__game = game
}

// Error reports only from deployed builds: dev never loads the SDK. Last, so the game starts
// before the SDK chunk arrives.
if (import.meta.env.PROD) {
  try {
    const { init } = await import("@sentry/browser")
    init({
      dsn: "https://cbc779f7e4fcdd665e00bd3af9d9778a@o4507139041525760.ingest.de.sentry.io/4512588051054672",
      // No personal data: v11 defaults collect IP/user info, cookies, headers and bodies
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: { request: false, response: false },
        httpBodies: [],
        urlQueryParams: false,
      },
    })
  } catch {
    // telemetry must never keep the game from running
  }
}
