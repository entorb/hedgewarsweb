// PORT-HANDOFF(phase4): acceptance tests for the gear/hedgehog port, to be filled by the model doing
// the Pascal → TS translation (PLAN.md §11). Progress: `node scripts/port_progress.mjs <unit> --missing`.
import { describe, it } from "vitest"

describe("gear list (uGearsList)", () => {
  it.todo(
    "AddGear assigns increasing uids and per-kind defaults (radius, elasticity, friction, timer)",
  )
  it.todo("InsertGearToList keeps list ordered by Z like Pascal; DeleteGear unlinks")
})

describe("collisions (uCollisions)", () => {
  it.todo("TestCollisionYwithGear detects lfBasic below a gear standing on flat land")
  it.todo("TestCollisionXwithGear respects lfIndestructible and ignores the gear's own hog mask")
  it.todo("CalcSlopeTangent on a 45° ramp gives the Pascal angle")
})

describe("physics (doStepFallingGear, CheckGearDrowning)", () => {
  it.todo("gear dropped over flat land falls, bounces with Elasticity, comes to rest")
  it.todo("gear dropped into water drowns (gstDrowning) and is deleted below the screen")
})

describe("hedgehog (uGearsHedgehog)", () => {
  it.todo("hog walks left/right one step per cHHStepTicks and climbs slopes up to Pascal limit")
  it.todo("long jump (gmLJump) and high jump (gmHJump) give Pascal dX/dY")
  it.todo("fall damage applied above Pascal threshold")
})

describe("turns (uGears.ProcessGears, uTeams)", () => {
  it.todo("2 teams spawn via AssignHHCoords on generated land, deterministic per seed")
  it.todo("turn timer expiry switches to next clan's hog (SwitchHedgehog)")
  it.todo("scenario: hog drowns → turn ends → next team active")
})

describe("commands (uCommandHandlers)", () => {
  it.todo("input actions map to engine commands: left → +left/-left, jump → ljump, slotN → slot N")
})
