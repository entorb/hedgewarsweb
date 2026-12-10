#!/usr/bin/env node
import process from "node:process"
// UI acceptance (IMPROVEMENTS.md SR): weapon menu keys, pause freezes timer, controls overlay tabs,
// touch timer pads/pause button, pinch zoom clamp, UI scale. PASS/FAIL lines, exit 1 on FAIL or page error.
// Usage: node scripts/sr_accept.mjs [desktop|touch]; needs a running dev server on :5173. Screenshots: tmp/sr_*.png
import { chromium } from "playwright-core"

const mode = process.argv[2] ?? "desktop"
if (mode !== "desktop" && mode !== "touch") {
  console.error(`unknown mode "${mode}": use desktop or touch`)
  process.exit(2)
}
const touch = mode === "touch"
const b = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
})
const ctx = await b.newContext(
  touch
    ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
    : { viewport: { width: 960, height: 540 } },
)
const page = await ctx.newPage()
const errors = []
page.on("pageerror", (e) => errors.push(e.message))
const res = []
const ok = (n, c, d = "") => {
  res.push(`${c ? "PASS" : "FAIL"} ${n} ${d}`)
}
const tap = (s) => (touch ? page.tap(s) : page.click(s))
await page.goto("http://localhost:5173/")
await page.waitForFunction(() => globalThis.__game?.scene.isActive("Boot"))
await tap("text=Settings")
await page.waitForTimeout(300)
await page.evaluate(() => {
  const r = document.querySelector('input[type=range][max="1.5"]')
  r.value = "1.5"
  r.dispatchEvent(new Event("input", { bubbles: true }))
})
await tap("button:text-is('Back')")
await tap("text=Local game")
await page.waitForTimeout(500)
await page
  .locator("button", { hasText: /^Start/u })
  .first()
  .click()
await page.waitForFunction(() => globalThis.__game?.scene.isActive("Game"), undefined, {
  timeout: 60_000,
})
const V = () =>
  page.evaluate(async () => {
    const path = "/src/engine/variables.ts" // variable: knip must not resolve this browser-only path
    const { vars } = await import(path)
    const g = globalThis.__game.scene.getScene("Game"),
      h = globalThis.__game.scene.getScene("Hud")
    return {
      bot: vars.CurrentHedgehog?.BotLevel,
      ready: vars.ReadyTimeLeft,
      ttl: vars.TurnTimeLeft,
      menu: vars.bShowAmmoMenu,
      ammo: vars.CurrentHedgehog?.CurAmmoType,
      zoom: g.cameras.main.zoom,
      hz: h.cameras.main.zoom,
      fit: Math.min(g.scale.width / g.landSize.width, g.scale.height / g.landSize.height),
      ctl: !!document.querySelector(".controls"),
      pause: !!document.querySelector('[aria-label="Paused"]'),
      tab: document.querySelector(".controls [aria-selected=true]")?.textContent,
      timerable: document.getElementById("ui").classList.contains("timerable"),
    }
  })
await page.waitForTimeout(1500)
const close = async () => {
  if ((await V()).ctl) await page.keyboard.press("Escape")
}
await close()
for (let i = 0; i < 300; i++) {
  const v = await V()
  if (v.bot === 0 && v.ready === 0) break
  await page.waitForTimeout(250) // NOSONAR
}
await close()
let v = await V()
ok("hud ui scale 1.5", Math.abs(v.hz - 1.5) < 0.01, `hz=${v.hz}`)
ok("human turn", v.bot === 0, `bot=${v.bot}`)
const pads = () =>
  page.evaluate(() =>
    [...document.querySelectorAll("[class^=touch-t]")].map((b) => getComputedStyle(b).display),
  )
