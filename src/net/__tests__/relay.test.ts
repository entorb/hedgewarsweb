import { describe, expect, it } from "vitest"
import { emDecode, emPayload, hasFinished } from "../relay.ts"

const frame = (body: string): string =>
  String.fromCodePoint(body.length + 2) + body + "\u0001\u00ff"

describe("engine relay", () => {
  it("batches relayed messages into one base64 EM payload", () => {
    const msgs = [frame("L"), frame("N\u0000\u0012\u0034\u00ab"), frame("+")]
    const em = emPayload(msgs)
    expect(em).toBe(btoa(msgs.join("")))
    expect(emDecode([em ?? ""])).toBe(msgs.join(""))
  })

  it("drops frontend-only messages (quit, stats, chat)", () => {
    expect(emPayload([frame("q"), frame("iTeam"), frame("shi"), frame("bteam")])).toBeNull()
    expect(emPayload([frame("q"), frame("A")])).toBe(btoa(frame("A")))
  })

  it("detects the round end", () => {
    expect(hasFinished([frame("N1234"), frame("q")])).toBe(true)
    expect(hasFinished([frame("+")])).toBe(false)
  })

  it("decodes several EM fields in order and skips broken ones", () => {
    expect(emDecode([btoa("\u0003Fab"), "%%%", btoa("\u0001+")])).toBe("\u0003Fab\u0001+")
  })
})
