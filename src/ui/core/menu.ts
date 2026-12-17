// Main menu and screen flow, plain HTML overlay (DONE.md §3.2, Phase 6).

import data from "virtual:hw-data"
import type { GameSetup } from "../../data/gameConfig.ts"
import { i18n, LANGUAGES, lang, setLang, strings } from "../../data/i18n.ts"
import { tips } from "../../data/tips.ts"
import { statsRead } from "../../data/webStats.ts"
import { showOnline } from "../online/online.ts"
import { showCredits } from "../overlays/credits.ts"
import { showSetup } from "../setup/teamsStep.ts"
import { button, clearUi, el, reportButton, select, show } from "./dom.ts"
import { showInstall } from "./install.ts"
import { attachMenuSounds, startMenuMusic, stopMenuMusic } from "./menuAudio.ts"
import { applyUpdate, checkForUpdate, isInstalled } from "./pwa.ts"
import { restoreFullscreen, showSettings, toggleFullscreen } from "./settings.ts"
import { loadState } from "./state.ts"

// window.close() only works for installed PWAs and script-opened windows
const canClose = (): boolean =>
  globalThis.opener !== null || globalThis.matchMedia("(display-mode: standalone)").matches

// Qt PageMain::randomTip, from the curated list (data/tips.ts)
const randomTip = (): string => {
  const i = Math.floor(Math.random() * tips.length)
  return strings.current.tips[i] || (tips[i] ?? "")
}

// Update notice under the title. iOS resumes a standalone PWA without re-rendering the menu, so
// visibilitychange/pageshow re-check (throttled) while the menu title is still on screen.
const UPDATE_CHECK_MS = 60_000
let menuTitle: HTMLElement | null = null
let lastUpdateCheck = 0
let resumeHooked = false

function offerUpdate(title: HTMLElement): void {
  menuTitle = title
  lastUpdateCheck = Date.now()
  void checkForUpdate().then((sw) => {
    if (sw && title.isConnected && !title.nextElementSibling?.matches(".update")) {
      title.after(
        button(i18n("Update available, reload"), () => applyUpdate(sw), {
          class: "primary update",
        }),
      )
    }
  })
  if (resumeHooked) return
  resumeHooked = true
  const onResume = (): void => {
    if (menuTitle?.isConnected && Date.now() - lastUpdateCheck >= UPDATE_CHECK_MS) {
      offerUpdate(menuTitle)
    }
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") onResume()
  })
  globalThis.addEventListener("pageshow", (e) => {
    if (e.persisted) onResume()
  })
}

// resolves once the menu is on screen
export function showMainMenu(onStart: (setup: GameSetup) => Promise<void>): Promise<void> {
  const start = (setup: GameSetup): void => {
    stopMenuMusic()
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
    offerUpdate(title)
    show(
      el(
        "nav",
        { class: "menu", "aria-label": i18n("Main menu") },
        title,
        button(i18n("New game"), () => showSetup(menu, start), { class: "primary" }),
        button(i18n("Online game"), () =>
          showOnline(menu, (setup) => {
            stopMenuMusic()
            return onStart(setup)
          }),
        ),
        button(i18n("Settings"), () => showSettings(menu)),
        button(i18n("Credits"), () => showCredits(menu)),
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
  return loadState(data).then(() => {
    restoreFullscreen()
    attachMenuSounds()
    menu()
  })
}