if (!touch) {
  await page.keyboard.press("ShiftRight")
  await page.waitForTimeout(300)
  ok("RShift opens menu", (await V()).menu === true)
  const a0 = (await V()).ammo
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
  await page.waitForTimeout(300)
  v = await V()
  ok("arrows+Enter select", v.menu === false && v.ammo !== a0, `ammo ${a0}->${v.ammo}`)
  await page.screenshot({ path: "tmp/sr_menu_pre.png" })
  await page.keyboard.press("ShiftRight")
  await page.waitForTimeout(400)
  await page.screenshot({ path: "tmp/sr_menu.png" })
  await page.keyboard.press("Escape")
  await page.waitForTimeout(300)
  v = await V()
  ok("menu closed by Esc?", v.menu === false, `menu=${v.menu} pause=${v.pause}`)
  if (v.pause) await page.keyboard.press("Escape")
}
// pause freeze
await page.keyboard.press("Escape")
await page.waitForTimeout(300)
const t1 = await V()
await page.waitForTimeout(500)
const t2 = await V()
ok("pause freezes timer", t1.pause && t1.ttl === t2.ttl, `${t1.ttl}/${t2.ttl}`)
// HUD buttons inert while paused
const ammoBtn = touch ? '[aria-label="Weapons"]' : ".hud-weapons"
await page.locator(ammoBtn).dispatchEvent(touch ? "pointerdown" : "click")
await page.waitForTimeout(200)
ok("HUD inert while paused", (await V()).menu === false)
await page.keyboard.press("Escape")
await page.waitForTimeout(300)
const t3 = await V()
await page.waitForTimeout(500)
const t4 = await V()
ok("resume runs timer", !t3.pause && t4.ttl < t3.ttl, `${t3.ttl}->${t4.ttl}`)
// controls overlay
await page.keyboard.press("Shift+Slash")
await page.waitForTimeout(300)
v = await V()
const tab0 = v.tab
await page.locator(".controls [role=tab][aria-selected=true]").focus()
await page.keyboard.press("ArrowRight")
await page.waitForTimeout(200)
v = await V()
ok("? opens controls, ArrowRight tab", v.ctl && v.tab !== tab0, `${tab0}->${v.tab}`)
if (!touch) await page.screenshot({ path: "tmp/sr_controls.png" })
await page.keyboard.press("Escape")
await page.waitForTimeout(200)
ok("controls closed", !(await V()).ctl)
if (touch) {
  ok(
    "timer pads hidden (no timerable)",
    (await V()).timerable === false &&
      (await pads()).length > 0 &&
      (await pads()).every((d) => d === "none"),
    (await pads()).join(),
  )
  // select grenade (slot 4) via key
  for (const k of ["F2", "F3", "F4", "F5"]) {
    await page.keyboard.press(k)
    await page.waitForTimeout(250)
    v = await V()
    if (v.timerable) break
  }
  v = await V()
  ok(
    "timer pads visible for grenade",
    v.timerable && (await pads()).length > 0 && (await pads()).every((d) => d !== "none"),
    `${v.timerable} ${(await pads()).join()}`,
  )
  await page.tap('[aria-label="Pause"]')
  await page.waitForTimeout(300)
  ok("pause button opens pause", (await V()).pause)
  await page.keyboard.press("Escape")
  await page.waitForTimeout(300)
  // pinch
  const cdp = await ctx.newCDPSession(page)
  const z0 = (await V()).zoom
  const pt = (x, id) => ({ x, y: 400, id })
  const send = (type, ps) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: ps })
  await send("touchStart", [pt(150, 1), pt(240, 2)])
  for (let i = 1; i <= 8; i++) await send("touchMove", [pt(150 - i * 10, 1), pt(240 + i * 10, 2)]) // NOSONAR
  await send("touchEnd", [])
  await page.waitForTimeout(200)
  const z1 = (await V()).zoom
  await send("touchStart", [pt(30, 1), pt(360, 2)])
  for (let i = 1; i <= 12; i++) await send("touchMove", [pt(30 + i * 14, 1), pt(360 - i * 14, 2)]) // NOSONAR
  await send("touchEnd", [])
  await page.waitForTimeout(200)
  v = await V()
  ok("pinch out zooms in", z1 > z0, `${z0}->${z1}`)
  ok("pinch in clamps >= fit", v.zoom < z1 && v.zoom >= v.fit - 1e-6, `${v.zoom} fit ${v.fit}`)
  await page.screenshot({ path: "tmp/sr_touch.png" })
}
console.log(res.join("\n"))
console.log("errors", errors)
await b.close()
if (errors.length > 0 || res.some((r) => r.startsWith("FAIL"))) process.exit(1)
