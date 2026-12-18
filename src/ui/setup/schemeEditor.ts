// Scheme editor (QTfrontend/ui/page/pageeditscheme + gameSchemeModel.cpp): flags and numeric rules.
import { i18n } from "../../data/i18n.ts"
import { defaultSchemes, type Scheme } from "../../data/presets.ts"
import { uniqueName } from "../../data/rules.ts"
import { actionBar, backButton, button, checkbox, el, input, select, show } from "../core/dom.ts"
import { savePrefs, saveSchemes, state } from "../core/state.ts"
import { openAlert, openConfirm } from "../overlays/dialog.ts"

type BoolKey = { [K in keyof Scheme]: Scheme[K] extends boolean ? K : never }[keyof Scheme]
type NumKey = { [K in keyof Scheme]: Scheme[K] extends number ? K : never }[keyof Scheme]

const flags: readonly (readonly [BoolKey, string, string])[] = [
  ["switchhog", "Switch hedgehog before turn ends", "Select a hedgehog at the beginning of a turn"],
  ["divteams", "Divide teams (two sides)", "Each clan starts in its own part of the terrain."],
  ["solidland", "Indestructible land", "Land can not be destroyed by most weapons."],
  ["border", "Add border", "Add an indestructible border around the terrain"],
  ["bottomborder", "Add bottom border", "Add an indestructible border along the bottom"],
  ["lowgrav", "Low gravity", "Lower gravity"],
  ["laser", "Laser sight", "Assisted aiming with laser sight"],
  ["invulnerability", "Invulnerable hedgehogs", "All hogs have a personal forcefield"],
  ["vampiric", "Vampiric attacks", "Gain 80% of the damage you do back in health"],
  ["karma", "Karma (shared damage)", "Share your opponents pain, share their damage"],
  [
    "artillery",
    "Artillery mode",
    "Your hogs are unable to move, put your artillery skills to the test",
  ],
  ["randomorder", "Random hedgehog order", "Order of play is random instead of in room order."],
  ["king", "King mode", "Play with a King. If he dies, your side dies."],
  [
    "placehog",
    "Place hedgehogs manually",
    "Take turns placing your hedgehogs before the start of play.",
  ],
  [
    "resethealth",
    "Reset health each round",
    "All (living) hedgehogs are fully restored at the end of turn",
  ],
  ["sharedammo", "Share ammo in clan", "Ammo is shared between all teams that share a colour."],
  [
    "perhogammo",
    "Ammo per hedgehog",
    "Each hedgehog has its own ammo. It does not share with the team.",
  ],
  ["resetweps", "Reset weapons each round", "Weapons are reset to starting values each turn."],
  ["infattack", "Unlimited attacks", "Attacking does not end your turn."],
  ["tagteam", "Tag team", "Teams in each clan take successive turns sharing their turn time."],
  ["aisurvival", "AI survival mode", "AI respawns on death."],
  ["disablegirders", "Disable girders", "Disable girders when generating random maps."],
  [
    "disablelandobjects",
    "Disable land objects",
    "Disable land objects when generating random maps.",
  ],
  ["disablewind", "No wind", "You will not have to worry about wind anymore."],
  ["morewind", "More wind", "Wind will affect almost everything."],
]

// [key, label, min, max, help]; limits follow the Qt scheme editor
const numbers: readonly (readonly [NumKey, string, number, number, string])[] = [
  ["damagefactor", "Damage modifier %", 10, 300, "Overall damage and knockback in percent"],
  ["turntime", "Turn time (s)", 1, 99, "Turn time in seconds"],
  ["health", "Initial health", 1, 200, "Initial health of hedgehogs"],
  [
    "suddendeath",
    "Sudden death turns",
    0,
    50,
    "How many rounds have to be played before Sudden Death begins",
  ],
  [
    "waterrise",
    "Water rise",
    0,
    100,
    "How much the water rises per turn while in Sudden Death. Set to 0 along with Sudden Death Health Decrease to disable Sudden Death.",
  ],
  [
    "healthdecrease",
    "Health decrease",
    0,
    100,
    "How much health hedgehogs lose per turn while in Sudden Death, down to 1 health. Set to 0 along with Sudden Death Water Rise to disable Sudden Death.",
  ],
  ["caseprobability", "Crate drop chance", 0, 9, "Likelihood of a crate dropping before a turn"],
  [
    "healthprobability",
    "Health crate chance %",
    0,
    100,
    "Likelihood of a dropped crate being a health crate. All other crates will be weapon or utility crates.",
  ],
  ["healthcaseamount", "Health crate amount", 5, 200, "Health bonus for collecting a health crate"],
  [
    "minesnum",
    "Mines",
    0,
    80,
    "Average number of mines to be placed a medium-sized island map. This number will be scaled for other maps.",
  ],
  [
    "minestime",
    "Mine timer (s, -1 random)",
    -1,
    5,
    "Detonation timer of mines. The random timer lies between 0 and 5 seconds. The timer of air mines will be a quarter of the mines timer.",
  ],
  [
    "minedudpct",
    "Dud mines %",
    0,
    100,
    "Likelihood of a mine being a dud. Does not affect mines placed by hedgehogs.",
  ],
  [
    "explosives",
    "Explosives",
    0,
    80,
    "Average number of barrels to be placed a medium-sized island map. This number will be scaled for other maps.",
  ],
  [
    "airmines",
    "Air mines",
    0,
    80,
    "Average number of air mines to be placed a medium-sized island map. This number will be scaled for other maps.",
  ],
  ["ropepct", "Rope length %", 25, 999, "Maximum rope length in percent"],
  ["getawaytime", "Get away time %", 0, 999, "Time you get after an attack"],
]

