// Install hint screen, only when the browser offers no native prompt (entorb.net/howto-pwa.md)

import { i18n } from "../../data/i18n.ts"
import { actionBar, backButton, el, show } from "./dom.ts"
import { hasInstallPrompt, type InstallPlatform, installPlatform, promptInstall } from "./pwa.ts"

const hints: Record<InstallPlatform, () => string> = {
  android: () => i18n('Chrome menu (3 dots) → "Add to Home screen"'),
  ios: () => i18n('Safari share icon → "Add to Home Screen"'),
  mac: () => i18n('Safari → File → "Add to Dock"'),
  desktop: () => i18n("Chrome or Edge → install icon in address bar"),
}

export function showInstall(onBack: () => void): void {
  if (hasInstallPrompt()) {
    void promptInstall()
    return
  }
  show(
    el(
      "section",
      { class: "menu", "aria-label": i18n("Install as app") },
      el("h1", {}, i18n("Install as app")),
      el("p", {}, hints[installPlatform()]()),
      actionBar(backButton(onBack)),
    ),
  )
}
