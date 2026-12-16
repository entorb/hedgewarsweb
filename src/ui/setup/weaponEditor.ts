// Weapon set editor (QTfrontend weapons.h): per weapon quantity, probability, delay and crate count.

import { i18n } from "../../data/i18n.ts"
import { tr } from "../../data/locale.ts"
import { defaultWeaponSets } from "../../data/presets.ts"
import {
  AMMO_FIELDS,
  ammoDigit,
  setAmmoDigit,
  uniqueName,
  type WeaponSet,
} from "../../data/rules.ts"
import { AmmozInit } from "../../engine/ammoz.ts"
import { TAmmoStrId } from "../../engine/types.ts"
import { actionBar, backButton, button, el, input, show } from "../core/dom.ts"
import { savePrefs, saveWeaponSets, state } from "../core/state.ts"
import { openAlert, openConfirm } from "../overlays/dialog.ts"

// generated enum: values are 0..n in key order
const sidNames = Object.keys(TAmmoStrId)

// as ammos.ts ammoName, but without the engine state that is only set up inside a game
const weaponName = (type: number): string =>
  tr(0, AmmozInit[type]?.NameId ?? 0) ||
  (sidNames[AmmozInit[type]?.NameId ?? 0]?.slice(3).replace(/([a-z])([A-Z])/gu, "$1 $2") ?? "")

function weaponRow(set: WeaponSet, index: number): HTMLElement {
  return el(
    "div",
    { class: "row weapon" },
    // Ammos_base.png: 4 frames of 32 px per row, frame = weapon - 1 (see .ammo-icon in style.css)
    el("span", {
      class: "ammo-icon",
      style: `background-image: url(data/Graphics/AmmoMenu/Ammos_base.png); background-position: -${(index % 4) * 32}px -${Math.floor(index / 4) * 32}px`,
    }),
    el("span", { class: "grow" }, weaponName(index + 1)),
    ...AMMO_FIELDS.map((field, f) =>
      el("input", {
        type: "number",
        min: 0,
        max: 9,
        value: ammoDigit(set.ammo, f, index),
        title: i18n(field),
        "aria-label": `${weaponName(index + 1)} ${i18n(field)}`,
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
    // the game needs a weapon set: keep at least one; built-in presets stay
    if (state.weaponSets.length <= 1) return
    if (presetOf()) {
      openAlert(i18n("Cannot delete default weapon set '%1'!", set.name))
      return
    }
    openConfirm({ title: i18n("Delete weapon set '%1'?", set.name), ok: i18n("Delete") }, () => {
      state.weaponSets.splice(selected, 1)
      if (!state.weaponSets.some((w) => w.name === state.prefs.weapons)) {
        state.prefs.weapons = state.weaponSets[0]?.name ?? ""
      }
      open(0)
    })
  }
  // looked up by the current name at click time: a renamed set has no preset to restore
  const presetOf = (): WeaponSet | undefined => defaultWeaponSets.find((d) => d.name === set.name)
  const reset = (): void => {
    const preset = presetOf()
    if (!preset) return
    Object.assign(set, structuredClone(preset))
    open(selected)
  }
  const resetBtn = button(i18n("Reset to default"), reset, { disabled: !presetOf() })
  const count = set.ammo.length / 4
  show(
    el(
      "section",
      { class: "menu wide", "aria-label": i18n("Edit weapon sets") },
      el("h1", {}, i18n("Weapon sets")),
      el(
        "div",
        { class: "row" },
        el(
          "select",
          {
            "aria-label": i18n("Weapon set"),
            onchange: (e) => open(Number((e.target as HTMLSelectElement).value)),
          },
          ...state.weaponSets.map((w, i) =>
            el("option", { value: i, selected: i === selected }, w.name),
          ),
        ),
        button(i18n("New"), () => {
          // Qt newWeaponsName: empty ammo store (all zero)
          const name = uniqueName(
            "New",
            state.weaponSets.map((w) => w.name),
          )
          state.weaponSets.push({ name, ammo: "0".repeat(set.ammo.length) })
          open(state.weaponSets.length - 1)
        }),
        button(i18n("Copy"), () => {
          const name = uniqueName(
            set.name,
            state.weaponSets.map((w) => w.name),
          )
          state.weaponSets.push({ ...set, name })
          open(state.weaponSets.length - 1)
        }),
        button(i18n("Delete"), remove, { disabled: state.weaponSets.length <= 1 }),
        resetBtn,
      ),
      input(i18n("Name"), set.name, rename, { maxlength: 40 }),
      el(
        "div",
        { class: "row weapon head" },
        el("span", { class: "grow" }, i18n("Quantity 9 = unlimited")),
        ...AMMO_FIELDS.map((f) => el("span", {}, i18n(f).slice(0, 5))),
      ),
      el(
        "div",
        { class: "weapons" },
        ...Array.from({ length: count }, (_, i) => weaponRow(set, i)),
      ),
      actionBar(
        backButton(() => {
          void saveWeaponSets()
          void savePrefs() // renames/deletes change prefs.weapons
          onBack()
        }),
      ),
    ),
  )
}
