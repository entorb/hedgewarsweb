// Main menu and screen flow, plain HTML overlay (DONE.md §3.2, Phase 6).
import type { GameSetup } from "../data/gameConfig.ts"
import { showCredits } from "./credits.ts"
import { button, clearUi, el, show } from "./dom.ts"
import { restoreFullscreen, showSettings, toggleFullscreen } from "./settings.ts"
import { buildSetup, showSetup, startProblem } from "./setup.ts"
import { loadState, randomSeed } from "./state.ts"

// window.close() only works for installed PWAs and script-opened windows
const canClose = (): boolean =>
  globalThis.opener !== null || globalThis.matchMedia("(display-mode: standalone)").matches

export function showMainMenu(onStart: (setup: GameSetup) => Promise<void>): void {
  const start = (setup: GameSetup): void => {
    show(el("p", { class: "menu", role: "status" }, "Generating map…"))
    onStart(setup).then(clearUi, (e: unknown) => {
      show(el("p", { class: "menu", role: "alert" }, `Map failed: ${String(e)}`))
      setTimeout(menu, 3000)
    })
  }
  const setupScreen = (): void => showSetup(menu, start)
  const menu = (): void =>
    show(
      el(
        "nav",
        { class: "menu", "aria-label": "Main menu" },
        el("h1", {}, "Hedgewars"),
        button("Quick game", () => {
          // last setup with a fresh seed; on a start problem the setup screen explains it
          const setup = buildSetup()
          if (!setup || startProblem(setup.teams)) return setupScreen()
          setup.map.seed = randomSeed()
          start(setup)
        }),
        button("Local game", setupScreen),
        button("Settings", () => showSettings(menu)),
        button("Credits", () => showCredits(menu)),
        ...(document.fullscreenEnabled ? [button("Fullscreen", toggleFullscreen)] : []),
        ...(canClose() ? [button("Exit", () => globalThis.close())] : []),
        el("small", {}, "Unofficial web port · GPLv2"),
      ),
    )
  void loadState().then(() => {
    restoreFullscreen()
    menu()
  })
}
