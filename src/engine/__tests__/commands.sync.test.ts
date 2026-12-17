// Command path vs uCommands.pas:84 ParseCommand and uCommandHandlers.pas (chSlot :456, chSetWeapon :480,
// chNextTurn :383), uAmmos.pas:80 AddAmmoStore, init-only commands (isDeveloperMode, hwengine.pas:465).
import { beforeEach, describe, expect, it } from "vitest"
import { curGear, setupGame, waitTurn } from "../../testing/scenario.ts"
import { GetAmmoEntry } from "../ammos.ts"
import { ParseCommand } from "../commands.ts"
import { AMMO_INFINITE, gfPlaceHog, gmLeft, gmSlot, gmWeapon } from "../consts.ts"
import { hw } from "../fixed.ts"
import type { TGear } from "../gears/gear.ts"
import { TAmmoType } from "../types.ts"
import { vars } from "../variables.ts"

describe("ParseCommand checksum", () => {
  beforeEach(() => {
    setupGame("cmdsync")
    waitTurn()
  })

  it("Rand command xors SDLNet_Read32 of the name, arg length and GameTicks", () => {
    vars.CheckSum = 0
    vars.GameTicks = 1000
    ParseCommand("/+left")
    // len 5, "+le" = 05 2B 6C 65
    expect(vars.CheckSum).toBe(0x05_2b_6c_65 ^ 1000)
    expect(curGear().Message & gmLeft).not.toBe(0)
  })

  it("setweap ~ is amNothing, LongWord xor with high GameTicks", () => {
    vars.CheckSum = 0
    vars.GameTicks = 0x80_00_00_01
    ParseCommand("setweap ~")
    expect(vars.CheckSum).toBe(0x87_73_65_74) // 07 73 65 74 ^ 1 ^ GameTicks
    expect(curGear().Message & gmWeapon).not.toBe(0)
    expect(curGear().MsgParam).toBe(0)
    expect(() => ParseCommand("setweap ~x")).toThrow("Malformed /setweap")
  })

  it("non-Rand commands and missing hedgehog leave the checksum", () => {
    vars.CheckSum = 5
    ParseCommand("slot 2")
    const hh = vars.CurrentHedgehog
    vars.CurrentHedgehog = null
    ParseCommand("+left")
    vars.CurrentHedgehog = hh
    expect(vars.CheckSum).toBe(5)
  })

  it("chSlot wraps byte - 49 as LongWord", () => {
    const g = curGear()
    g.Message = 0
    ParseCommand("slot 0") // $FFFFFFFF > cMaxSlotIndex
    ParseCommand("slot 12") // length 2
    expect(g.Message & gmSlot).toBe(0)
    ParseCommand("slot ;") // 59 - 49 = cMaxSlotIndex
    expect(g.Message & gmSlot).not.toBe(0)
    expect(g.MsgParam).toBe(10)
  })

  it("nextturn xors GameTicks and every gear's X/dX/Y/dY round and frac", () => {
    const list = vars.GearsList
    vars.GearsList = {
      X: hw(false, 3, 5),
      dX: hw(true, 0, 7),
      Y: hw(false, 10, 0x80_00_00_00),
      dY: hw(false, 0, 1),
      NextGear: null,
    } as unknown as TGear
    vars.AllInactive = true
    vars.CheckSum = 0
    vars.GameTicks = 7
    ParseCommand("nextturn")
    vars.GearsList = list
    expect(vars.CheckSum).toBe(0x80_00_00_0d)
  })

  it("seed, theme, addteam and addhh are ignored after init", () => {
    const [seed, theme, teams] = [vars.cSeed, vars.Theme, vars.TeamsCount]
    ParseCommand("seed other")
    ParseCommand("theme Nature")
    ParseCommand("addteam h 255 X")
    ParseCommand("addhh 0 100 Y")
    expect([vars.cSeed, vars.Theme, vars.TeamsCount]).toEqual([seed, theme, teams])
  })

  it("grave/fort/flag/voicepack still apply after init and drop one quote pair", () => {
    const team = vars.CurrentTeam
    ParseCommand('grave "Bone"')
    ParseCommand('fort "Castle')
    ParseCommand('flag cm_test"')
    ParseCommand('voicepack "')
    expect([team?.GraveName, team?.FortName, team?.Flag, team?.voicepack]).toEqual([
      "Bone",
      "Castle",
      "cm_test",
      "",
    ])
  })
})

describe("AddAmmoStore with gfPlaceHog", () => {
  it("delays all but teleport/skip by 10000 and gives infinite teleports", () => {
    setupGame("cmdplace", 45, undefined, [`e$gmflags ${gfPlaceHog}`])
    const z = (a: TAmmoType) => vars.Ammoz[a]?.SkipTurns ?? -1
    expect(z(TAmmoType.amBazooka)).toBeGreaterThanOrEqual(10_000)
    expect(z(TAmmoType.amTeleport)).toBeLessThan(10_000)
    expect(z(TAmmoType.amSkip)).toBeLessThan(10_000)
    const hh = vars.TeamsArray[0]?.Hedgehogs[0]
    expect(hh && GetAmmoEntry(hh, TAmmoType.amTeleport).Count).toBe(AMMO_INFINITE)
  })
})
