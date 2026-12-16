// Ammo menu (uWorld.pas GetAmmoMenuTexture / ShowAmmoMenu): one row per non-empty slot,
// icons from Graphics/AmmoMenu, grayed out with turns left while delayed. Reads engine state,
// acts only through commands (`setweap`, `ammomenu`). Web addition: keyboard highlight + tooltip.
import type { GameObjects, Scene } from "phaser"
import { tr } from "../../data/locale.ts"
import { settings } from "../../data/settings.ts"
import type { TAmmo } from "../../engine/ammoz.ts"
import { ParseCommand } from "../../engine/commands.ts"
import {
  AMMO_INFINITE,
  ammoprop_Utility,
  cHiddenSlotIndex,
  cMaxSlotAmmoIndex,
  cMaxSlotIndex,
} from "../../engine/consts.ts"
import { TAmmoType, TMsgStrId, TSprite } from "../../engine/types.ts"
import { vars } from "../../engine/variables.ts"
import { effectiveBinds } from "../../input/binds.ts"
import { isTouchDevice } from "../../input/device.ts"
import { frameIndex, queueSprite, spriteKey } from "../assets/spriteStore.ts"
import { ammoName } from "./ammoName.ts"
import { hudSize } from "./hudSize.ts"

const AMSlotSize = 32 // uConsts.pas AMSlotSize = 33 with the 1 px grid line below
// Okabe-Ito tints (colorblind-safe), drawn as a cell frame
const TINT_UTILITY = 0x00_72_b2
const TINT_MELEE = 0xe6_9f_00
const TINT_RANGED = 0xcc_79_a7
const TINT_STRATEGIC = 0x00_9e_73
const AIR_SLOT = 5 // air strikes, piano, air mine (F6)
// comic look
const INK = 0x1a_1a_1a
const PAPER = 0xff_f3_d0
const FONT = "'Chalkboard SE', 'Comic Neue', 'Comic Sans MS', 'DejaVu Sans', cursive"
// melee = hits only adjacent (contact): punch, whip, bat, hammer, kamikaze, seduction; tools pick hammer and
// blow torch dig/hit adjacent only. Knife is thrown: ranged.
const MELEE = new Set<TAmmoType>([
  TAmmoType.amFirePunch,
  TAmmoType.amWhip,
  TAmmoType.amBaseballBat,
  TAmmoType.amHammer,
  TAmmoType.amKamikaze,
  TAmmoType.amSeduction,
  TAmmoType.amPickHammer,
  TAmmoType.amBlowTorch,
])

const cellTint = (a: TAmmoType): number => {
  if (vars.Ammoz[a]?.Slot === AIR_SLOT) return TINT_STRATEGIC
  if (((vars.Ammoz[a]?.Ammo.Propz ?? 0) & ammoprop_Utility) !== 0) return TINT_UTILITY
  return MELEE.has(a) ? TINT_MELEE : TINT_RANGED
}

// uInputHandler.pas CheckDefaultSlotKeys: F1..F10 still select slots 1..10 for the current team
function usesDefaultSlotKeys(): boolean {
  const binds = effectiveBinds(settings.binds)
  return Array.from({ length: 10 }, (_, i) => binds[`F${i + 1}`] === `slot${i + 1}`).every(Boolean)
}

const MAT_PAD = 3 // category color around the icon
const MAT = AMSlotSize + MAT_PAD * 2
const CELL = MAT + 2
const BORDER = 8

const cellX = (col: number): number => BORDER + (col + 1) * CELL // + slot number column
const cellY = (row: number): number => BORDER + row * CELL

// web addition: the menu grows with the screen
export const menuScale = (screenHeight: number, touch: boolean): number =>
  Math.min(2.5, Math.max(touch ? 1.2 : 1, screenHeight / 540))

// touch: hud px from the right edge to the Ammo button's left side, measured (the label sets its
// width: "Waffen" is wider than 56 px)
function ammoButtonSpan(): number {
  const a = document.querySelector(".pad-tools .touch-a")?.getBoundingClientRect()
  const box = document.querySelector("#ui .touch")?.getBoundingClientRect()
  return a && box ? (box.right - a.left) / settings.uiScale : 72
}

