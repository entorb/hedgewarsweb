import { describe, expect, it } from "vitest"
import { defaultBinds } from "../actions.ts"
import { rebind } from "../binds.ts"
import { controlActions, controlTabs, keyLabel } from "../controls.ts"

describe("controls", () => {
  it("lists every bound action", () => {
    const listed = controlActions()
    expect(Object.values(defaultBinds).filter((a) => !listed.has(a))).toEqual([])
  })

  it("labels keys as printed", () => {
    expect(["ShiftRight", "ArrowLeft", "Digit1", "KeyA", "F1", "Space"].map(keyLabel)).toEqual([
      "Right Shift",
      "←",
      "1",
      "A",
      "F1",
      "Space",
    ])
  })

  it("prints ranges and pairs", () => {
    const rows = controlTabs().flatMap((t) => t.rows)
    expect(rows.find((r) => r.label === "Weapon slot")?.keys).toBe("F1–F10")
    expect(rows.find((r) => r.label === "Walk")?.keys).toBe("← / →")
    expect(rows.find((r) => r.label === "Weapon menu")?.keys).toBe("Right Shift")
    expect(rows.find((r) => r.label === "Back jump")?.keys).toBe("Backspace")
    expect(rows.find((r) => r.label === "Precise aim / walk")?.keys).toBe("Left Shift")
  })

  it("prints rebound keys", () => {
    const rows = controlTabs(rebind(defaultBinds, "jump", "KeyJ")).flatMap((t) => t.rows)
    expect(rows.find((r) => r.label === "Jump")?.keys).toBe("J")
    expect(rows.find((r) => r.label === "Back jump")?.keys).toBe("Backspace")
    const unbound = controlTabs(rebind(defaultBinds, "attack", "KeyJ")).flatMap((t) => t.rows)
    expect(unbound.find((r) => r.label === "Walk")?.keys).toBe("← / →")
  })

  it("lists pad glyphs", () => {
    const rows = controlTabs().flatMap((t) => t.rows)
    expect(rows.find((r) => r.label === "Jump")?.pad).toBe("A")
    expect(rows.find((r) => r.label === "Back jump")?.pad).toBe("RT")
    expect(rows.find((r) => r.label === "Next / previous weapon")?.pad).toBe("RB / LB")
  })
})
