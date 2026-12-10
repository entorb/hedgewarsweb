// Main menu and screen flow, plain HTML overlay (DONE.md §3.2, Phase 6).

import type { GameSetup } from "../data/gameConfig.ts"
import { applyFps } from "../render/fps.ts"
import { applyDampen } from "../render/sound.ts"
import { showCredits } from "./credits.ts"
import { button, clearUi, el, show } from "./dom.ts"
import { attachMenuSounds, startMenuMusic, stopMenuMusic } from "./menuAudio.ts"
import { restoreFullscreen, showSettings, toggleFullscreen } from "./settings.ts"
import { buildSetup, randomizeQuickMap, showSetup, startProblem } from "./setup.ts"
import { loadState, randomSeed } from "./state.ts"

// window.close() only works for installed PWAs and script-opened windows
const canClose = (): boolean =>
  globalThis.opener !== null || globalThis.matchMedia("(display-mode: standalone)").matches

// Qt PageMain::randomTip: one <tip> per line in Locale/tips_en.xml; platform-only blocks are skipped
async function randomTip(): Promise<string> {
  try {
    const res = await fetch("data/Locale/tips_en.xml")
    if (!res.ok) return ""
    const tips: string[] = []
    let platformOnly = false
    for (const line of (await res.text()).split("\n")) {
      if (line.includes("-only>")) platformOnly = !line.includes("</")
      const start = line.indexOf("<tip>")
      const end = line.lastIndexOf("</tip>")
      if (!platformOnly && start >= 0 && end > start) tips.push(line.slice(start + 5, end))
    }
    return tips[Math.floor(Math.random() * tips.length)] ?? ""
  } catch {
    return "" // offline without cached data: the menu works without a tip
  }
}

export function showMainMenu(onStart: (setup: GameSetup) => Promise<void>): void {
  const start = (setup: GameSetup): void => {
    stopMenuMusic()
    show(el("p", { class: "menu", role: "status" }, "Generating map…"))
    onStart(setup).then(clearUi, (e: unknown) => {
      show(el("p", { class: "menu", role: "alert" }, `Map failed: ${String(e)}`))
      setTimeout(menu, 3000)
    })
  }
  const setupScreen = (): void => showSetup(menu, start)
  const menu = (): void => {
    startMenuMusic()
    const tip = el("small", { class: "tip" }, "")
    void randomTip().then((t) => {
      // tips contain <a> markup: show the text only
      tip.textContent = t ? `Tip: ${t.replaceAll(/<[^>]*>/gu, "")}` : ""
    })
    show(
      el(
        "nav",
        { class: "menu", "aria-label": "Main menu" },
        el("h1", {}, "Hedgewars"),
        button("Quick game", () => {
          // last teams/rules with a random map type, theme and seed; on a start problem the setup screen explains it
          const setup = buildSetup()
          if (!setup || startProblem(setup.teams)) return setupScreen()
          randomizeQuickMap(setup.map)
          setup.map.seed = randomSeed()
          start(setup)
        }),
        button("Local game", setupScreen),
        button("Settings", () => showSettings(menu)),
        button("Credits", () => showCredits(menu)),
        button("Help", () => globalThis.open("https://hedgewars.org/wiki", "_blank", "noopener")),
        ...(document.fullscreenEnabled ? [button("Fullscreen", toggleFullscreen)] : []),
        ...(canClose() ? [button("Exit", () => globalThis.close())] : []),
        tip,
        el("small", {}, "Unofficial web port · GPLv2"),
      ),
    )
  }
  void loadState().then(() => {
    restoreFullscreen()
    applyDampen()
    applyFps()
    attachMenuSounds()
    menu()
  })
}
