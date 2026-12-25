import { expect, it } from "vitest"
import { onEngineEvent } from "../events.ts"
import { FlushMessages, initIPC, SendIPC } from "../ipc.ts"
import { TGameType } from "../types.ts"
import { vars } from "../variables.ts"

it("sends timestamped keepalives every 50 ms, including after player input", () => {
  initIPC()
  vars.GameType = TGameType.gmtNet
  vars.GameTicks = 0x12_34
  const out: string[] = []
  const off = onEngineEvent((e) => {
    if (e.type === "ipc") out.push(e.msg)
  })

  SendIPC("L")
  FlushMessages(49)
  expect(out.map((m) => m[1])).toEqual(["L"])

  FlushMessages(1)
  FlushMessages(25)
  FlushMessages(50)
  expect(out.map((m) => m[1])).toEqual(["L", "+", "+"])
  expect(out[1]?.slice(-2)).toBe("\u0012\u0034")
  off()
})
