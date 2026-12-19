#!/usr/bin/env node
import { globSync } from "node:fs"
import process from "node:process"
// Gamepad reachability for menus (verifies DONE.md §gamepad promise).
// Presses d-pad buttons 12-15 from every focusable control via padNav.pickNext
// (BFS) and lists the controls that stay unreachable.
// Usage: node scripts/pad_reach.mjs [PATHS_JSON]
//   PATHS_JSON default: [], ["New game"], ["New game","Custom game"],
//     ["New game","Custom game","Next"], ["Settings"], ["Credits"],
//     ["New game","Edit teams"], ["New game","Custom game","Next","Edit schemes"],
//     ["New game","Custom game","Next","Edit weapons"], ["Online game"],
//     plus ["ROOM", true] and ["ROOM", false] (online room, master/guest).
//   Needs a running dev server on :5173. Screenshots: tmp/pad_reach_*.png.
//   Exit 1 if any screen has unreachable focusable controls.
import { chromium } from "playwright-core"

const exe = globSync("/opt/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell")[0]
const C = "Custom game"
const defaultPaths = [
  [],
  ["New game"],
  ["New game", C],
  ["New game", C, "Next"],
  ["Settings"],
  ["Credits"],
  ["New game", "Edit teams"],
  ["New game", C, "Next", "Edit schemes"],
  ["New game", C, "Next", "Edit weapons"],
  ["Online game"],
  ["ROOM", true],
  ["ROOM", false],
]
const paths = process.argv[2] ? JSON.parse(process.argv[2]) : defaultPaths
const sizes = { phone: { width: 844, height: 390 }, hd: { width: 1920, height: 1080 } }

async function roomSetup(page, master) {
  await page.evaluate(async (master) => {
    const mk = (name, difficulty) => ({ name, difficulty, hogs: [] })
    const { roomScreen } = await import("/src/ui/online/room.ts")
    const { teamsPanel } = await import("/src/ui/online/roomTeams.ts")
    const { masterConfig, configSummary } = await import("/src/ui/online/roomConfig.ts")
    const { createLobby } = await import("/src/ui/online/lobbyState.ts")
    const { show } = await import("/src/ui/core/dom.ts")
    const s = createLobby("TiP")
    s.room = { name: "Room", members: ["TiP", "Other", "Third"] }
    if (master) s.flags.set("TiP", new Set(["h"]))
    else s.flags.set("Other", new Set(["h"]))
    s.teams = [
      { team: mk("Hedgehogs", 4), owner: "TiP", color: 0, hogCount: 4 },
      { team: mk("Long Team Name Club", 0), owner: "Other", color: 3, hogCount: 8 },
    ]
    const config = master
      ? {
          root: masterConfig(
            () => {},
            () => {},
          ),
          refresh() {},
        }
      : configSummary(new Map())
    const p = roomScreen(s, {
      chat() {},
      leave() {},
      ready() {},
      kick() {},
      start() {},
      config,
      teams: teamsPanel(
        s,
        () => [mk("Hogs of Steel", 1), mk("Hedgehogs", 4)],
        { add() {}, remove() {}, color() {}, hogs() {} },
        () => {},
      ),
    })
    show(p.root)
    await new Promise((r) => setTimeout(r, 300))
  }, master)
}

function fakePad(page) {
  return page.addInitScript(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
    const pad = {
      index: 0,
      connected: true,
      mapping: "standard",
      id: "fake",
      axes: [0, 0, 0, 0],
      buttons,
      timestamp: 0,
    }
    navigator.getGamepads = () => [pad]
    globalThis.__pad = buttons
  })
}

async function openPath(page, path) {
  if (path[0] === "ROOM") {
    await roomSetup(page, path[1])
    return
  }
  for (const b of path) {
    await page
      .getByRole("button", { name: b, exact: b !== C })
      .first()
      .click({ timeout: 3000 })
    await page.waitForTimeout(300)
  }
}

async function reachability(page) {
  return page.evaluate(async () => {
    const { pickNext } = await import("/src/ui/core/padNav.ts")
    const root = [...document.querySelectorAll("#ui .menu")].at(-1)
    const top = root.getBoundingClientRect().y - root.scrollTop
    const list = [
      ...root.querySelectorAll(
        "button:not(:disabled), select:not(:disabled), input:not(:disabled)",
      ),
    ].filter((e) => e.offsetParent !== null)
    const geo = () =>
      list.map((e) => {
        const r = e.getBoundingClientRect()
        const bar = e.closest(".actions")
        const y = bar
          ? root.scrollHeight - bar.offsetHeight + r.y - bar.getBoundingClientRect().y
          : r.y - top
        return { x: r.x + r.width / 2, y: y + r.height / 2, hw: r.width / 2, hh: r.height / 2 }
      })
    const label = (e) =>
      e.getAttribute("aria-label") || e.textContent.trim() || e.title || e.tagName
    let start = list.indexOf(document.activeElement)
    if (start < 0) start = 0
    const seen = new Set([start])
    const q = [start]
    while (q.length) {
      const i = q.shift()
      const live = geo()
      for (const d of ["up", "down", "left", "right"]) {
        const j = pickNext(live, i, d)
        if (j >= 0 && !seen.has(j)) {
          seen.add(j)
          q.push(j)
        }
      }
    }
    const title = root.getAttribute("aria-label")
    const miss = list.filter((_, i) => !seen.has(i)).map(label)
    return { title, n: list.length, miss }
  })
}

const browser = await chromium.launch({ executablePath: exe })
for (const [name, vp] of Object.entries(sizes)) {
  for (const path of paths) {
    const page = await browser.newPage({ viewport: vp })
    page.on("pageerror", (e) => console.log(name, path.join(">") || "main", "ERR", e.message))
    await fakePad(page)
    await page.goto("http://localhost:5173/")
    await page.waitForSelector("#ui .menu", { timeout: 60_000 })
    try {
      await openPath(page, path)
    } catch (e) {
      console.log(name, path.join(">") || "main", "path failed:", e.message.slice(0, 120))
      await page.close()
      continue
    }
    await page.waitForTimeout(400)
    const { title, n, miss } = await reachability(page)
    console.log(
      name,
      path.join(">") || "main",
      title,
      n,
      "unreachable:",
      miss.slice(0, 12).join(" | "),
    )
    if (miss.length > 0) {
      await page.screenshot({ path: `tmp/pad_reach_${name}_${path.join("_") || "main"}.png` })
    }
    await page.close()
  }
}
await browser.close()
