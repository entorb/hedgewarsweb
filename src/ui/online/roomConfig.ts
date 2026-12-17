// Room game config (QTfrontend GameCFGWidget in a net room): the master edits it with the setup
// widgets and sends CFG entries (all on becoming master, else the changed ones); others see a summary.

import data from "virtual:hw-data"
import type { MapSettings } from "../../data/gameConfig.ts"
import { i18n } from "../../data/i18n.ts"
import { type CfgEntry, fromCfg, type NetConfigView, toCfg } from "../../data/netConfig.ts"
import { TMapGen } from "../../engine/types.ts"
import { el } from "../core/dom.ts"
import { savePrefs, state } from "../core/state.ts"
import {
  drawImagePreview,
  drawPreview,
  genPreview,
  PREVIEW_H,
  PREVIEW_W,
} from "../setup/mapPreview.ts"
import { buildSetup, mapPanel, rulesPanel } from "../setup/setup.ts"

const known = { maps: data.maps.map((m) => m.name), themes: data.themes }

/** room config as this client would play it (plus teams at RUN_GAME: data/netTeams.ts) */
export const roomConfig = (config: Map<string, string[]>): NetConfigView => fromCfg(config, known)

/** master by transfer: the setup widgets show the room config, not the local prefs */
function adoptRoomConfig(config: Map<string, string[]>): void {
  const { setup } = roomConfig(config)
  state.prefs.map = { ...setup.map }
  if (state.schemes.some((s) => s.name === setup.scheme.name)) {
    state.prefs.scheme = setup.scheme.name
  }
  if (state.weaponSets.some((w) => w.name === setup.weaponsName)) {
    state.prefs.weapons = setup.weaponsName ?? state.prefs.weapons
  }
  void savePrefs()
}

/**
 * all: send every own setup entry; changed: those differing from the last sent ones;
 * adopt: take the room config into the prefs and count it as sent (master by transfer)
 */
export type SyncMode = "all" | "changed" | "adopt"

/** sends own setup entries per SyncMode and stores them in config */
export function createConfigSync(
  config: Map<string, string[]>,
  send: (entry: CfgEntry) => void,
): (mode: SyncMode) => void {
  const sent = new Map<string, string>()
  return (mode) => {
    if (mode === "adopt") {
      adoptRoomConfig(config)
      for (const [name, values] of config) {
        sent.set(name, values.join("\n"))
      }
      return
    }
    const full = mode === "all"
    const setup = buildSetup()
    if (!setup) {
      return
    }
    for (const entry of toCfg(setup)) {
      const [name, values] = entry
      const key = values.join("\n")
      if (full || sent.get(name) !== key) {
        sent.set(name, key)
        config.set(name, values)
        send(entry)
      }
    }
  }
}

/** master: the new-game map and rules widgets on the local prefs; sync after every edit */
export function masterConfig(sync: () => void, again: () => void): HTMLElement {
  const later = (): void => {
    setTimeout(() => {
      void savePrefs()
      sync()
    })
  }
  const root = el(
    "div",
    { class: "room-config" },
    mapPanel(() => undefined),
    el("div", { class: "columns" }, ...rulesPanel(again)),
  )
  root.addEventListener("change", later)
  root.addEventListener("click", later)
  sync() // returning from the scheme/weapon editor
  return root
}

const kindNames: Record<number, string> = {
  [TMapGen.mgRandom]: i18n("Random map"),
  [TMapGen.mgMaze]: i18n("Random maze"),
  [TMapGen.mgPerlin]: i18n("Random perlin"),
  [TMapGen.mgForts]: i18n("Forts"),
}

/** others: read-only summary with map preview, refreshed from incoming CFG */
export function configSummary(config: Map<string, string[]>): {
  root: HTMLElement
  refresh: () => void
} {
  const canvas = el("canvas", { width: PREVIEW_W, height: PREVIEW_H, class: "preview" })
  const list = el("dl", { class: "room-config-summary", "aria-label": i18n("Room settings") })
  let drawn = ""
  let gen = 0
  const preview = (map: MapSettings): void => {
    const key = JSON.stringify(map)
    if (key === drawn) {
      return
    }
    drawn = key
    const g = ++gen
    if (map.map) {
      drawImagePreview(canvas, `data/Maps/${map.map}/preview.png`, () => g === gen)
      return
    }
    void genPreview(map).then((alpha) => {
      if (g === gen) {
        drawPreview(canvas, alpha)
      }
    })
  }
  const refresh = (): void => {
    const { setup, unsupported } = roomConfig(config)
    const { map } = setup
    const theme = el(
      "span",
      { class: "room-theme" },
      el("img", { src: `data/Themes/${map.theme}/icon.png`, alt: "", width: 24, height: 24 }),
      map.theme,
    )
    const rows: [string, string | HTMLElement][] = [
      [i18n("Map"), map.map?.replaceAll("_", " ") ?? kindNames[map.mapgen] ?? ""],
      [i18n("Background"), theme],
      [i18n("Scheme"), setup.scheme.name],
      [i18n("Weapons"), setup.weaponsName ?? ""],
    ]
    if (unsupported.length > 0) {
      rows.push([i18n("Not supported here"), unsupported.join(", ")])
    }
    list.replaceChildren(...rows.flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, v)]))
    preview(map)
  }
  refresh()
  const root = el(
    "fieldset",
    { class: "room-config" },
    el("legend", {}, i18n("Game")),
    canvas,
    list,
  )
  return { root, refresh }
}
