// Ammo menu (uWorld.pas GetAmmoMenuTexture / ShowAmmoMenu): one row per non-empty slot,
// icons from Graphics/AmmoMenu, grayed out with turns left while delayed. Reads engine state,
// acts only through commands (`setweap`, `ammomenu`). Web addition: keyboard highlight + tooltip.
import type { GameObjects, Scene } from "phaser"
import { tr } from "../data/locale.ts"
import { ammoName } from "../engine/ammos.ts"
import type { TAmmo } from "../engine/ammoz.ts"
import { ParseCommand } from "../engine/commands.ts"
import {
  AMMO_INFINITE,
  ammoprop_Utility,
  cHiddenSlotIndex,
  cMaxSlotAmmoIndex,
  cMaxSlotIndex,
} from "../engine/consts.ts"
import { TAmmoType, TMsgStrId, TSprite } from "../engine/types.ts"
import { vars } from "../engine/variables.ts"
import { effectiveBinds } from "../input/binds.ts"
import { state } from "../ui/state.ts"
import { isTouchDevice } from "../ui/touchControls.ts"
import { hudSize } from "./hudSize.ts"
import { frameIndex, queueSprite, spriteKey } from "./spriteStore.ts"

const AMSlotSize = 32 // uConsts.pas AMSlotSize = 33 with the 1 px grid line below
// Okabe-Ito tints (colorblind-safe), drawn as a cell frame
const TINT_UTILITY = 0x00_72_b2
const TINT_MELEE = 0xe6_9f_00
const TINT_RANGED = 0xcc_79_a7
const TINT_ALPHA = 0.9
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
  if (((vars.Ammoz[a]?.Ammo.Propz ?? 0) & ammoprop_Utility) !== 0) return TINT_UTILITY
  return MELEE.has(a) ? TINT_MELEE : TINT_RANGED
}

// uInputHandler.pas CheckDefaultSlotKeys: F1..F10 still select slots 1..10 for the current team
function usesDefaultSlotKeys(): boolean {
  const team = state.teams.find((t) => t.name === vars.CurrentTeam?.TeamName)
  const binds = effectiveBinds(team?.binds, state.settings.binds)
  return Array.from({ length: 10 }, (_, i) => binds[`F${i + 1}`] === `slot${i + 1}`).every(Boolean)
}

const CELL = AMSlotSize + 1
const BORDER = 2

const AM_ANIM_MS = 200 // uWorld.pas AMAnimDuration

export const preloadAmmoMenu = (scene: Scene): void => {
  for (const s of [TSprite.sprAMAmmos, TSprite.sprAMAmmosBW, TSprite.sprTurnsLeft])
    queueSprite(scene, s, "")
}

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
const TOUCH_SCALE = 1.5

