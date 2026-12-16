import { describe, expect, it } from "vitest"
import {
  type Action,
  attachKeyboard,
  type Binds,
  createActionInput,
  defaultBinds,
} from "../actions.ts"

describe("createActionInput", () => {
  it("emits start/stop once per action, ignores unbound keys", () => {
    const log: [Action, boolean][] = []
    const key = createActionInput(
      () => ({ ...defaultBinds, KeyA: "left" }),
      (a, d) => log.push([a, d]),
    )
    key("ArrowLeft", true)
    key("KeyA", true) // second key for same action: no new start
    key("ArrowLeft", false) // still held via KeyA
    key("KeyZ", true)
    key("KeyA", false)
    key("KeyA", false) // stray up: ignored
    expect(log).toEqual([
      ["left", true],
      ["left", false],
    ])
  })

  it("releases the action a key started even after a rebind", () => {
    const log: [Action, boolean][] = []
    let binds: Binds = { KeyA: "left" }
    const key = createActionInput(
      () => binds,
      (a, d) => log.push([a, d]),
    )
    key("KeyA", true)
    binds = { KeyA: "right" }
    key("KeyA", false)
    expect(log).toEqual([
      ["left", true],
      ["left", false],
    ])
  })

  it("binds F1-F10 to slots and 1-5 to timers", () => {
    expect(defaultBinds.F10).toBe("slot10")
    expect(defaultBinds.Digit5).toBe("timer5")
    expect(defaultBinds.Digit6).toBeUndefined()
  })

  it("reads the right Shift by its location", () => {
    const target = new EventTarget()
    const seen: string[] = []
    attachKeyboard(target, (code, down) => seen.push(`${code}:${down}`))
    const shift = { code: "ShiftLeft", key: "Shift", location: 2 }
    target.dispatchEvent(Object.assign(new Event("keydown"), shift))
    target.dispatchEvent(Object.assign(new Event("keyup"), shift))
    expect(seen).toEqual(["ShiftRight:true", "ShiftRight:false"])
  })

  it("keyboard source skips auto-repeat and detaches", () => {
    const target = new EventTarget()
    const seen: string[] = []
    const detach = attachKeyboard(target, (code, down) => seen.push(`${code}:${down}`))
    const ev = (type: string, code: string, repeat = false) =>
      Object.assign(new Event(type), { code, repeat })
    target.dispatchEvent(ev("keydown", "Space"))
    target.dispatchEvent(ev("keydown", "Space", true))
    target.dispatchEvent(ev("keyup", "Space"))
    detach()
    target.dispatchEvent(ev("keydown", "Space"))
    expect(seen).toEqual(["Space:true", "Space:false"])
  })
})
