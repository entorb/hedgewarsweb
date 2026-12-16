// Credits (QTfrontend/ui/page/pageabout.cpp, contents from res/credits.csv)

import { credits } from "../../data/credits.ts"
import { i18n } from "../../data/i18n.ts"
import { actionBar, backButton, el, show } from "../core/dom.ts"

function creditList(): HTMLElement {
  const list = el("div", { class: "credits" })
  for (const c of credits) {
    if (c.kind === "S") list.append(el("h2", {}, c.title))
    else if (c.kind === "U") list.append(el("h3", {}, c.title))
    else if (c.who) list.append(el("p", {}, c.title ? `${c.who}: ${c.title}` : c.who))
  }
  return list
}

export function showCredits(onBack: () => void): void {
  show(
    el(
      "section",
      { class: "menu wide", "aria-label": i18n("Credits") },
      el("h1", {}, i18n("Credits")),
      el(
        "p",
        {},
        i18n(
          "Hedgewars Web is an unofficial web port, not made by the original Hedgewars team. It is based on their great work at ",
        ),
        el("a", { href: "https://hedgewars.org", target: "_blank", rel: "noopener" }, "Hedgewars"),
        i18n(
          ". Original authors and contributors are listed below. GPLv2, graphics and sounds under their own licenses.",
        ),
      ),
      el(
        "p",
        {},
        i18n("Voice Default_de: made for this port with Piper TTS and the Thorsten voice (CC0)."),
      ),
      creditList(),
      actionBar(backButton(onBack)),
    ),
  )
}