// screen margins (hud px); touch: left of the Ammo button (it stays tappable to close the menu),
// the other pads hide while the menu is open (style.css .ammo-open)
const margins = (touch: boolean): { right: number; bottom: number; fit: number } =>
  touch
    ? { right: ammoButtonSpan() + 12, bottom: 12, fit: 12 }
    : { right: AMSlotSize, bottom: AMSlotSize, fit: 0 }

const AM_ANIM_MS = 200 // uWorld.pas AMAnimDuration

export const preloadAmmoMenu = (scene: Scene): void => {
  for (const s of [TSprite.sprAMAmmos, TSprite.sprAMAmmosBW]) queueSprite(scene, s, "")
}

// web addition: readable badges instead of the 16 px sprTurnsLeft digits.
// top-left = ammo left, bottom-right = turns until a delayed weapon is usable.
export const cellBadges = (count: number, turns: number): { count: string; turns: string } => ({
  count: count < AMMO_INFINITE ? `${count}x` : "",
  turns: turns >= 0 && turns < 100 ? `${turns}\u23F3` : "",
})

// turns until the weapon is usable; >= 0 means still delayed (uWorld.pas STurns)
const skipTurns = (a: TAmmoType): number =>
  (vars.Ammoz[a]?.SkipTurns ?? 0) - (vars.CurrentTeam?.Clan?.TurnNumber ?? 0)

const visibleSlots = (ammo: TAmmo[][]): number[] =>
  Array.from({ length: cMaxSlotIndex + 1 }, (_, i) => i).filter(
    (i) => i !== cHiddenSlotIndex && (ammo[i]?.[0]?.Count ?? 0) > 0,
  )

const shownEntry = (e: TAmmo | undefined): e is TAmmo =>
  e !== undefined && e.Count > 0 && e.AmmoType !== TAmmoType.amNothing

export interface Cell {
  row: number
  col: number
}

// Arrow step over rows of differing lengths: wraps around, column clamped to the target row.
export function stepHighlight(rowLens: readonly number[], cur: Cell, dx: number, dy: number): Cell {
  const rows = rowLens.length
  if (rows === 0) return cur
  const row = (((cur.row + dy) % rows) + rows) % rows
  const len = rowLens[row] ?? 1
  const col = dx === 0 ? Math.min(cur.col, len - 1) : (((cur.col + dx) % len) + len) % len
  return { row, col }
}

// uStore.pas RenderWeaponTooltip: name, caption, description, availability note
function tooltipText(a: TAmmoType): string {
  const id = vars.Ammoz[a]?.NameId ?? 0
  const extra = skipTurns(a) >= 0 ? `\n\n${tr(1, TMsgStrId.sidNotYetAvailable)}` : ""
  const body = [tr(3, id), "", ...tr(4, id).split("|")].join("\n")
  return `${ammoName(a)}\n${body}${extra}`
}

export class AmmoMenu {
  private readonly root: GameObjects.Container
  private readonly label: GameObjects.Text
  private readonly frame: GameObjects.Graphics
  private readonly tooltip: GameObjects.Text
  private built: TAmmo[][] | null = null
  private builtTurn = -1
  private builtWidth = 0
  private builtHeight = 0
  private baseX = 0
  private shown = false
  private animStart = 0
  private cells: TAmmo[][] = [] // shown entries per row
  private hl: Cell = { row: 0, col: 0 }

  private readonly scene: Scene

  constructor(scene: Scene) {
    this.scene = scene
    this.root = scene.add.container(0, 0).setVisible(false).setDepth(20)
    this.label = scene.add.text(0, 0, "", {
      fontFamily: FONT,
      fontSize: "15px",
      fontStyle: "bold",
      color: "#1a1a1a",
    })
    this.frame = scene.add.graphics()
    this.tooltip = scene.add
      .text(0, 0, "", {
        fontFamily: FONT,
        fontSize: "14px",
        color: "#1a1a1a",
        backgroundColor: "#fff3d0",
        padding: { x: 10, y: 8 },
        wordWrap: { width: 320 },
      })
      .setDepth(20)
      .setVisible(false)
  }

  move(dx: number, dy: number): void {
    this.setHighlight(
      stepHighlight(
        this.cells.map((r) => r.length),
        this.hl,
        dx,
        dy,
      ),
    )
  }

  confirm(): void {
    const e = this.cells[this.hl.row]?.[this.hl.col]
    if (e) this.select(e.AmmoType)
  }

