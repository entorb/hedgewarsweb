// Main menu and screen flow, plain HTML overlay (DONE.md §3.2, Phase 6).

import type { GameSetup } from "../data/gameConfig.ts"
import { i18n, LANGUAGES, lang, setLang } from "../data/i18n.ts"
import { applyFps } from "../render/fps.ts"
import { applyDampen } from "../render/sound.ts"
import { showCredits } from "./credits.ts"
import { button, clearUi, el, select, show } from "./dom.ts"
import { attachMenuSounds, startMenuMusic, stopMenuMusic } from "./menuAudio.ts"
import { restoreFullscreen, showSettings, toggleFullscreen } from "./settings.ts"
import { buildSetup, randomizeQuickMap, showSetup, startProblem } from "./setup.ts"
import { loadState, randomSeed } from "./state.ts"

// window.close() only works for installed PWAs and script-opened windows
const canClose = (): boolean =>
  globalThis.opener !== null || globalThis.matchMedia("(display-mode: standalone)").matches

// Qt PageMain::randomTip: one <tip> per line in Locale/tips_<lang>.xml; platform-only blocks are skipped
async function randomTip(): Promise<string> {
  try {
    const res = await fetch(`data/Locale/tips_${lang}.xml`)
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
    show(el("p", { class: "menu", role: "status" }, i18n("Generating map…")))
    onStart(setup).then(clearUi, (e: unknown) => {
      show(el("p", { class: "menu", role: "alert" }, i18n("Map failed: %1", String(e))))
      setTimeout(menu, 3000)
    })
  }
  const setupScreen = (): void => showSetup(menu, start)
  const menu = (): void => {
    startMenuMusic()
    const tip = el("small", { class: "tip" }, "")
    void randomTip().then((t) => {
      // tips contain <a> markup: show the text only
      tip.textContent = t ? i18n("Tip: %1", t.replaceAll(/<[^>]*>/gu, "")) : ""
    })
    show(
      el(
        "nav",
        { class: "menu", "aria-label": i18n("Main menu") },
        el("h1", {}, "Hedgewars"),
        button(i18n("Quick game"), () => {
          // last teams/rules with a random map type, theme and seed; on a start problem the setup screen explains it
          const setup = buildSetup()
          if (!setup || startProblem(setup.teams)) return setupScreen()
          randomizeQuickMap(setup.map)
          setup.map.seed = randomSeed()
          start(setup)
        }),
        button(i18n("Local game"), setupScreen),
        button(i18n("Settings"), () => showSettings(menu)),
        button(i18n("Credits"), () => showCredits(menu)),
        button(i18n("Help"), () =>
          globalThis.open("https://hedgewars.org/wiki", "_blank", "noopener"),
        ),
        ...(document.fullscreenEnabled ? [button(i18n("Fullscreen"), toggleFullscreen)] : []),
        ...(canClose() ? [button(i18n("Exit"), () => globalThis.close())] : []),
        // storage blocked: re-render so the select shows the active language again
        select(i18n("Language"), LANGUAGES, lang, (v) => {
          if (!setLang(v)) menu()
        }),
        tip,
        el("small", {}, i18n("Unofficial web port · GPLv2")),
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
