#!/usr/bin/env node
// Screenshots per device (desktop, phones, tablets) for layout review: main menu, new game setup,
// team editor, in-game (first human turn, no dialog or pause menu), pause menu.
// Needs a running dev server (`__game` + engine import). Usage: node scripts/device_shots.mjs [url] [name-filter] [jobs=4]
// Devices run in parallel contexts (`jobs`); test a new flow on one device first (name filter).
// Output: tmp/devshots/<device>-<n>-<screen>.png, one line per device (human turn reached?, page errors).
// shortcut: Chromium emulation only, no real safe-area insets (notch) or WebKit; check on hardware for those.
import { mkdirSync } from "node:fs"
import process from "node:process"
import { chromium, devices } from "playwright-core"

const url = process.argv[2] ?? "http://localhost:5173/"
const only = process.argv[3] ?? ""
const jobs = Number(process.argv[4] ?? 4)
const desk = (w, h) => ({ viewport: { width: w, height: h }, deviceScaleFactor: 1 })
const targets = {
  "desktop-1920x1080": desk(1920, 1080),
  "laptop-1366x768": desk(1366, 768),
  "macbook-1440x900": { ...desk(1440, 900), deviceScaleFactor: 2 },
  "iphone-se-landscape": devices["iPhone SE landscape"],
  "iphone-15-landscape": devices["iPhone 15 landscape"],
  "iphone-15-pro-max-landscape": devices["iPhone 15 Pro Max landscape"],
  "iphone-15-portrait": devices["iPhone 15"],
  "pixel-7-landscape": devices["Pixel 7 landscape"],
  "galaxy-s9-landscape": devices["Galaxy S9+ landscape"],
  "ipad-mini-landscape": devices["iPad Mini landscape"],
  "ipad-pro-11-landscape": devices["iPad Pro 11 landscape"],
  "ipad-pro-11-portrait": devices["iPad Pro 11"],
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
mkdirSync("tmp/devshots", { recursive: true })
const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
})
async function shot(name, dev) {
  const { defaultBrowserType, ...opts } = dev
  const ctx = await browser.newContext(opts)
  const page = await ctx.newPage()
  const errors = []
  page.on("pageerror", (e) => errors.push(e.message))
  // mock Vite's HMR socket (never connects): file edits by other sessions can't reload the page
  await page.routeWebSocket(/./u, () => undefined)
  try {
    const snap = (n, screen) => page.screenshot({ path: `tmp/devshots/${name}-${n}-${screen}.png` })
    const click = (label) => page.getByRole("button", { name: label }).first().click()
    await page.goto(url)
    await page.waitForFunction(() => globalThis.__game)
    await page
      .getByRole("button", { name: /New game/u })
      .first()
      .waitFor()
    await sleep(800)
    await snap(1, "menu")
    await click(/New game/u)
    await sleep(800)
    await snap(2, "setup")
    await click(/Edit teams/u)
    await sleep(800)
    await snap(3, "teams")
    await click(/^Back$/u)
    await click(/Random game/u)
    await sleep(2500)
    // first-game dialogs (Game Modes, Controls) pause the game
    const dialogBtn = page.getByRole("button", { name: /^(OK|Close)$/u })
    let human = false
    for (let i = 0; i < 90 && !human; i++) {
      // short timeout: a button still fading in is retried on the next poll
      await dialogBtn
        .first()
        .click({ timeout: 300 })
        .catch(() => undefined)
      human = await page.evaluate(async () => {
        const path = "/src/engine/variables.ts" // variable: knip must not resolve this browser-only path
        const { vars: v } = await import(path)
        return v.CurrentHedgehog?.BotLevel === 0 && v.ReadyTimeLeft === 0
      })
      if (!human) await sleep(500)
    }
    await sleep(1500)
    // an Escape/blur pause would hide the HUD: resume before the shot
    const resume = page.getByRole("button", { name: /^Resume$/u })
    if (await resume.isVisible()) await resume.click()
    await sleep(300)
    await snap(4, "game")
    await page.keyboard.press("Escape")
    await resume.waitFor()
    await sleep(500)
    await snap(5, "pause")
    return { human, note: errors.slice(0, 2).join(" | ") }
  } catch (e) {
    return { human: false, note: `FAIL ${String(e).split("\n")[0].slice(0, 200)}` }
  } finally {
    await ctx.close()
  }
}
// a shared dev server reloads all tabs when files change (other sessions): retry once
async function shotRetry(name, dev) {
  let r = await shot(name, dev)
  if (!r.human) {
    r = await shot(name, dev)
  }
  console.log(name, r.human ? "human turn" : "no human turn", r.note)
}
const queue = Object.entries(targets).filter(([n]) => n.includes(only))
const worker = async () => {
  for (let t = queue.shift(); t; t = queue.shift()) await shotRetry(...t)
}
await Promise.all(Array.from({ length: jobs }, worker))
await browser.close()
