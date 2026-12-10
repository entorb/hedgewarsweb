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

// Replaces the overlay content with one screen; focuses its first control (keyboard/gamepad nav).
export function show(screen: HTMLElement): void {
  const ui = document.getElementById("ui")
  if (!ui) return
  ui.replaceChildren(screen)
  screen.querySelector<HTMLElement>("button, select, input")?.focus()
}

export function clearUi(): void {
  document.getElementById("ui")?.replaceChildren()
}
