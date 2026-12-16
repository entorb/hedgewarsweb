import { expect, test as it } from "vitest"
import { type EngineEvent, LoopSound, onEngineEvent, StopSound, StopSoundChan } from "../events.ts"
import { TSound } from "../types.ts"

it("loop sound events carry a channel; StopSoundChan(-1) is a no-op", () => {
  const got: EngineEvent[] = []
  const off = onEngineEvent((e) => got.push(e))
  const a = LoopSound(TSound.sndBee)
  const b = LoopSound(TSound.sndPlane, 500)
  StopSoundChan(-1)
  StopSoundChan(a, 300)
  StopSound(TSound.sndThrowPowerUp)
  off()
  expect(b).toBe(a + 1)
  expect(got.map((e) => e.type)).toEqual(["loopSound", "loopSound", "stopChan", "stopSound"])
})
