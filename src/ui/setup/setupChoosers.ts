// Setup choosers: image-only chooser with dice (team editor, map background), item grids,
// static maps, and the scheme-to-weapon-set match (gamecfgwidget.cpp).

import { i18n } from "../../data/i18n.ts"
import { button, el } from "../core/dom.ts"
import { state } from "../core/state.ts"

export interface PickerProps {
  label: string
  options: readonly string[]
  value: string
  set: (v: string) => void
  preview: (v: string) => HTMLElement
  roll?: () => void
}

// Qt dice button: re-roll one item (pageeditteam.cpp btnRandom*)
export const dice = (title: string, roll: () => void): HTMLButtonElement =>
  button("\u{1F3B2}", roll, { title, "aria-label": title })

// Image-only chooser: the current image opens a grid of all choices (Qt: combo box with names)
export function imageChooser({
  label,
  options,
  value,
  set,
  preview,
  roll,
}: PickerProps): HTMLElement {
  let cur = preview(value)
  const name = el("span", { class: "sr-only" }, value)
  const details = el("details", { class: "image-chooser" })
  const items = options.map((o) => ({ value: o, title: o, content: preview(o) }))
  const summary = el("summary", { title: value }, el("span", {}, label), cur, name)
  details.append(
    summary,
    itemGrid(items, value, (v) => {
      set(v)
      const next = preview(v)
      cur.replaceWith(next)
      cur = next
      name.textContent = v
      if (summary.hasAttribute("title")) summary.title = v // tooltips may be off in settings
      details.open = false
    }),
  )
  return el("div", { class: "row" }, details, roll && dice(i18n("Randomize %1", label), roll))
}

export interface GridItem {
  value: string
  title: string
  content: HTMLElement
}

// Focusable button grid (map and hat choosers); `onPick` runs after the selection mark moved
export function itemGrid(
  items: readonly GridItem[],
  current: string,
  onPick: (value: string) => void,
  cls = "item-grid",
): HTMLElement {
  const grid = el("div", { class: cls })
  const mark = (value: string): void => {
    for (const b of grid.children) {
      const on = (b as HTMLElement).dataset.value === value
      b.classList.toggle("on", on)
      b.setAttribute("aria-pressed", String(on))
    }
  }
  grid.append(
    ...items.map((it) => {
      const b = button(
        "",
        () => {
          mark(it.value)
          onPick(it.value)
        },
        { class: "item-btn", title: it.title, "aria-label": it.title, "data-value": it.value },
      )
      b.append(it.content)
      return b
    }),
  )
  mark(current)
  return grid
}

// generated kinds have example images (public/map-examples, scripts: mapExamples.gen.test.ts)
const kindImage: Record<string, string> = {
  "gen:0": "random",
  "gen:1": "maze",
  "gen:2": "perlin",
  "gen:4": "forts",
}
const thumb = (kind: string): HTMLElement =>
  el("img", {
    src: kind.startsWith("map:")
      ? `data/Maps/${kind.slice(4)}/preview.png`
      : `map-examples/${kindImage[kind]}.png`,
    alt: "",
    width: 128,
    height: 64,
    loading: "lazy",
  })

// QTfrontend mapContainer: generated kinds and static maps as named thumbnails, collapsed so images load on demand
export function mapChooser(
  label: string,
  kinds: readonly (readonly [value: string, text: string])[],
  current: string,
  onPick: (kind: string, rolled: boolean) => void,
): HTMLElement {
  let rolled = false
  const text = (v: string): string => kinds.find(([k]) => k === v)?.[1] ?? v
  // images only in the open grid; the closed chooser shows the name like a select
  const name = el("span", { class: "map-name" }, text(current))
  const details = el("details", { class: "image-chooser map-chooser" })
  const items = kinds.map(([value, title]) => ({
    value,
    title,
    content: el("span", { class: "map-item" }, thumb(value), el("small", {}, title)),
  }))
  const grid = itemGrid(items, current, (v) => {
    name.textContent = text(v)
    details.open = false
    onPick(v, rolled)
  })
  details.append(el("summary", {}, el("span", {}, label), name), grid)
  const roll = (): void => {
    const others = [...grid.children].filter((b) => !b.classList.contains("on"))
    rolled = true
    ;(others[Math.floor(Math.random() * others.length)] as HTMLElement | undefined)?.click()
    rolled = false
  }
  return el("div", { class: "row" }, details, dice(i18n("Randomize %1", label), roll))
}

// gamecfgwidget.cpp:664 a scheme auto-selects the weapon set of the same name (Qt only while
// "lock" is checked; the web port always does, other schemes keep the current set)
export function weaponForScheme(scheme: string): string | undefined {
  return state.weaponSets.find((w) => w.name === scheme)?.name
}
