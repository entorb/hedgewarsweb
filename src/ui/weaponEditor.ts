// Weapon set editor (QTfrontend weapons.h): per weapon quantity, probability, delay and crate count.

import { defaultWeaponSets } from "../data/presets.ts"
import { AMMO_FIELDS, ammoDigit, setAmmoDigit, uniqueName, type WeaponSet } from "../data/rules.ts"
import { AmmozInit } from "../engine/ammoz.ts"
import { TAmmoStrId } from "../engine/types.ts"
import { button, el, input, show } from "./dom.ts"
import { savePrefs, saveWeaponSets, state } from "./state.ts"

// shortcut: English names from the TAmmoStrId enum ("sidClusterBomb" → "Cluster Bomb"), as ammos.ts ammoName
// but without the engine state that is only set up inside a game
const weaponName = (type: number): string =>
  TAmmoStrId[AmmozInit[type]?.NameId ?? 0]?.slice(3).replace(/([a-z])([A-Z])/gu, "$1 $2") ?? ""

function weaponRow(set: WeaponSet, index: number): HTMLElement {
  return el(
    "div",
    { class: "row weapon" },
    el("span", { class: "grow" }, weaponName(index + 1)),
    ...AMMO_FIELDS.map((field, f) =>
      el("input", {
        type: "number",
        min: 0,
        max: 9,
        value: ammoDigit(set.ammo, f, index),
        title: field,
        "aria-label": `${weaponName(index + 1)} ${field}`,
        oninput: (e) => {
          const v = (e.target as HTMLInputElement).valueAsNumber
          if (!Number.isNaN(v)) set.ammo = setAmmoDigit(set.ammo, f, index, v)
        },
      }),
    ),
  )
}

export function showWeaponEditor(onBack: () => void, selected = 0): void {
  const set = state.weaponSets[selected] ?? state.weaponSets[0]
  if (!set) return
  const open = (i: number): void => showWeaponEditor(onBack, i)
  const rename = (v: string): void => {
    const name = v.trim()
    if (name && !state.weaponSets.some((w) => w !== set && w.name === name)) {
      // the setup screen refers to the chosen set by name
      if (state.prefs.weapons === set.name) state.prefs.weapons = name
      set.name = name
      resetBtn.disabled = !presetOf()
    }
  }
  const remove = (): void => {
    // the game needs a weapon set: keep at least one
    if (state.weaponSets.length > 1) {
      state.weaponSets.splice(selected, 1)
      if (!state.weaponSets.some((w) => w.name === state.prefs.weapons)) {
        state.prefs.weapons = state.weaponSets[0]?.name ?? ""
      }
    }
    open(0)
  }
  // looked up by the current name at click time: a renamed set has no preset to restore
  const presetOf = (): WeaponSet | undefined => defaultWeaponSets.find((d) => d.name === set.name)
  const reset = (): void => {
    const preset = presetOf()
    if (!preset) return
    Object.assign(set, structuredClone(preset))
    open(selected)
  }
  const resetBtn = button("Reset to default", reset, { disabled: !presetOf() })
  const count = set.ammo.length / 4
  show(
    el(
      "section",
      { class: "menu wide", "aria-label": "Edit weapon sets" },
      el("h1", {}, "Weapon sets"),
      el(
        "div",
        { class: "row" },
        el(
          "select",
          {
            "aria-label": "Weapon set",
            onchange: (e) => open(Number((e.target as HTMLSelectElement).value)),
          },
          ...state.weaponSets.map((w, i) =>
            el("option", { value: i, selected: i === selected }, w.name),
          ),
        ),
        button("Copy", () => {
          const name = uniqueName(
            set.name,
            state.weaponSets.map((w) => w.name),
          )
          state.weaponSets.push({ ...set, name })
          open(state.weaponSets.length - 1)
        }),
        button("Delete", remove, { disabled: state.weaponSets.length <= 1 }),
        resetBtn,
      ),
      input("Name", set.name, rename, { maxlength: 40 }),
      el(
        "div",
        { class: "row weapon head" },
        el("span", { class: "grow" }, "Quantity 9 = unlimited"),
        ...AMMO_FIELDS.map((f) => el("span", {}, f.slice(0, 5))),
      ),
      el(
        "div",
        { class: "weapons" },
        ...Array.from({ length: count }, (_, i) => weaponRow(set, i)),
      ),
      button("Back", () => {
        void saveWeaponSets()
        void savePrefs() // renames/deletes change prefs.weapons
        onBack()
      }),
    ),
  )
}
