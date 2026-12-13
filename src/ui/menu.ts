// Main menu and screen flow, plain HTML overlay (DONE.md §3.2, Phase 6).

import data from "virtual:hw-data"
import type { GameSetup } from "../data/gameConfig.ts"
import { i18n, LANGUAGES, lang, setLang } from "../data/i18n.ts"
import { tips } from "../data/tips.ts"
import { statsRead, statsWrite } from "../data/webStats.ts"
import { applyFps } from "../render/fps.ts"
import { applyDampen } from "../render/sound.ts"
import { showCredits } from "./credits.ts"
import { button, clearUi, el, reportButton, select, show } from "./dom.ts"
import { showInstall } from "./install.ts"
import { attachMenuSounds, startMenuMusic, stopMenuMusic } from "./menuAudio.ts"
import { applyUpdate, checkForUpdate, isInstalled } from "./pwa.ts"
import { restoreFullscreen, showSettings, toggleFullscreen } from "./settings.ts"
import { loadState } from "./state.ts"
import { showSetup } from "./teamsStep.ts"

// window.close() only works for installed PWAs and script-opened windows
const canClose = (): boolean =>
  globalThis.opener !== null || globalThis.matchMedia("(display-mode: standalone)").matches

// Qt PageMain::randomTip, from the curated list (data/tips.ts)
const randomTip = (): string => tips[Math.floor(Math.random() * tips.length)]?.[lang] ?? ""

export function showMainMenu(onStart: (setup: GameSetup) => Promise<void>): void {
  const start = (setup: GameSetup): void => {
    stopMenuMusic()
    void statsWrite("hedgewars")
    show(el("p", { class: "menu", role: "status" }, i18n("Generating map…")))
    onStart(setup).then(clearUi, (e: unknown) => {
      show(el("p", { class: "menu", role: "alert" }, i18n("Map failed: %1", String(e))))
      setTimeout(menu, 3000)
    })
  }
  const menu = (): void => {
    startMenuMusic()
    const tip = el("small", { class: "tip" }, i18n("Tip: %1", randomTip()))
    const battles = el("small", {})
    void statsRead("hedgewars").then((stats) => {
      if (stats)
        battles.textContent = i18n(
          "Global battles fought: %1",
          stats.accesscounts.toLocaleString(lang),
        )
    })
    const title = el("h1", {}, "Hedgewars")
    void checkForUpdate().then((sw) => {
      if (sw) {
        title.after(
          button(i18n("Update available, reload"), () => applyUpdate(sw), { class: "primary" }),
        )
      }
    })
    show(
      el(
        "nav",
        { class: "menu", "aria-label": i18n("Main menu") },
        title,
        button(i18n("New game"), () => showSetup(menu, start), { class: "primary" }),
        button(i18n("Settings"), () => showSettings(menu)),
        button(i18n("Credits"), () => showCredits(menu)),
        button(i18n("Help"), () =>
          globalThis.open("https://hedgewars.org/wiki", "_blank", "noopener"),
        ),
        button(i18n("Contact"), () =>
          globalThis.open("https://entorb.net/contact.php?origin=hedgewars", "_blank", "noopener"),
        ),
        button(i18n("Source code"), () =>
          globalThis.open("https://github.com/entorb/hedgewarsweb", "_blank", "noopener"),
        ),
        reportButton(),
        ...(isInstalled() ? [] : [button(i18n("Install as app"), () => showInstall(menu))]),
        ...(document.fullscreenEnabled ? [button(i18n("Fullscreen"), toggleFullscreen)] : []),
        ...(canClose() ? [button(i18n("Exit"), () => globalThis.close())] : []),
        // storage blocked: re-render so the select shows the active language again
        select(i18n("Language"), LANGUAGES, lang, (v) => {
          if (!setLang(v)) menu()
        }),
        tip,
        battles,
        el("small", {}, i18n("Unofficial web port · GPLv2")),
      ),
    )
  }
  void loadState(data).then(() => {
    restoreFullscreen()
    applyDampen()
    applyFps()
    attachMenuSounds()
    menu()
  })
}
