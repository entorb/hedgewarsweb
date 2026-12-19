// Promo screenshot (promo/hedgewars-promo.jpg): a hedgehog fires a bazooka, game title on top (like ../raptor).
//
//   pnpm dev   # then:
//   node scripts/gen_promo.mjs [--url=...] [--seed=5] [--ticks=8000] [--after=500] [--zoom=2] [--scale=2]
//     [--out=promo/hedgewars-promo.jpg]
//
// Same arguments = same image: Math.random (and crypto.randomUUID) is reseeded with --seed right before "Random game" (map, theme,
// rules, game seed), the engine is held at tick --ticks, then the script drives it tick by tick: bazooka,
// aim, fire, --after ticks of flight. The seed must start with a human turn (bots think in an async worker).
import { globSync, mkdirSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"
import process from "node:process"
import { chromium } from "playwright-core"

const args = process.argv.slice(2)
const arg = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)
const URL = arg("url") ?? "http://localhost:5173/"
const SEED = Number(arg("seed") ?? 5)
const TICKS = Number(arg("ticks") ?? 8000)
const SCALE = Number(arg("scale") ?? 2)
const ZOOM = Number(arg("zoom") ?? 2)
const AFTER = Number(arg("after") ?? 500)
const OUT = arg("out") ?? "promo/hedgewars-promo.jpg"

/** In-page: freeze the game, zoom onto the current hedgehog (and its shell), hide HUD and overlays, add the title. */
async function stage(zoom) {
  const g = globalThis.__game
  const s = g.scene.getScene("Game")
  const { vars } = await import("/src/engine/variables.ts")
  const { hwRound } = await import("/src/engine/fixed.ts")
  s.scene.pause()
  g.scene.sleep("Hud")
  s.zoomBy(zoom)
  const hog = vars.CurrentHedgehog?.Gear
  let shell = vars.GearsList
  while (shell && shell.Kind !== 7) shell = shell.NextGear // gtShell
  const focus = [hog, shell].filter(Boolean)
  const mid = (k) => focus.reduce((sum, gear) => sum + hwRound(gear[k]), 0) / focus.length
  if (focus.length > 0) s.cameras.main.centerOn(mid("X"), mid("Y") - 60)
  for (const e of document.querySelectorAll("#ui, .touch")) e.style.visibility = "hidden"
  const c = document.querySelector("canvas")
  const r = c.getBoundingClientRect()
  const div = document.createElement("div")
  div.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;pointer-events:none;
    z-index:9999;font-family:'Segoe UI',system-ui,sans-serif;color:#fff;text-align:center;
    background:linear-gradient(rgba(0,0,0,.55),rgba(0,0,0,0) 35%,rgba(0,0,0,0) 80%,rgba(0,0,0,.5))`
  div.innerHTML = `<div style="margin-top:${r.height * 0.05}px;font-size:${r.height * 0.15}px;font-weight:900;letter-spacing:.06em;
      text-shadow:0 0 ${r.height * 0.03}px #ffcc00,0 0 ${r.height * 0.06}px #ff6a00">HEDGEWARS</div>
    <div style="font-size:${r.height * 0.045}px;font-weight:600;letter-spacing:.35em;color:#ffe9a0;
      text-shadow:0 0 ${r.height * 0.015}px #000">WEB PORT</div>
    <div style="position:absolute;bottom:${r.height * 0.04}px;width:100%;font-size:${r.height * 0.035}px;
      letter-spacing:.1em;text-shadow:0 0 6px #000">Free OpenSource game</div>`
  document.body.append(div)
  return { x: r.left, y: r.top, width: r.width, height: r.height }
}

/** In-page: let the scene's tick runner stop at engine tick `stopAt` (wall-clock ticking up to there). */
async function holdAt(stopAt) {
  const s = globalThis.__game.scene.getScene("Game")
  const { tick } = await import("/src/engine/game.ts")
  const { vars } = await import("/src/engine/variables.ts")
  let carry = 0
  s.runTicks = (delta) => {
    carry += Math.max(0, delta)
    let n = 0
    for (; n < 100 && carry >= 1 && vars.GameTicks < stopAt; n++, carry--) tick()
    return n
  }
}