  private setHighlight(c: Cell): void {
    this.hl = c
    const e = this.cells[c.row]?.[c.col]
    this.frame.clear()
    if (!e) {
      this.tooltip.setVisible(false)
      return
    }
    for (const [width, color] of [
      [6, INK],
      [2, 0xff_ff_ff],
    ] as const)
      this.frame.lineStyle(width, color).strokeRoundedRect(cellX(c.col), cellY(c.row), MAT, MAT, 7)
    const count = e.Count < AMMO_INFINITE ? `  ${e.Count}` : ""
    this.label.setText(`${ammoName(e.AmmoType)}${count}`)
    // uWorld.pas ShowAmmoMenu: left of the menu, kept 40 px above the screen bottom
    this.tooltip.setText(tooltipText(e.AmmoType)).setVisible(true)
    this.placeTooltip()
  }

  // web addition: no room left of the menu (portrait phones) → above it, so it covers no cells
  private placeTooltip(): void {
    const t = this.tooltip
    const left = this.baseX - t.displayWidth - 6
    if (left < 0) {
      t.setPosition(0, Math.max(0, this.root.y - t.displayHeight - 6))
      return
    }
    t.setPosition(
      left,
      Math.max(0, Math.min(this.root.y + 1, hudSize(this.scene).height - t.displayHeight - 40)),
    )
  }

  update(): void {
    const ammo = vars.CurrentHedgehog?.Ammo ?? null
    // uWorld.pas ShowAmmoMenu: closes when the turn is over
    if (vars.bShowAmmoMenu && vars.TurnTimeLeft === 0) ParseCommand("ammomenu")
    const show = vars.bShowAmmoMenu && ammo !== null
    const now = this.scene.time.now
    if (show !== this.shown) {
      this.shown = show
      this.animStart = now
    }
    const t = this.animProgress(now)
    const sliding = t < 1
    const visible = show || (sliding && this.built !== null)
    this.root.setVisible(visible)
    if (show) this.rebuildIfStale(ammo)
    else if (!sliding) this.built = null
    const k = show ? 1 - t : t
    const shift = Math.round((hudSize(this.scene).width - this.baseX) * k)
    this.root.setX(this.baseX + shift).setAlpha(show ? t : 1 - t)
    // shown once the slide ends, for an existing highlighted cell (not a stale tooltip flag)
    this.tooltip.setVisible(
      show && shift === 0 && this.cells[this.hl.row]?.[this.hl.col] !== undefined,
    )
  }

  // uWorld.pas AMShowingUp/AMHiding: slide in from the right with alpha, no animation for short turns
  private animProgress(now: number): number {
    if (vars.cHedgehogTurnTime <= 10_000) return 1
    return Math.min(1, (now - this.animStart) / AM_ANIM_MS)
  }

  private rebuildIfStale(ammo: TAmmo[][]): void {
    const turn = vars.CurrentTeam?.Clan?.TurnNumber ?? 0
    if (
      ammo !== this.built ||
      turn !== this.builtTurn ||
      hudSize(this.scene).width !== this.builtWidth ||
      hudSize(this.scene).height !== this.builtHeight
    )
      this.build(ammo)
  }

  private build(ammo: TAmmo[][]): void {
    this.built = ammo
    this.builtTurn = vars.CurrentTeam?.Clan?.TurnNumber ?? 0
    this.root.remove([this.label, this.frame]) // reused across builds: keep them out of the destroy
    this.root.removeAll(true)
    const slots = visibleSlots(ammo)
    this.cells = slots.map((slot) => (ammo[slot] ?? []).filter(shownEntry))
    const w = cellX(cMaxSlotAmmoIndex + 1) + BORDER
    const h = cellY(slots.length + 1) + BORDER
    const bg = this.scene.add.graphics()
    bg.fillStyle(INK, 0.4).fillRoundedRect(7, 7, w, h, 14) // drop shadow
    bg.fillStyle(PAPER).fillRoundedRect(0, 0, w, h, 14)
    bg.lineStyle(4, INK).strokeRoundedRect(0, 0, w, h, 14)
    this.root.add(bg)
    for (const [row, entries] of this.cells.entries()) {
      this.addSlotNumber(row, (slots[row] ?? 0) + 1)
      for (const [col, e] of entries.entries()) this.addCell(bg, e, { row, col })
    }
    this.label.setPosition(BORDER + 4, cellY(slots.length) + 8).setText("")
    this.root.add([this.label, this.frame])
    // web addition: shrink to fit small (portrait) viewports
    const hud = hudSize(this.scene)
    const touch = isTouchDevice()
    const m = margins(touch)
    const scale = Math.min(
      menuScale(this.scene.scale.height, touch),
      (hud.width - m.right - m.fit) / w,
      (hud.height - m.bottom - m.fit) / h,
    )
    this.root.setScale(scale)
    this.tooltip.setScale(scale)
    // render text at its on-screen size, else the scaling blurs it
    const resolution = Math.ceil(scale * settings.uiScale)
    for (const o of [...this.root.list, this.tooltip])
      if (o.type === "Text") (o as GameObjects.Text).setResolution(resolution)
    this.builtWidth = hud.width
    this.builtHeight = hud.height
    // uWorld.pas: bottom right corner of the screen, one slot size off the edges
    this.baseX = hud.width - w * scale - m.right
    this.root.setPosition(this.baseX, hud.height - h * scale - m.bottom)
    this.setHighlight(this.currentCell())
  }

