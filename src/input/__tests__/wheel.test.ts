import { expect, it } from "vitest"
import { createWheel } from "../wheel.ts"

const ev = (over: object) => ({
  deltaMode: 0,
  deltaX: 0,
  deltaY: 0,
  ctrlKey: false,
  timeStamp: 1000,
  ...over,
})

it("zooms by mouse wheel notches", () => {
  const wheel = createWheel()
  expect(wheel(ev({ deltaMode: 1, deltaY: 3 }))).toEqual({ zoom: 0.9 })
  expect(wheel(ev({ deltaY: -100 }))).toEqual({ zoom: 1.1 })
})

it("pans by trackpad swipe, also through its fast part", () => {
  const wheel = createWheel()
  expect(wheel(ev({ deltaY: 4 }))).toEqual({ x: 0, y: 4 })
  expect(wheel(ev({ deltaY: 90, timeStamp: 1100 }))).toEqual({ x: 0, y: 90 })
  expect(wheel(ev({ deltaY: 90, timeStamp: 2000 }))).toEqual({ zoom: 0.9 })
})

it("zooms smoothly by pinch", () => {
  const move = createWheel()(ev({ ctrlKey: true, deltaY: -5 }))
  expect(move).toEqual({ zoom: Math.exp(0.05) })
})
