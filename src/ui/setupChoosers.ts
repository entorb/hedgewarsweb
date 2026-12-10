// Setup choosers (QTfrontend themeprompt.cpp, gamecfgwidget.cpp bindEntries): theme grid with
// icons plus random button, and the scheme-to-weapon-set lock.
import data from "virtual:hw-data"
import { button, checkbox, el, select } from "./dom.ts"
import { state } from "./state.ts"

const themeIcon = (t: string): string => `data/Themes/${t}/icon.png`

// Grid of theme icon buttons; `current` is the selected theme, `onPick` gets the new one.
export function themeChooser(current: string, onPick: (theme: string) => void): HTMLElement {
  let selected = current
  const grid = el("div", { class: "theme-grid" })
  const label = el("span", {}, "")
  const draw = (): void => {
    label.textContent = selected
    grid.replaceChildren(
      ...data.themes.map((t) =>
        button(
          "",
          () => {
            selected = t
            onPick(t)
            draw()
          },
          {
            class: t === selected ? "theme-btn on" : "theme-btn",
            title: t,
            "aria-label": `Theme ${t}`,
            "aria-pressed": t === selected,
          },
        ),
      ),
    )
    const btns = grid.children
    data.themes.forEach((t, i) => {
      btns[i]?.append(el("img", { src: themeIcon(t), alt: "", width: 24, height: 24 }))
    })
  }
  const random = button("Random theme", () => {
    selected = data.themes[Math.floor(Math.random() * data.themes.length)] ?? selected
    onPick(selected)
    draw()
  })
  draw()
  return el("div", { class: "theme-chooser" }, el("div", { class: "row" }, label, random), grid)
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

// QTfrontend mapContainer: static maps as preview thumbnails, collapsed so images load on demand
export function mapChooser(
  current: string | undefined,
  onPick: (map: string) => void,
): HTMLElement {
  const items = data.maps.map((m) => ({
    value: m.name,
    title: m.name.replaceAll("_", " "),
    content: el("img", {
      src: `data/Maps/${m.name}/preview.png`,
      alt: "",
      width: 64,
      height: 32,
      loading: "lazy",
    }),
  }))
  return el(
    "details",
    { class: "map-chooser" },
    el("summary", {}, "Choose static map"),
    itemGrid(items, current ?? "", onPick),
  )
}

// gamecfgwidget.cpp:664 a scheme auto-selects the weapon set of the same name while locked
export function weaponForScheme(scheme: string): string | undefined {
  return state.weaponSets.find((w) => w.name === scheme)?.name
}

export function rulesSelects(again: () => void): HTMLElement[] {
  const apply = (scheme: string): void => {
    const w = state.prefs.bindWeapons === false ? undefined : weaponForScheme(scheme)
    if (w) {
      state.prefs.weapons = w
      again()
    }
  }
  return [
    select(
      "Scheme",
      state.schemes.map((s) => s.name),
      state.prefs.scheme,
      (v) => {
        state.prefs.scheme = v
        apply(v)
      },
    ),
    checkbox("Lock weapon set to scheme", state.prefs.bindWeapons !== false, (v) => {
      state.prefs.bindWeapons = v
      if (v) apply(state.prefs.scheme)
    }),
  ]
}
