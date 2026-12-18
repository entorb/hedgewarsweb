import type { GameSetup } from "./data/gameConfig.ts"
import { lang } from "./data/i18n.ts"
import { loadLocale } from "./data/locale.ts"
import { statsFlush } from "./data/webStats.ts"
import { showMainMenu } from "./ui/core/menu.ts"
import { attachPadNav } from "./ui/core/padNav.ts"
import { captureInstallPrompt } from "./ui/core/pwa.ts"

document.documentElement.lang = lang.replace("_", "-")
captureInstallPrompt()
void loadLocale()

const whenIdle = (fn: () => void, fallbackMs: number): void => {
  if ("requestIdleCallback" in globalThis) {
    requestIdleCallback(fn, { timeout: 5000 })
  } else {
    setTimeout(fn, fallbackMs)
  }
}

// Phaser + engine + render: one lazy chunk, fetched once the menu is up (or on the first start)
let gameChunk: Promise<typeof import("./scenes/gameChunk.ts")> | undefined
const loadGame = (): Promise<typeof import("./scenes/gameChunk.ts")> => {
  gameChunk ??= import("./scenes/gameChunk.ts")
  return gameChunk
}

attachPadNav()
// iOS can keep a page offset after turning the phone (body is not scrollable by hand)
globalThis.addEventListener("resize", () => globalThis.scrollTo(0, 0))

// iOS standalone (black-translucent, viewport-fit=cover) can lay out the fixed #app taller than the
// visible area after a rotation: the canvas bottom (team bars, land) is off-screen. visualViewport has
// the visible height; #app is capped only when it is taller (Phaser RESIZE follows its parent).
function fitAppToViewport(): void {
  const app = document.getElementById("app")
  const vv = globalThis.visualViewport
  if (!(app && vv)) return
  const capHeight = (): void => {
    app.style.removeProperty("height")
    app.style.removeProperty("bottom")
    const visible = Math.round(vv.height)
    if (app.getBoundingClientRect().height > visible + 1) {
      app.style.bottom = "auto"
      app.style.height = `${visible}px`
    }
  }
  vv.addEventListener("resize", capHeight)
  capHeight()
}
fitAppToViewport()
void statsFlush()

// Error reports only from deployed builds: dev never loads the SDK. Deferred to idle time so the
// SDK chunk and init stay off the menu/startup path.
async function initSentry(): Promise<void> {
  try {
    const { init, browserApiErrorsIntegration } = await import("@sentry/browser")
    init({
      dsn: "https://cbc779f7e4fcdd665e00bd3af9d9778a@o4507139041525760.ingest.de.sentry.io/4512588051054672",
      // the default wraps every requestAnimationFrame callback, i.e. the Phaser loop each frame
      integrations: [browserApiErrorsIntegration({ requestAnimationFrame: false })],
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

if (import.meta.env.PROD) whenIdle(() => void initSentry(), 2000)

try {
  await showMainMenu(async (setup: GameSetup) => {
    const { startGame } = await loadGame()
    await startGame(setup)
  })
} finally {
  whenIdle(() => void loadGame(), 500)
}
