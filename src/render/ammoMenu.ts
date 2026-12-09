// Ammo menu (uWorld.pas GetAmmoMenuTexture / ShowAmmoMenu): one row per non-empty slot,
// icons from Graphics/AmmoMenu, grayed out with turns left while delayed. Reads engine state,
// acts only through commands (`setweap`, `ammomenu`).
import type { GameObjects, Scene } from "phaser"
import type { TAmmo } from "../engine/ammoz.ts"
import { ParseCommand } from "../engine/commands.ts"
import {
  AMMO_INFINITE,
  cHiddenSlotIndex,
  cMaxSlotAmmoIndex,
  cMaxSlotIndex,
} from "../engine/consts.ts"
import { TAmmoStrId, TAmmoType, TSprite } from "../engine/types.ts"
import { vars } from "../engine/variables.ts"
import { frameIndex, queueSprite, spriteKey } from "./spriteStore.ts"

const AMSlotSize = 32 // uConsts.pas AMSlotSize = 33 with the 1 px grid line below
const CELL = AMSlotSize + 1
const BORDER = 2

export const preloadAmmoMenu = (scene: Scene): void => {
  for (const s of [TSprite.sprAMAmmos, TSprite.sprAMAmmosBW, TSprite.sprTurnsLeft])
    queueSprite(scene, s, "")
}

// shortcut: English names from the TAmmoStrId enum ("sidClusterBomb" → "Cluster Bomb"), load Locale/*.txt with i18n
export const ammoName = (a: TAmmoType): string =>
  TAmmoStrId[vars.Ammoz[a]?.NameId ?? 0]?.slice(3).replace(/([a-z])([A-Z])/gu, "$1 $2") ?? ""

// turns until the weapon is usable; >= 0 means still delayed (uWorld.pas STurns)
const skipTurns = (a: TAmmoType): number =>
  (vars.Ammoz[a]?.SkipTurns ?? 0) - (vars.CurrentTeam?.Clan?.TurnNumber ?? 0)

const visibleSlots = (ammo: TAmmo[][]): number[] =>
  Array.from({ length: cMaxSlotIndex + 1 }, (_, i) => i).filter(
    (i) => i !== cHiddenSlotIndex && (ammo[i]?.[0]?.Count ?? 0) > 0,
  )

const shownEntry = (e: TAmmo | undefined): e is TAmmo =>
  e !== undefined && e.Count > 0 && e.AmmoType !== TAmmoType.amNothing

export class AmmoMenu {
  private readonly root: GameObjects.Container
  private readonly label: GameObjects.Text
  private built: TAmmo[][] | null = null
  private builtTurn = -1

  constructor(private readonly scene: Scene) {
    this.root = scene.add.container(0, 0).setVisible(false).setDepth(20)
    this.label = scene.add.text(0, 0, "", {
      fontFamily: "sans-serif",
      fontSize: "13px",
      color: "#fff",
    })
  }

  update(): void {
    const ammo = vars.CurrentHedgehog?.Ammo ?? null
    // uWorld.pas ShowAmmoMenu: closes when the turn is over
    if (vars.bShowAmmoMenu && vars.TurnTimeLeft === 0) ParseCommand("ammomenu")
    const show = vars.bShowAmmoMenu && ammo !== null
    this.root.setVisible(show)
    if (!show) {
      this.built = null
      return
    }
    const turn = vars.CurrentTeam?.Clan?.TurnNumber ?? 0
    if (ammo !== this.built || turn !== this.builtTurn) this.build(ammo)
  }

  private build(ammo: TAmmo[][]): void {
    this.built = ammo
    this.builtTurn = vars.CurrentTeam?.Clan?.TurnNumber ?? 0
    this.root.remove(this.label) // reused across builds: keep it out of the destroy
    this.root.removeAll(true)
    const slots = visibleSlots(ammo)
    const w = BORDER * 2 + (cMaxSlotAmmoIndex + 1) * CELL - 1
    const h = BORDER * 2 + (slots.length + 1) * CELL - 1
    const bg = this.scene.add.graphics()
    bg.fillStyle(0xa0_a0_a0).fillRect(0, 0, w, h)
    bg.fillStyle(0x00_00_00).fillRect(BORDER, BORDER, w - BORDER * 2, h - BORDER * 2)
    this.root.add(bg)
    slots.forEach((slot, row) => {
      for (let pos = 0; pos <= cMaxSlotAmmoIndex; pos++) {
        const e = ammo[slot]?.[pos]
        if (shownEntry(e)) this.addCell(e, BORDER + pos * CELL, BORDER + row * CELL)
      }
    })
    this.label.setPosition(BORDER + 4, h - BORDER - CELL + 8).setText("")
    this.root.add(this.label)
    // uWorld.pas: bottom right corner of the screen, one slot size off the edges
    this.root.setPosition(
      this.scene.scale.width - w - AMSlotSize,
      this.scene.scale.height - h - AMSlotSize,
    )
  }

  private addCell(e: TAmmo, x: number, y: number): void {
    const a = e.AmmoType
    const st = skipTurns(a)
    const spr = st >= 0 ? TSprite.sprAMAmmosBW : TSprite.sprAMAmmos
    const icon = this.scene.add
      .sprite(x, y, spriteKey(spr), frameIndex(this.scene, spr, a - 1))
      .setOrigin(0)
      .setInteractive()
    icon.on("pointerover", () => {
      const count = e.Count < AMMO_INFINITE ? `  ${e.Count}` : ""
      this.label.setText(`${ammoName(a)}${count}`)
    })
    icon.on("pointerdown", () => this.select(a))
    this.root.add(icon)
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
