// View-only display toggles (uVariables cTagsMask, UIDisplay, autoCameraOn; uCommandHandlers
// chRotateTags / chRotateMask): reset per game, never read by the engine.
import { gfInvulnerable, htHealth, htName, htTeamName, htTransparent } from "../engine/consts.ts"

export type UiDisplay = "all" | "noTeams" | "none"

// no team names above the hogs: name and health only
const allTags = htName | htHealth
// uCommandHandlers.pas cTagsMasks / cTagsMasksNoHealth
const tagsMasks = [7, 0, 0, 0, 0, 4, 5, 6, 15, 8, 8, 8, 8, 12, 13, 14]
const tagsMasksNoHealth = [3, 0, 1, 2, 0, 0, 0, 0, 11, 8, 9, 10, 8, 8, 8, 8]

export const tagsFromFlags = (name: boolean, health: boolean): number =>
  (name ? htName : 0) | (health ? htHealth : 0)

export const viewState = {
  tagsMask: allTags,
  prevTagsMask: allTags,
  ui: "all" as UiDisplay,
  autoCamera: true,
  gearInfo: false, // isShowGearInfo
}

// uWorld.pas InitWorld: invulnerable games show no health tags
// `tags`: the user's tag defaults (settings), a subset of allTags
export function resetViewState(gameFlags: number, tags = allTags): void {
  viewState.tagsMask = tags & ((gameFlags & gfInvulnerable) === 0 ? 0xff : ~htHealth)
  viewState.prevTagsMask = viewState.tagsMask
  viewState.ui = "all"
  viewState.autoCamera = true
  viewState.gearInfo = false
}

interface Mods {
  precise: boolean
  switch: boolean
}

// Rotate Tags key: +Switch toggles translucency, +Precise cycles the tags, alone toggles all on/off
export function rotateTags(m: Mods, gameFlags: number): void {
  const v = viewState
  if (m.switch) {
    v.tagsMask ^= htTransparent
    v.prevTagsMask = (v.prevTagsMask & ~htTransparent) | (v.tagsMask & htTransparent)
  } else if (m.precise) {
    v.prevTagsMask = v.tagsMask
    const table = (gameFlags & gfInvulnerable) === 0 ? tagsMasks : tagsMasksNoHealth
    // the engine cycle tables still contain the team bit: team names are never shown
    v.tagsMask = (table[v.tagsMask] ?? allTags) & ~htTeamName
  } else if ((v.tagsMask & allTags) === 0) {
    v.tagsMask = v.prevTagsMask
    if ((gameFlags & gfInvulnerable) !== 0) v.tagsMask &= ~htHealth
  } else {
    v.prevTagsMask = v.tagsMask
    v.tagsMask &= ~allTags
  }
}

// Hide-bars key: +Precise +Switch hides the whole HUD, alone only the team bars
export function rotateMask(m: Mods): void {
  const target: UiDisplay = m.precise && m.switch ? "none" : "noTeams"
  viewState.ui = viewState.ui === target ? "all" : target
}

// text lines of a hog's tag, top to bottom (uGearsRender.pas:1235)
export function tagLines(name: string, health: number): string[] {
  const m = viewState.tagsMask
  return [(m & htName) === 0 ? "" : name, (m & htHealth) === 0 ? "" : String(health)].filter(
    (l) => l !== "",
  )
}
