import { beforeEach, describe, expect, it } from "vitest"
import { initEngine } from "../../engine/game.ts"
import { makeLand, run, setupGame, waitTurn } from "../scenario.ts"
import { stateDigest } from "../stateDigest.ts"

beforeEach(() => {
  makeLand()
  initEngine()
})

const digestAfter = (seed: string): string => {
  setupGame(seed)
  waitTurn()
  run(500)
  return stateDigest()
}

describe("stateDigest", () => {
  it("is reproducible per seed and differs between seeds", () => {
    const a = digestAfter("digest")
    initEngine()
    expect(digestAfter("digest")).toBe(a)
    initEngine()
    expect(digestAfter("other")).not.toBe(a)
  })
})
