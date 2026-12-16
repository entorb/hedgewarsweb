// Port of uRenderUtils.pas RenderSpeechBubbleTex: bubble texture built from corner/edge/tail sprites
import type { Scene } from "phaser"
import { TSprite } from "../../engine/types.ts"
import { spriteKey } from "../assets/spriteStore.ts"
import { SpritesData } from "../assets/sprites.ts"

// SpeechType 1 say, 2 think, 3 shout: [edge, corner, tail]
const PARTS = [
  [],
  [TSprite.sprSpeechEdge, TSprite.sprSpeechCorner, TSprite.sprSpeechTail],
  [TSprite.sprThoughtEdge, TSprite.sprThoughtCorner, TSprite.sprThoughtTail],
  [TSprite.sprShoutEdge, TSprite.sprShoutCorner, TSprite.sprShoutTail],
] as const

export const speechBubbleSprites = PARTS.flat()

// fnt16 (DejaVuSans-Bold 12) in cNearBlackColor
const FONT = "bold 12px sans-serif"
const LINE_H = 15

// words end after a break char (space, tab, hyphen), like WrapText's break set; the break char stays on its line
function breakWords(s: string): string[] {
  const out: string[] = []
  let cur = ""
  for (const ch of s) {
    cur += ch
    if (ch === " " || ch === "\t" || ch === "-") {
      out.push(cur)
      cur = ""
    }
  }
  if (cur !== "") out.push(cur)
  return out
}

// uUtils.pas WrapText(s, #1, [tab, space, '-'], round(Sqrt(len) * 2)).
// shortcut: greedy wrap at the break chars, not WrapText's exact break choice, port it if long bubbles look off
function wrap(s: string): string[] {
  if (s.length <= 20) return [s]
  const max = Math.round(Math.sqrt(s.length) * 2)
  const lines: string[] = []
  let line = ""
  for (const word of breakWords(s)) {
    if (line !== "" && line.trimEnd().length + word.length > max) {
      lines.push(line.trimEnd())
      line = word
    } else {
      line += word
    }
  }
  lines.push(line.trimEnd())
  return lines
}

const img = (scene: Scene, spr: TSprite): CanvasImageSource =>
  scene.textures.get(spriteKey(spr)).getSourceImage() as CanvasImageSource

// draw a sprite at (x, y), optionally mirrored horizontally (fx) / vertically (fy)
function put(ctx: CanvasRenderingContext2D, src: CanvasImageSource, spr: TSprite, at: number[]) {
  const [x = 0, y = 0, fx = 1, fy = 1] = at
  const d = SpritesData[spr] as (typeof SpritesData)[number]
  ctx.save()
  ctx.translate(x + (fx < 0 ? d.w : 0), y + (fy < 0 ? d.h : 0))
  ctx.scale(fx, fy)
  ctx.drawImage(src, 0, 0, d.w, d.h, 0, 0, d.w, d.h)
  ctx.restore()
}

// edges along the four sides; side edges are the top edge rotated clockwise (outline outwards)
function drawEdges(ctx: CanvasRenderingContext2D, src: CanvasImageSource, d: number[]): void {
  const [edge = 0, ew = 0, eh = 0, cw = 0, ch = 0, rw = 0, th = 0] = d as [TSprite, ...number[]]
  for (let x = cw; x < rw - cw - 1; x += ew) {
    put(ctx, src, edge, [x, 0])
    put(ctx, src, edge, [x, th + ch * 2 - eh - 1, 1, -1])
  }
  for (let y = ch; y < th + ch; y += ew)
    for (const [x, dir] of [
      [rw - eh - 1, 1],
      [0, -1],
    ] as const) {
      ctx.save()
      ctx.translate(x + (dir > 0 ? eh : 0), y)
      ctx.scale(dir, 1)
      ctx.rotate(Math.PI / 2)
      ctx.drawImage(src, 0, 0, ew, eh, 0, 0, ew, eh)
      ctx.restore()
    }
}

// adds (once) a canvas texture `key` holding the bubble; returns false when type is unknown
export function renderSpeechBubbleTex(
  scene: Scene,
  key: string,
  text: string,
  type: number,
): boolean {
  const parts = PARTS[type]
  if (!parts || parts.length === 0) return false
  if (scene.textures.exists(key)) return true
  const [edge, corner, tail] = parts
  const E = SpritesData[edge] as (typeof SpritesData)[number]
  const C = SpritesData[corner] as (typeof SpritesData)[number]
  const T = SpritesData[tail] as (typeof SpritesData)[number]
  const measure = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D
  measure.font = FONT
  const lines = wrap(text || "...")
  const w = Math.max(8, ...lines.map((l) => Math.ceil(measure.measureText(l).width)))
  const textW = Math.trunc((w - (C.w - E.w) * 2) / E.w) * E.w + E.w
  const textH = Math.max(Math.trunc((lines.length * LINE_H + 2 - (C.h - E.w) * 2) / E.w) * E.w, E.w)
  const rw = textW + C.w * 2
  const tex = scene.textures.createCanvas(key, rw, textH + C.h * 2 - E.h + T.h)
  if (!tex) return false
  const ctx = tex.getContext()
  const ci = img(scene, corner)
  put(ctx, ci, corner, [0, 0])
  put(ctx, ci, corner, [0, textH + C.h - 1, 1, -1])
  put(ctx, ci, corner, [rw - C.w - 1, textH + C.h - 1, -1, -1])
  put(ctx, ci, corner, [rw - C.w - 1, 0, -1, 1])
  drawEdges(ctx, img(scene, edge), [edge, E.w, E.h, C.w, C.h, rw, textH])
  put(ctx, img(scene, tail), tail, [C.w, textH + C.h * 2 - E.h - 1])
  const iw = rw - E.h * 2
  const ih = textH + C.h * 2 - E.h * 2
  ctx.fillStyle = "#fff"
  ctx.fillRect(E.h, E.h, iw, ih)
  ctx.font = FONT
  ctx.fillStyle = "#010101"
  ctx.textBaseline = "top"
  lines.forEach((l, i) => {
    const y = E.h + Math.trunc((ih - lines.length * LINE_H) / 2) + i * LINE_H
    ctx.fillText(l, E.h + 1 + Math.trunc((iw - w) / 2), y)
  })
  tex.refresh()
  return true
}