// Qt pagescheme.cpp icons: res/btn<name>.png per rule, res/icon<name>.png per value
const flagIcons: Record<BoolKey, string> = {
  switchhog: "SwitchHog",
  divteams: "TeamsDivide",
  solidland: "Solid",
  border: "Border",
  bottomborder: "BottomBorder",
  lowgrav: "LowGravity",
  laser: "LaserSight",
  invulnerability: "Invulnerable",
  vampiric: "Vampiric",
  karma: "Karma",
  artillery: "Artillery",
  randomorder: "RandomOrder",
  king: "King",
  placehog: "PlaceHog",
  resethealth: "ResetHealth",
  sharedammo: "SharedAmmo",
  perhogammo: "PerHogAmmo",
  resetweps: "ResetWeps",
  infattack: "InfAttack",
  tagteam: "TagTeam",
  aisurvival: "AISurvival",
  disablegirders: "DisableGirders",
  disablelandobjects: "DisableLandObjects",
  disablewind: "NoWind",
  morewind: "MoreWind",
}
const numberIcons: Partial<Record<NumKey, string>> = {
  damagefactor: "Damage",
  turntime: "Time",
  health: "InitHealth",
  suddendeath: "SuddenDeathTime",
  waterrise: "SuddenDeathWater",
  healthdecrease: "SuddenDeath",
  caseprobability: "Box",
  healthprobability: "HealthPercent",
  healthcaseamount: "Health",
  minesnum: "Mine",
  minestime: "MineTime",
  minedudpct: "Dud",
  explosives: "Explosive",
  airmines: "AirMine",
  ropepct: "Rope",
  getawaytime: "Time",
}
/** icon in front of the label text (after a checkbox) */
function withIcon(label: HTMLLabelElement, file: string | undefined): HTMLLabelElement {
  if (file) {
    label
      .querySelector("span")
      ?.before(el("img", { class: "rule-icon", src: `data/Frontend/${file}.png`, alt: "" }))
  }
  return label
}

// help texts: Qt pagescheme.cpp whatsThis
const worldEdges = ["Normal", "Wrap", "Bounce", "Sea"].map((t, i) => [String(i), i18n(t)] as const)

function numberField(scheme: Scheme, [key, label, min, max, help]: (typeof numbers)[number]) {
  const icon = numberIcons[key]
  const field = input(
    i18n(label),
    String(scheme[key]),
    (v) => {
      scheme[key] = Math.min(max, Math.max(min, Math.trunc(Number(v)) || 0))
    },
    { type: "number", min, max, title: i18n(help) },
  )
  return withIcon(field, icon && `icon${icon}`)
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
    // the game needs a scheme: keep at least one; built-in presets stay (Qt: default schemes)
    if (state.schemes.length <= 1) return
    if (presetOf()) {
      openAlert(i18n("Cannot delete default scheme '%1'!", scheme.name))
      return
    }
    openConfirm({ title: i18n("Delete scheme '%1'?", scheme.name), ok: i18n("Delete") }, () => {
      state.schemes.splice(selected, 1)
      if (!state.schemes.some((s) => s.name === state.prefs.scheme)) {
        state.prefs.scheme = state.schemes[0]?.name ?? ""
      }
      open(0)
    })
  }
  // looked up by the current name at click time: a renamed scheme has no preset to restore
  const presetOf = (): Scheme | undefined => defaultSchemes.find((d) => d.name === scheme.name)
  const reset = (): void => {
    const preset = presetOf()
    if (!preset) return
    Object.assign(scheme, structuredClone(preset))
    open(selected)
  }
  const resetBtn = button(i18n("Reset to default"), reset, { disabled: !presetOf() })
  show(
    el(
      "section",
      { class: "menu wide", "aria-label": i18n("Edit schemes") },
      el("h1", {}, i18n("Schemes")),
      el(
        "div",
        { class: "row picker-row" },
        select(
          i18n("Scheme"),
          state.schemes.map((s, i) => [String(i), s.name] as const),
          String(selected),
          (v) => open(Number(v)),
        ),
        button(i18n("New"), () => {
          // Qt GameSchemeModel::insertRows(-1): the default scheme values under the name "New"
          const base = defaultSchemes[0] ?? scheme
          state.schemes.push(newScheme({ ...base, name: "New" }))
          open(state.schemes.length - 1)
        }),
        button(i18n("Copy"), () => {
          state.schemes.push(newScheme(scheme))
          open(state.schemes.length - 1)
        }),
        button(i18n("Delete"), remove, { disabled: state.schemes.length <= 1 }),
        resetBtn,
      ),
      input(i18n("Name"), scheme.name, rename, { maxlength: 40 }),
      el(
        "div",
        { class: "columns" },
        el(
          "fieldset",
          {},
          el("legend", {}, i18n("Rules")),
          ...flags.map(([k, label, help]) =>
            Object.assign(
              withIcon(
                checkbox(i18n(label), scheme[k], (v) => {
                  scheme[k] = v
                }),
                `btn${flagIcons[k]}`,
              ),
              { title: i18n(help) },
            ),
          ),
        ),
        el(
          "fieldset",
          {},
          el("legend", {}, i18n("Values")),
          ...numbers.map((n) => numberField(scheme, n)),
          Object.assign(
            select(i18n("World edge"), worldEdges, String(scheme.worldedge), (v) => {
              scheme.worldedge = Number(v)
            }),
            { title: i18n("Affects the left and right boundaries of the map") },
          ),
        ),
      ),
      actionBar(backButton(back)),
    ),
  )
}