/** In-page: on a human turn select the bazooka, aim up, fire, let the shell fly `after` ticks. */
async function fireBazooka({ seed, after }) {
  const s = globalThis.__game.scene.getScene("Game")
  const { tick } = await import("/src/engine/game.ts")
  const { vars } = await import("/src/engine/variables.ts")
  const { ParseCommand } = await import("/src/engine/commands.ts")
  const { ProcessVisualGears } = await import("/src/engine/visual/visualGears.ts")
  const h = vars.CurrentHedgehog
  if (h?.BotLevel !== 0 || !h.Gear) throw new Error(`seed ${seed}: no human turn at the hold tick`)
  s.scene.pause()
  globalThis.__promoSeed(seed) // render-side Math.random (smoke) from here on
  const step = (n) => {
    for (let i = 0; i < n; i++) {
      tick()
      ProcessVisualGears(1)
    }
  }
  const shell = () => {
    let g = vars.GearsList
    while (g && g.Kind !== 7) g = g.NextGear // gtShell
    return g
  }
  for (let i = 0; i < 6 && h.CurAmmoType !== 3; i++) {
    ParseCommand("slot 1") // cycles slot 1 up to amBazooka = 3
    step(100)
  }
  for (const [cmd, ticks] of [
    ["up", 300],
    ["attack", 600],
  ]) {
    ParseCommand(`+${cmd}`)
    step(ticks)
    ParseCommand(`-${cmd}`)
  }
  for (let i = 0; i < 3000 && !shell(); i++) step(1)
  if (!shell()) throw new Error("no bazooka shell")
  step(after)
  s.view.flush()
  s.gears.update()
  s.visuals.update()
}

// installed headless shell may be a newer build than playwright-core expects
const executablePath = globSync(
  "/opt/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell",
)[0]
const browser = await chromium.launch({
  executablePath,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
})
const ctx = await browser.newContext({
  viewport: { width: 960, height: 600 },
  deviceScaleFactor: SCALE,
})
// mulberry32; __promoSeed restarts the sequence (menu animations draw a timing-dependent amount before)
await ctx.addInitScript(() => {
  let a = 0
  globalThis.__promoSeed = (seed) => {
    a = seed >>> 0
  }
  Math.random = () => {
    a = (a + 0x6d_2b_79_f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
  }
  // the game seed (ui randomSeed) is a UUID
  crypto.randomUUID = () =>
    "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replaceAll("x", () =>
      Math.floor(Math.random() * 16).toString(16),
    )
})
const page = await ctx.newPage()
page.on("pageerror", (e) => console.error(e))
await page.goto(URL, { waitUntil: "load" })
await page.getByText("New game", { exact: true }).click()
const random = page.getByRole("button", { name: /Random game/u })
await random.waitFor()
await page.evaluate((seed) => globalThis.__promoSeed(seed), SEED)
await random.click()
const ticks = () =>
  page.evaluate(async () => (await import("/src/engine/variables.ts")).vars.GameTicks)
await page.waitForFunction(() => globalThis.__game?.scene.isActive("Hud"), undefined, {
  timeout: 120_000,
})
await page.evaluate(holdAt, TICKS)
// rules box and (first game only) Controls box pause the game: close whatever shows until ticks run
const dialog = page.getByRole("button", { name: /^(OK|Close)$/u })
while ((await ticks()) < TICKS) {
  if (await dialog.first().isVisible()) await dialog.first().click()
  await page.waitForTimeout(250)
}
await page.evaluate(fireBazooka, { seed: SEED, after: AFTER })
const clip = await page.evaluate(stage, ZOOM)
await page.waitForTimeout(300)
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, await page.screenshot({ clip, type: "jpeg", quality: 80 }))
console.log(`wrote ${OUT}`)
await browser.close()
