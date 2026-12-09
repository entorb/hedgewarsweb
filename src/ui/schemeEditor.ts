// Scheme editor (QTfrontend/ui/page/pageeditscheme + gameSchemeModel.cpp): flags and numeric rules.
import { defaultSchemes, type Scheme } from "../data/presets.ts"
import { uniqueName } from "../data/rules.ts"
import { button, checkbox, el, input, select, show } from "./dom.ts"
import { savePrefs, saveSchemes, state } from "./state.ts"

type BoolKey = { [K in keyof Scheme]: Scheme[K] extends boolean ? K : never }[keyof Scheme]
type NumKey = { [K in keyof Scheme]: Scheme[K] extends number ? K : never }[keyof Scheme]

const flags: readonly (readonly [BoolKey, string])[] = [
  ["switchhog", "Switch hedgehog before turn ends"],
  ["divteams", "Divide teams (two sides)"],
  ["solidland", "Indestructible land"],
  ["border", "Add border"],
  ["bottomborder", "Add bottom border"],
  ["lowgrav", "Low gravity"],
  ["laser", "Laser sight"],
  ["invulnerability", "Invulnerable hedgehogs"],
  ["vampiric", "Vampiric attacks"],
  ["karma", "Karma (shared damage)"],
  ["artillery", "Artillery mode"],
  ["randomorder", "Random hedgehog order"],
  ["king", "King mode"],
  ["placehog", "Place hedgehogs manually"],
  ["resethealth", "Reset health each round"],
  ["sharedammo", "Share ammo in clan"],
  ["perhogammo", "Ammo per hedgehog"],
  ["resetweps", "Reset weapons each round"],
  ["infattack", "Unlimited attacks"],
  ["tagteam", "Tag team"],
  ["aisurvival", "AI survival mode"],
  ["disablegirders", "Disable girders"],
  ["disablelandobjects", "Disable land objects"],
  ["disablewind", "No wind"],
  ["morewind", "More wind"],
]

// [key, label, min, max]; limits follow the Qt scheme editor
const numbers: readonly (readonly [NumKey, string, number, number])[] = [
  ["damagefactor", "Damage modifier %", 10, 300],
  ["turntime", "Turn time (s)", 1, 99],
  ["health", "Initial health", 1, 200],
  ["suddendeath", "Sudden death turns", 0, 50],
  ["waterrise", "Water rise", 0, 100],
  ["healthdecrease", "Health decrease", 0, 100],
  ["caseprobability", "Crate drop chance", 0, 9],
  ["healthprobability", "Health crate chance %", 0, 100],
  ["healthcaseamount", "Health crate amount", 5, 200],
  ["minesnum", "Mines", 0, 80],
  ["minestime", "Mine timer (s, -1 random)", -1, 5],
  ["minedudpct", "Dud mines %", 0, 100],
  ["explosives", "Explosives", 0, 80],
  ["airmines", "Air mines", 0, 80],
  ["ropepct", "Rope length %", 25, 999],
  ["getawaytime", "Get away time %", 0, 999],
]

const worldEdges = ["Normal", "Wrap", "Bounce", "Sea"].map((t, i) => [String(i), t] as const)

function numberField(scheme: Scheme, [key, label, min, max]: (typeof numbers)[number]) {
  return input(
    label,
    String(scheme[key]),
    (v) => {
      scheme[key] = Math.min(max, Math.max(min, Math.trunc(Number(v)) || 0))
    },
    { type: "number", min, max },
  )
}

function newScheme(from: Scheme): Scheme {
  const name = uniqueName(
    from.name,
    state.schemes.map((s) => s.name),
  )
  return { ...structuredClone(from), name }
}

export function showSchemeEditor(onBack: () => void, selected = 0): void {
  const scheme = state.schemes[selected] ?? state.schemes[0]
  if (!scheme) return
  const open = (i: number): void => showSchemeEditor(onBack, i)
  const back = (): void => {
    void saveSchemes()
    void savePrefs() // renames/deletes change prefs.scheme
    onBack()
  }
  const rename = (v: string): void => {
    const name = v.trim()
    if (name && !state.schemes.some((s) => s !== scheme && s.name === name)) {
      // the setup screen refers to the chosen scheme by name
      if (state.prefs.scheme === scheme.name) state.prefs.scheme = name
      scheme.name = name
      resetBtn.disabled = !presetOf()
    }
  }
  const remove = (): void => {
    // the game needs a scheme: keep at least one
    if (state.schemes.length > 1) {
      state.schemes.splice(selected, 1)
      if (!state.schemes.some((s) => s.name === state.prefs.scheme)) {
        state.prefs.scheme = state.schemes[0]?.name ?? ""
      }
    }
    open(0)
  }
  // looked up by the current name at click time: a renamed scheme has no preset to restore
  const presetOf = (): Scheme | undefined => defaultSchemes.find((d) => d.name === scheme.name)
  const reset = (): void => {
    const preset = presetOf()
    if (!preset) return
    Object.assign(scheme, structuredClone(preset))
    open(selected)
  }
  const resetBtn = button("Reset to default", reset, { disabled: !presetOf() })
  show(
    el(
      "section",
      { class: "menu wide", "aria-label": "Edit schemes" },
      el("h1", {}, "Schemes"),
      el(
        "div",
        { class: "row" },
        select(
          "Scheme",
          state.schemes.map((s, i) => [String(i), s.name] as const),
          String(selected),
          (v) => open(Number(v)),
        ),
        button("Copy", () => {
          state.schemes.push(newScheme(scheme))
          open(state.schemes.length - 1)
        }),
        button("Delete", remove, { disabled: state.schemes.length <= 1 }),
        resetBtn,
      ),
      input("Name", scheme.name, rename, { maxlength: 40 }),
      el(
        "div",
        { class: "columns" },
        el(
          "fieldset",
          {},
          el("legend", {}, "Rules"),
          ...flags.map(([k, label]) =>
            checkbox(label, scheme[k], (v) => {
              scheme[k] = v
            }),
          ),
        ),
        el(
          "fieldset",
          {},
          el("legend", {}, "Values"),
          ...numbers.map((n) => numberField(scheme, n)),
          select("World edge", worldEdges, String(scheme.worldedge), (v) => {
            scheme.worldedge = Number(v)
          }),
        ),
      ),
      button("Back", back),
    ),
  )
}
