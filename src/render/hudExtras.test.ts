import { expect, it } from "vitest"
import { AMMO_INFINITE } from "../engine/consts.ts"
import { chipText, countdownSeconds, edgeArrow } from "./hudExtras.ts"

it("formats the weapon chip", () => {
  expect(chipText("Bazooka", AMMO_INFINITE, null)).toEqual({
    name: "Bazooka",
    count: "×∞",
    fuse: null,
  })
  expect(chipText("Grenade", 2, 3000)).toEqual({ name: "Grenade", count: "×2", fuse: "3s" })
})

it("counts down the last five seconds after the ready phase", () => {
  expect([6000, 5000, 1, 0].map((t) => countdownSeconds(t, 0))).toEqual([0, 5, 1, 0])
  expect(countdownSeconds(3000, 100)).toBe(0)
})

it("puts the arrow on the border towards an off-screen point", () => {
  const size = { width: 800, height: 600 }
  expect(edgeArrow(10, 10, size)).toBeNull()
  expect(edgeArrow(2000, 300, size)).toEqual({ x: 782, y: 300, angle: 0 })
  expect(edgeArrow(400, -500, size)?.y).toBe(18)
})
