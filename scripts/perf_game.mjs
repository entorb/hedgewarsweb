#!/usr/bin/env node
// Game speed / frame cost check on a slow device: starts a random game, throttles the CPU via CDP and
// compares engine time (GameTicks gain) with wall time, plus scene update times and GL calls per frame.
// Needs the dev server (engine import, `__game`). Headless frames are GPU-bound (swiftshader): judge JS
// cost by the update times, game speed by the "speed" line (100 % = real time).
// Usage: node scripts/perf_game.mjs [--url http://localhost:5173/] [--throttle 4] [--seconds 25]
//        [--size 1112x834] (default iPad 10.5); CHROME_PATH=<binary> if Playwright's browser is missing.
import process from "node:process"
import { parseArgs } from "node:util"
import { chromium } from "playwright-core"

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:5173/" },
    throttle: { type: "string", default: "4" },
    seconds: { type: "string", default: "25" },
    size: { type: "string", default: "1112x834" },
  },
})
const [width, height] = values.size.split("x").map(Number)
const GL_CALLS = [
  "drawElements",
  "drawArrays",
  "bindFramebuffer",
  "useProgram",
  "bindTexture",
  "bufferSubData",
]

// page side: count GL calls once `__perf.on` is set
function hookGl(names) {
  const st = { on: false, calls: {}, upd: [], hud: [], frame: [] }
  globalThis.__perf = st
  for (const proto of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
    for (const n of names) {
      const orig = proto[n]
      proto[n] = function (...a) {
        if (st.on) st.calls[n] = (st.calls[n] ?? 0) + 1
        return orig.apply(this, a)
      }
    }
  }
}

// page side: closes controls / rules dialogs (they pause the engine)
function closeDialogs() {
  for (const b of document.querySelectorAll("button")) {
    if (b.offsetParent && /^(OK|Close)$/u.test(b.textContent.trim())) b.click()
  }
}

// page side: time both scene updates and the frame interval
function startTiming() {
  const st = globalThis.__perf
  const wrap = (scene, arr) => {
    const orig = scene.sys.sceneUpdate
    scene.sys.sceneUpdate = (t, d) => {
      const t0 = performance.now()
      orig.call(scene, t, d)
      arr.push(performance.now() - t0)
    }
  }
  wrap(globalThis.__game.scene.getScene("Game"), st.upd)
  wrap(globalThis.__game.scene.getScene("Hud"), st.hud)
  let last = performance.now()
  const frame = (t) => {
    st.frame.push(t - last)
    last = t
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  st.on = true
}

// runs in the page: a dev-server URL, not a Node module (a variable keeps knip from resolving it)
const gameTicks = async () => {
  const url = "/src/engine/variables.ts"
  return (await import(url)).vars.GameTicks
}

function stats(a) {
  const s = [...a].sort((x, y) => x - y)
  const at = (f) => s[Math.floor(s.length * f)]?.toFixed(1)
  return `n ${s.length} median ${at(0.5)} p90 ${at(0.9)} max ${s.at(-1)?.toFixed(1)} ms`
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
})
try {
  const ctx = await browser.newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  })
  const page = await ctx.newPage()
  page.on("pageerror", (e) => process.stderr.write(`page error: ${e.message}\n`))
  await page.addInitScript(hookGl, GL_CALLS)
  await page.goto(values.url)
  await page.click("text=New game")
  await page
    .locator("button", { hasText: /Random game/u })
    .first()
    .click()
  await page.waitForFunction(() => globalThis.__game?.scene.isActive("Hud"), null, {
    timeout: 30_000,
  })
  for (let i = 0; i < 4; i++) {
    await page.waitForTimeout(700) // NOSONAR
    await page.evaluate(closeDialogs) // NOSONAR
  }
  await page.evaluate(startTiming)
  const cdp = await ctx.newCDPSession(page)
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(values.throttle) })
  const t0 = await page.evaluate(gameTicks)
  const w0 = Date.now()
  await page.waitForTimeout(Number(values.seconds) * 1000)
  const ticks = (await page.evaluate(gameTicks)) - t0
  const wall = Date.now() - w0
  const st = await page.evaluate(() => globalThis.__perf)
  const perFrame = Object.entries(st.calls).map(
    ([n, c]) => `${n} ${(c / st.frame.length).toFixed(1)}`,
  )
  process.stdout.write(
    [
      `speed ${((ticks / wall) * 100).toFixed(0)} % (${ticks} ticks in ${wall} ms, throttle ${values.throttle}x)`,
      `frame ${stats(st.frame)}`,
      `Game.update ${stats(st.upd)}`,
      `Hud.update ${stats(st.hud)}`,
      `GL per frame: ${perFrame.join(", ")}`,
    ].join("\n") + "\n",
  )
} finally {
  await browser.close()
}