function tooltipText(a: TAmmoType): string {
  const id = vars.Ammoz[a]?.NameId ?? 0
  const extra = skipTurns(a) >= 0 ? `\n\n${tr(1, TMsgStrId.sidNotYetAvailable)}` : ""
  const body = [tr(3, id), "", ...tr(4, id).split("|")].join("\n")
  return `${tr(0, id) || ammoName(a)}\n${body}${extra}`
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

  constructor(private readonly scene: Scene) {
    this.root = scene.add.container(0, 0).setVisible(false).setDepth(20)
    this.root.setScale(isTouchDevice() ? TOUCH_SCALE : 1) // bigger cells for fingers
    this.label = scene.add.text(0, 0, "", {
      fontFamily: "sans-serif",
      fontSize: "13px",
      color: "#fff",
    })
    this.frame = scene.add.graphics()
    this.tooltip = scene.add
      .text(0, 0, "", {
        fontFamily: "sans-serif",
        fontSize: "13px",
        color: "#fff",
        backgroundColor: "#000000d0",
        padding: { x: 8, y: 6 },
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
    this.frame
      .lineStyle(2, 0xff_ff_ff)
      .strokeRect(BORDER + (c.col + 1) * CELL, BORDER + c.row * CELL, AMSlotSize, AMSlotSize)
    const count = e.Count < AMMO_INFINITE ? `  ${e.Count}` : ""
    this.label.setText(`${ammoName(e.AmmoType)}${count}`)
    // uWorld.pas ShowAmmoMenu: left of the menu, kept 40 px above the screen bottom
    this.tooltip.setText(tooltipText(e.AmmoType)).setVisible(true)
    this.tooltip.setPosition(
      this.baseX - this.tooltip.width - 3,
      Math.min(this.root.y + 1, hudSize(this.scene).height - this.tooltip.height - 40),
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
    const w = BORDER * 2 + (cMaxSlotAmmoIndex + 2) * CELL - 1 // + slot number column
    const h = BORDER * 2 + (slots.length + 1) * CELL - 1
    const bg = this.scene.add.graphics()
    bg.fillStyle(0xa0_a0_a0).fillRect(0, 0, w, h)
    bg.fillStyle(0x00_00_00).fillRect(BORDER, BORDER, w - BORDER * 2, h - BORDER * 2)
    this.root.add(bg)
    const fKeys = usesDefaultSlotKeys()
    for (const [row, entries] of this.cells.entries()) {
      this.addSlotNumber(row, `${fKeys ? "F" : ""}${(slots[row] ?? 0) + 1}`)
      for (const [col, e] of entries.entries()) this.addCell(e, { row, col })
    }
    this.label.setPosition(BORDER + 4, h - BORDER - CELL + 8).setText("")
    this.root.add([this.label, this.frame])
    // web addition: shrink to fit small (portrait) viewports
    const hud = hudSize(this.scene)
    this.root.setScale(
      Math.min(
        isTouchDevice() ? TOUCH_SCALE : 1,
        (hud.width - AMSlotSize) / w,
        (hud.height - AMSlotSize) / h,
      ),
    )
    this.builtWidth = hud.width
    this.builtHeight = hud.height
    // uWorld.pas: bottom right corner of the screen, one slot size off the edges
    this.baseX = hudSize(this.scene).width - w * this.root.scaleX - AMSlotSize
    this.root.setPosition(
      this.baseX,
      hudSize(this.scene).height - h * this.root.scaleY - AMSlotSize,
    )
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
  private addSlotNumber(row: number, text: string): void {
    const t = this.scene.add
      .text(BORDER + AMSlotSize / 2, BORDER + row * CELL + AMSlotSize / 2, text, {
        fontFamily: "sans-serif",
        fontSize: "14px",
        color: "#fff",
      })
      .setOrigin(0.5)
    this.root.add(t)
  }

  private addCell(e: TAmmo, c: Cell): void {
    const x = BORDER + (c.col + 1) * CELL
    const y = BORDER + c.row * CELL
    const a = e.AmmoType
    const st = skipTurns(a)
    const spr = st >= 0 ? TSprite.sprAMAmmosBW : TSprite.sprAMAmmos
    const icon = this.scene.add
      .sprite(x, y, spriteKey(spr), frameIndex(this.scene, spr, a - 1))
      .setOrigin(0)
      .setInteractive()
    icon.on("pointerover", () => this.setHighlight(c))
    icon.on("pointerdown", () => this.select(a))
    // icons are opaque: a fill under them stays invisible, so frame the cell instead
    const frame = this.scene.add.rectangle(x + 1, y + 1, AMSlotSize - 2, AMSlotSize - 2)
    this.root.add([icon, frame.setOrigin(0).setStrokeStyle(2, cellTint(a), TINT_ALPHA)])
    if (st >= 0 && st < 100) {
      const turns = this.scene.add
        .sprite(x + AMSlotSize - 16, y + AMSlotSize + 1 - 16, spriteKey(TSprite.sprTurnsLeft))
        .setOrigin(0)
        .setFrame(frameIndex(this.scene, TSprite.sprTurnsLeft, st))
      this.root.add(turns)
    }
  }

  // uWorld.pas ShowAmmoMenu bSelected: only usable weapons close the menu
  private select(a: TAmmoType): void {
    if (skipTurns(a) >= 0) return
    ParseCommand("ammomenu")
    ParseCommand(`setweap ${String.fromCodePoint(a)}`)
  }
}
