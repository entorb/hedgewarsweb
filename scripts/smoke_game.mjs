#!/usr/bin/env node
// Browser smoke check: open the app, click through UI texts / canvas points, screenshot, fail on page errors.
// Needs a running server (`setsid pnpm dev >tmp/dev.log 2>&1 &`).
// Usage: node scripts/smoke_game.mjs [--url http://localhost:5173/] [--click "Local game"]... [--at 640,450]...
//        [--wait 1500] [--size 1280x720] [--out tmp/smoke.png]
// Steps run in argument order; each step is followed by --wait ms (load too, unless the first step is --click).
import process from "node:process"
import { parseArgs } from "node:util"
import { chromium } from "playwright-core"

const { values, tokens } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:5173/" },
    click: { type: "string", multiple: true },
    at: { type: "string", multiple: true },
    wait: { type: "string", default: "1500" },
    size: { type: "string", default: "1280x720" },
    out: { type: "string", default: "tmp/smoke.png" },
  },
  tokens: true,
})
const wait = Number(values.wait)
const [width, height] = values.size.split("x").map(Number)
const steps = tokens.filter((t) => t.kind === "option" && (t.name === "click" || t.name === "at"))

const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
})
const errors = []
try {
  const page = await browser.newPage({ viewport: { width, height } })
  page.on("pageerror", (e) => errors.push(e.message))
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text())
  })
  await page.goto(values.url)
  // `__game` is a dev-only handle: without it (preview build) fall through to the fixed wait
  await page.waitForFunction(() => !globalThis.__game || globalThis.__game.scene.isActive("Boot"))
  // a text click auto-waits for its target: the fixed wait is only needed before canvas clicks/screenshot
  if (steps[0]?.name !== "click") await page.waitForTimeout(wait)
  // biome-ignore lint/performance/noAwaitInLoops: UI steps must run in order
  for (const step of steps) {
    if (step.name === "click") {
      await page.click(`text=${step.value}`) // NOSONAR
    } else {
      const [x, y] = step.value.split(",").map(Number)
      await page.mouse.click(x, y) // NOSONAR
    }
    await page.waitForTimeout(wait) // NOSONAR
  }
  await page.screenshot({ path: values.out })
} finally {
  await browser.close()
}
process.stdout.write(`screenshot: ${values.out}\n`)
if (errors.length > 0) {
  process.stderr.write(`page errors:\n${errors.join("\n")}\n`)
  process.exit(1)
}
