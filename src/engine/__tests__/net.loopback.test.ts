import { mkdirSync, writeFileSync } from "node:fs"
import { MessageChannel, type MessagePort, Worker } from "node:worker_threads"
import { expect, it } from "vitest"
import demos from "./fixtures/demos/demos.json" with { type: "json" }

interface PeerResult {
  lines: string[]
  desyncs: string[]
  ticks: number
  lagFrames: number
}

// r1 demo config as a net game: both teams AI, each peer drives one and gets the other's IPC
function peerConfig(remoteTeam: string): string[] {
  const cfg: string[] = []
  for (const s of demos.r1.demo.filter((m) => m[0] === "e" || m[0] === "T")) {
    if (s === "TD") cfg.push("TN")
    else cfg.push(s.replace(/^eaddhh 0 /u, "eaddhh 2 "))
    if (s.startsWith("eaddteam ") && s.endsWith(` ${remoteTeam}`)) cfg.push("erdriven")
  }
  cfg.push("e$sd_turns 4", "e$healthdec 25")
  return cfg
}

function peer(
  config: string[],
  inPort: MessagePort,
  outPort: MessagePort,
  mangleN = false,
): Promise<PeerResult> {
  const w = new Worker(new URL("../../testing/netPeer.ts", import.meta.url), {
    workerData: { config, inPort, outPort, frame: 50, mangleN },
    transferList: [inPort, outPort],
  })
  return new Promise((resolve, reject) => {
    w.once("message", (r: PeerResult) => {
      resolve(r)
      void w.terminate()
    })
    w.once("error", reject)
  })
}

it("two engines in lockstep over IPC end with equal per-turn digests", async () => {
  const aToB = new MessageChannel()
  const bToA = new MessageChannel()
  const [a, b] = await Promise.all([
    peer(peerConfig("Blue"), bToA.port2, aToB.port1),
    peer(peerConfig("Red"), aToB.port2, bToA.port1),
  ])
  mkdirSync("tmp", { recursive: true })
  writeFileSync("tmp/net_loopback.txt", JSON.stringify({ a, b }, null, 1))
  expect(a.desyncs).toEqual([])
  expect(b.desyncs).toEqual([])
  expect(a.lines.length).toBeGreaterThan(3)
  expect(b.lines).toEqual(a.lines)
  expect(b.ticks).toBe(a.ticks)
  expect(a.lagFrames + b.lagFrames).toBeGreaterThan(0)
}, 120_000)

it("a wrong turn checksum ('N') is reported as desync", async () => {
  const aToB = new MessageChannel()
  const bToA = new MessageChannel()
  const [a] = await Promise.all([
    peer(peerConfig("Blue"), bToA.port2, aToB.port1),
    peer(peerConfig("Red"), aToB.port2, bToA.port1, true),
  ])
  expect(a.desyncs[0]).toMatch(/^turn checksum/u)
}, 120_000)
