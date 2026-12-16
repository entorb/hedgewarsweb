import { expect, it } from "vitest"
import { timerRing } from "../timerRing.ts"

it("hides the ring like the original clock", () => {
  expect(timerRing(0, 0, 45_000)).toBeNull()
  expect(timerRing(999_000, 0, 999_000)).toBeNull()
})

it("shows turn fraction, red below 5 s", () => {
  expect(timerRing(22_500, 0, 45_000)).toEqual({ seconds: 23, fraction: 0.5, color: "white" })
  expect(timerRing(4999, 0, 45_000)?.color).toBe("red")
})

it("shows the ready phase green", () => {
  expect(timerRing(45_000, 2500, 5000)).toEqual({ seconds: 3, fraction: 0.5, color: "green" })
})
