import { expect, it } from "vitest"
import { gfKing, gfLowGravity } from "../../../engine/consts.ts"
import { landState } from "../../../engine/land/land.ts"
import { vars } from "../../../engine/variables.ts"
import { goalsMission } from "../goals.ts"

it("lists the rules of the scheme, none for a plain game", () => {
  landState.GameFlags = 0
  vars.cMinesTime = 3000
  vars.cDamagePercent = 100
  expect(goalsMission()).toBeNull()
  landState.GameFlags = gfKing | gfLowGravity
  vars.cMinesTime = 5000
  vars.cDamagePercent = 150
  const m = goalsMission()
  expect(m?.icon).toBe(0)
  expect(m?.lines.map((l) => l.split(":")[0])).toEqual([
    "Protect the King",
    "Place the King",
    "Low Gravity",
    "Damage Modifier",
    "Mine Timers",
  ])
  expect(m?.lines.at(-1)).toContain("5 second")
  landState.GameFlags = 0
  vars.cMinesTime = 3000
  vars.cDamagePercent = 100
})
