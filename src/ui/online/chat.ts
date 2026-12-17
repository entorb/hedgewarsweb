import { i18n } from "../../data/i18n.ts"
import { button, el } from "../core/dom.ts"
import { quietFocus } from "../core/menuAudio.ts"
import type { ChatLine } from "./lobbyState.ts"

export interface Panel {
  root: HTMLElement
  refresh: () => void
}

/** chat log + input, patched in place (typed text and focus survive incoming messages) */
export function chatPanel(lines: () => ChatLine[], send: (text: string) => void): Panel {
  const log = el("div", { class: "chat-log", role: "log", "aria-label": i18n("Chat") })
  const field = el("input", {
    type: "text",
    maxlength: 200,
    "aria-label": i18n("Chat message"),
    onkeydown: (e) => {
      if ((e as KeyboardEvent).key === "Enter") {
        submit()
      }
    },
  })
  const submit = (): void => {
    const text = field.value.trim()
    if (text) {
      send(text)
      field.value = ""
    }
  }
  const refresh = (): void => {
    const stick = log.scrollTop + log.clientHeight >= log.scrollHeight - 4
    log.replaceChildren(
      ...lines().map((l) =>
        el("p", { class: l.nick ? "" : "sys" }, l.nick ? `${l.nick}: ${l.text}` : l.text),
      ),
    )
    if (stick) {
      log.scrollTop = log.scrollHeight
    }
  }
  refresh()
  return {
    root: el(
      "div",
      { class: "chat" },
      log,
      el("div", { class: "chat-send" }, field, button(i18n("Send"), submit)),
    ),
    refresh,
  }
}

/** replaces the children of a list, keeping keyboard focus on the same index */
export function patchList(list: HTMLElement, children: HTMLElement[]): void {
  const at = [...list.children].findIndex((c) => c.contains(document.activeElement))
  list.replaceChildren(...children)
  if (at >= 0) {
    const next = (list.children[Math.min(at, list.children.length - 1)] ??
      null) as HTMLElement | null
    quietFocus(next, { preventScroll: true })
  }
}
