import { beforeEach, expect, it } from "vitest"
import { gfInvulnerable, htHealth, htName, htTeamName, htTransparent } from "../engine/consts.ts"
import { resetViewState, rotateMask, rotateTags, tagLines, viewState } from "./viewState.ts"

const none = { precise: false, switch: false }

beforeEach(() => resetViewState(0))

it("tag key toggles all tags and restores the previous set", () => {
  rotateTags(none, 0)
  expect(viewState.tagsMask).toBe(0)
  expect(tagLines("T", "N", 5)).toEqual([])
  rotateTags(none, 0)
  expect(viewState.tagsMask).toBe(htTeamName | htName | htHealth)
})

it("precise cycles tags, switch toggles translucency", () => {
  const cycle = { precise: true, switch: false }
  const seen = [viewState.tagsMask]
  for (let i = 0; i < 5; i++) {
    rotateTags(cycle, 0)
    seen.push(viewState.tagsMask)
  }
  expect(seen).toEqual([7, 6, 5, 4, 0, 7])
  rotateTags({ precise: false, switch: true }, 0)
  expect(viewState.tagsMask & htTransparent).not.toBe(0)
})

it("invulnerable games start without health tags", () => {
  resetViewState(gfInvulnerable)
  expect(tagLines("T", "N", 5)).toEqual(["T", "N"])
})

it("hide key toggles team bars, with precise + switch the whole HUD", () => {
  rotateMask(none)
  expect(viewState.ui).toBe("noTeams")
  rotateMask({ precise: true, switch: true })
  expect(viewState.ui).toBe("none")
  rotateMask({ precise: true, switch: true })
  expect(viewState.ui).toBe("all")
})