  // the hog's current weapon, else the first cell
  private currentCell(): Cell {
    const a = vars.CurrentHedgehog?.CurAmmoType
    for (const [row, entries] of this.cells.entries()) {
      const col = entries.findIndex((e) => e.AmmoType === a)
      if (col >= 0) return { row, col }
    }
    return { row: 0, col: 0 }
  }

  // uWorld.pas USE_AM_NUMCOLUMN: "F1".. when the slot keys are the defaults, else "1"..
  // touch devices have no keyboard: always plain numbers
  private addSlotNumber(row: number, slot: number): void {
    const text = `${usesDefaultSlotKeys() && !isTouchDevice() ? "F" : ""}${slot}`
    const t = this.scene.add
      .text(BORDER + MAT / 2, cellY(row) + MAT / 2, text, {
        fontFamily: FONT,
        fontSize: "16px",
        fontStyle: "bold",
        color: "#fff",
        stroke: "#1a1a1a",
        strokeThickness: 4,
      })
      .setOrigin(0.5)
    this.root.add(t)
  }

  private addCell(mats: GameObjects.Graphics, e: TAmmo, c: Cell): void {
    const a = e.AmmoType
    // icons are opaque: the category color shows as a mat around them
    mats.fillStyle(cellTint(a)).fillRoundedRect(cellX(c.col), cellY(c.row), MAT, MAT, 7)
    mats.lineStyle(1.5, INK).strokeRoundedRect(cellX(c.col), cellY(c.row), MAT, MAT, 7)
    const x = cellX(c.col) + MAT_PAD
    const y = cellY(c.row) + MAT_PAD
    const st = skipTurns(a)
    const spr = st >= 0 ? TSprite.sprAMAmmosBW : TSprite.sprAMAmmos
    const icon = this.scene.add
      .sprite(x, y, spriteKey(spr), frameIndex(this.scene, spr, a - 1))
      .setOrigin(0)
      .setInteractive()
    icon.on("pointerover", () => this.setHighlight(c))
    icon.on("pointerdown", () => this.select(a))
    this.root.add(icon)
    const badge = cellBadges(e.Count, st)
    this.addBadge(c, badge.count, 0)
    this.addBadge(c, badge.turns, 1)
  }

  // badge over the icon edge; non-interactive so the icon keeps the pointer events.
  // origin 0 = top-left (ammo count), 1 = bottom-right (turns left)
  private addBadge(c: Cell, text: string, origin: 0 | 1): void {
    if (text === "") return
    const x = cellX(c.col) + (origin === 0 ? MAT_PAD : MAT - MAT_PAD)
    const y = cellY(c.row) + (origin === 0 ? MAT_PAD : MAT - MAT_PAD)
    const t = this.scene.add
      .text(x, y, text, {
        fontFamily: FONT,
        fontSize: "13px",
        fontStyle: "bold",
        color: "#fff",
        stroke: "#1a1a1a",
        strokeThickness: 4,
      })
      .setOrigin(origin)
    this.root.add(t)
  }

  // uWorld.pas ShowAmmoMenu bSelected: only usable weapons close the menu
  private select(a: TAmmoType): void {
    if (skipTurns(a) >= 0) return
    ParseCommand("ammomenu")
    ParseCommand(`setweap ${String.fromCodePoint(a)}`)
  }
}
