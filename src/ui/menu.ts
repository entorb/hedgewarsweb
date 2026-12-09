// Main menu and screen flow, plain HTML overlay (DONE.md §3.2, Phase 6).
import type { GameSetup } from "../data/gameConfig.ts"
import { showCredits } from "./credits.ts"
import { button, clearUi, el, show } from "./dom.ts"
import { showSettings } from "./settings.ts"
import { showSetup } from "./setup.ts"
import { loadState } from "./state.ts"

export function showMainMenu(onStart: (setup: GameSetup) => Promise<void>): void {
  const menu = (): void =>
    show(
      el(
        "nav",
        { class: "menu", "aria-label": "Main menu" },
        el("h1", {}, "Hedgewars"),
        button("Local game", () =>
          showSetup(menu, (setup) => {
            show(el("p", { class: "menu", role: "status" }, "Generating map…"))
            onStart(setup).then(clearUi, (e: unknown) => {
              show(el("p", { class: "menu", role: "alert" }, `Map failed: ${String(e)}`))
              setTimeout(menu, 3000)
            })
          }),
        ),
        button("Settings", () => showSettings(menu)),
        button("Credits", () => showCredits(menu)),
        el("small", {}, "Unofficial web port · GPLv2"),
      ),
    )
  void loadState().then(menu)
}
