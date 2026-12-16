// Export a PNG and a text snapshot of every screen, for UI review (desktop + mobile).
//
//   pnpm dev   # then:
//   node scripts/gen_screen_exports.mjs [--url=...] [--screen=menu] [--device=mobile]
//
// Writes tmp/screens/<device>-<NN>-<name>.png + .txt. The .txt lists every visible HTML overlay
// text and button (CSS px box, font px, `SMALL` below 44 px touch target, `TINY` below 12 px font).
// Phaser scenes get added to the snapshot once they have UI (HUD, Phase 5).
import { mkdirSync, writeFileSync } from "node:fs"
import process from "node:process"
import { chromium } from "playwright-core"

const args = process.argv.slice(2)
const arg = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)
const URL = arg("url") ?? "http://localhost:5173/"
const OUT = "tmp/screens"
const DEVICES = {
  desktop: { viewport: { width: 1280, height: 800 } },
  mobile: {
    viewport: { width: 800, height: 360 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
}

/** In-page: visible overlay texts and pointer targets. */
function snapshot() {
  const lines = []
  for (const el of document.querySelectorAll("#ui *")) {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    if (r.width === 0 || cs.visibility === "hidden") continue
    const box = `(${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)})`
    const font = Number.parseFloat(cs.fontSize)
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim())
    const text = own.join(" ").trim()
    if (text) lines.push(`T ${box} ${font}px${font < 12 ? " TINY" : ""} ${JSON.stringify(text)}`)
    if (el.matches("button, a, input, select") && !el.disabled) {
      lines.push(`H ${box}${Math.min(r.width, r.height) < 44 ? " SMALL" : ""}`)
    }
  }
  return `${lines.join("\n")}\n`
}

const SCREENS = [
  [
    "menu",
    async () => {
      // menu is the start screen: nothing to open
    },
  ],
]

const only = arg("screen")
const devices = arg("device") ? [arg("device")] : Object.keys(DEVICES)
mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
})
let failed = false
// screens share one page and must run in order: chain them instead of awaiting in a loop
const inOrder = (items, fn) =>
  items.reduce((p, item, i) => p.then(() => fn(item, i)), Promise.resolve())
await inOrder(devices, async (dev) => {
  const ctx = await browser.newContext(DEVICES[dev])
  const page = await ctx.newPage()
  page.on("pageerror", (e) => {
    failed = true
    console.error(`${dev}: ${e}`)
  })
  await page.goto(URL, { waitUntil: "load" })
  await page.waitForFunction(() => globalThis.__game?.scene.isActive("Boot"), undefined, {
    timeout: 20_000,
  })
  await page.waitForTimeout(800)
  await inOrder(SCREENS, async ([name, go], i) => {
    await go(page)
    await page.waitForTimeout(500)
    if (only && only !== name) return
    const file = `${OUT}/${dev}-${String(i + 1).padStart(2, "0")}-${name}`
    await page.screenshot({ path: `${file}.png` })
    writeFileSync(`${file}.txt`, `# ${dev} ${name}\n${await page.evaluate(snapshot)}`)
    console.log(file)
  })
  await ctx.close()
})
await browser.close()
if (failed) process.exit(1)
