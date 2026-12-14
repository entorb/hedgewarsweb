import { i18n } from "../data/i18n.ts"
import { quietFocus } from "./menuAudio.ts"
import { state } from "./state.ts"

// Tiny DOM builder for the HTML overlay screens (no innerHTML: team names are user input).
type Props = Record<string, string | number | boolean | ((e: Event) => void)>
type Child = Node | string | null | undefined | false

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (k === "title" && !state.settings.tooltips) continue
    if (typeof v === "function") node.addEventListener(k.slice(2), v)
    else if (typeof v === "boolean") node.toggleAttribute(k, v)
    else node.setAttribute(k, String(v))
  }
  for (const c of children) if (c) node.append(c)
  return node
}

export const button = (label: string, onClick: () => void, props: Props = {}): HTMLButtonElement =>
  el("button", { type: "button", onclick: onClick, ...props }, label)

// Icon-only button; the label stays for screen readers, tooltip and gamepad Back lookup
export const iconButton = (
  icon: string,
  label: string,
  onClick: () => void,
  props: Props = {},
): HTMLButtonElement =>
  button(icon, onClick, {
    title: label,
    "aria-label": label,
    ...props,
    class: `icon-btn ${props.class ?? ""}`.trim(),
  })

export const backButton = (onClick: () => void): HTMLButtonElement =>
  iconButton("\u2190", i18n("Back"), onClick)

export function select(
  label: string,
  options: readonly (string | readonly [value: string, text: string])[],
  value: string,
  onChange: (value: string) => void,
): HTMLLabelElement {
  const sel = el(
    "select",
    { onchange: (e) => onChange((e.target as HTMLSelectElement).value) },
    ...options.map((o) => {
      const [v, t] = typeof o === "string" ? [o, o] : o
      return el("option", { value: v, selected: v === value }, t)
    }),
  )
  return el("label", {}, el("span", {}, label), sel)
}

export function input(
  label: string,
  value: string,
  onInput: (value: string) => void,
  props: Props = {},
): HTMLLabelElement {
  const field = el("input", {
    value,
    oninput: (e) => onInput((e.target as HTMLInputElement).value),
    ...props,
  })
  return el("label", {}, el("span", {}, label), field)
}

export function checkbox(label: string, checked: boolean, onChange: (v: boolean) => void) {
  const box = el("input", {
    type: "checkbox",
    checked,
    onchange: (e) => onChange((e.target as HTMLInputElement).checked),
  })
  return el("label", { class: "check" }, box, el("span", {}, label))
}

// main menu and pause menu: feedback goes to the project's GitHub issues
export const reportButton = (): HTMLButtonElement =>
  button(i18n("Bug / Idea"), () =>
    globalThis.open("https://github.com/entorb/hedgewarsweb/issues", "_blank", "noopener"),
  )

// Bottom bar of a screen, Back first (left); sticky so it stays reachable on small screens
export const actionBar = (...buttons: HTMLElement[]): HTMLDivElement =>
  el("div", { class: "actions" }, ...buttons)

const controls = (root: Element): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>("button, select, input"),
]

// Replaces the overlay content with one screen. A redraw of the same screen keeps the focus on
// the control at the same position, else the main action or first control gets it
// (keyboard/gamepad nav); silently, so a click does not play the focus sound twice.
export function show(screen: HTMLElement): void {
  const ui = document.getElementById("ui")
  if (!ui) return
  const old = ui.querySelector(".menu")
  const label = screen.getAttribute("aria-label")
  const at =
    old && label && old.getAttribute("aria-label") === label
      ? controls(old).indexOf(document.activeElement as HTMLElement)
      : -1
  ui.replaceChildren(screen)
  const list = controls(screen)
  quietFocus(
    at >= 0
      ? list[Math.min(at, list.length - 1)]
      : (screen.querySelector<HTMLElement>(".primary:not(:disabled)") ?? list[0]),
  )
}

// Device capability check: pointer: coarse = touch screen. Here rather than in touchControls.ts,
// which imports this file (a cycle biome rejects).
export const isTouchDevice = (): boolean => matchMedia("(pointer: coarse)").matches

export function clearUi(): void {
  document.getElementById("ui")?.replaceChildren()
}
