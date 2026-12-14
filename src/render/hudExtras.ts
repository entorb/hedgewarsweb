// Web additions on the HUD: current weapon chip, arrows to hedgehogs outside the view and a big
// countdown for the last seconds of a turn. Reads engine state only.
import type { GameObjects, Scene } from "phaser"
import { ammoName, GetCurAmmoEntry } from "../engine/ammos.ts"
import { AMMO_INFINITE, ammoprop_Timerable } from "../engine/consts.ts"
import { hwRound } from "../engine/fixed.ts"
import type { TGear } from "../engine/gears/gear.ts"
import { TAmmoType, TSprite } from "../engine/types.ts"
import { vars } from "../engine/variables.ts"
import { state } from "../ui/state.ts"
import { hudSize, safeInsets } from "./hudSize.ts"
import { frameIndex, spriteKey } from "./spriteStore.ts"
import { teamColor } from "./teamColor.ts"
import { viewState } from "./viewState.ts"

const COUNTDOWN_MS = 5000
const ARROW = 11
const ARROW_MARGIN = 18
const ICON = 52 // ammo icon, left of the text block
const TEXT_X = 66
const COUNT_DY = 28
const FUSE_DY = 54
const AMBER = "#ffcc00"

interface ChipText {
  name: string
  count: string
  fuse: string | null
}

export function chipText(label: string, count: number, timerMs: number | null): ChipText {
  const n = count >= AMMO_INFINITE ? "∞" : String(count)
  return { name: label, count: `×${n}`, fuse: timerMs === null ? null : `${timerMs / 1000}s` }
}

// seconds to show, 0 = no countdown
export const countdownSeconds = (turnMs: number, readyMs: number): number =>
  readyMs > 0 || turnMs <= 0 || turnMs > COUNTDOWN_MS ? 0 : Math.ceil(turnMs / 1000)

// where on the screen border an arrow to the off-screen point (x, y) goes, null = on screen
export function edgeArrow(
  x: number,
  y: number,
  size: { width: number; height: number },
): { x: number; y: number; angle: number } | null {
  const { width, height } = size
  if (x >= 0 && x <= width && y >= 0 && y <= height) return null
  const dx = x - width / 2
  const dy = y - height / 2
  // shorten the line from the screen center until it ends on the inner border
  const k = Math.min(
    (width / 2 - ARROW_MARGIN) / Math.abs(dx),
    (height / 2 - ARROW_MARGIN) / Math.abs(dy),
  )
  return { x: width / 2 + dx * k, y: height / 2 + dy * k, angle: Math.atan2(dy, dx) }
}

export class HudExtras {
  private readonly icon: GameObjects.Sprite
  private readonly label: GameObjects.Text
  private readonly count: GameObjects.Text
  private readonly fuse: GameObjects.Text
  private readonly countdown: GameObjects.Text
  private readonly arrows: GameObjects.Graphics

  // top = y of the chip block, below the pause button (Hud.ts)
  constructor(
    private readonly scene: Scene,
    top: number,
  ) {
    const style = { fontFamily: "sans-serif", color: "#fff", stroke: "#000" }
    this.icon = scene.add.sprite(8, top, spriteKey(TSprite.sprAMAmmos)).setOrigin(0)
    this.label = scene.add.text(TEXT_X, top, "", {
      ...style,
      fontSize: "21px",
      fontStyle: "bold",
      strokeThickness: 4,
    })
    this.count = scene.add.text(TEXT_X, top + COUNT_DY, "", {
      ...style,
      fontSize: "20px",
      fontStyle: "bold",
      strokeThickness: 4,
    })
    this.fuse = scene.add.text(TEXT_X, top + FUSE_DY, "", {
      ...style,
      color: AMBER,
      fontSize: "24px",
      fontStyle: "bold",
      strokeThickness: 5,
    })
    this.countdown = scene.add
      .text(0, 0, "", { ...style, fontSize: "96px", fontStyle: "bold", strokeThickness: 10 })
      .setOrigin(0.5)
    this.arrows = scene.add.graphics()
  }

  update(human: boolean): void {
    this.drawChip(human)
    this.drawCountdown(human)
    this.drawArrows()
  }

  private drawChip(human: boolean): void {
    const hog = vars.CurrentHedgehog
    const ammo = hog?.CurAmmoType ?? TAmmoType.amNothing
    const show = human && hog?.Gear != null && ammo !== TAmmoType.amNothing
    this.icon.setVisible(show)
    this.label.setVisible(show)
    this.count.setVisible(show)
    if (!(show && hog)) {
      this.fuse.setVisible(false)
      return
    }
    const entry = GetCurAmmoEntry(hog)
    const timer = (entry.Propz & ammoprop_Timerable) === 0 ? null : entry.Timer
    const text = chipText(ammoName(ammo), entry.Count, timer)
    this.icon
      .setFrame(frameIndex(this.scene, TSprite.sprAMAmmos, ammo - 1))
      .setDisplaySize(ICON, ICON)
    this.label.setText(text.name)
    this.count.setText(text.count)
    this.fuse.setVisible(text.fuse !== null).setText(text.fuse ?? "")
  }

  private drawCountdown(human: boolean): void {
    const left = vars.TurnTimeLeft
    const seconds = human ? countdownSeconds(left, vars.ReadyTimeLeft) : 0
    this.countdown.setVisible(seconds > 0)
    if (seconds === 0) return
    const { width, height } = hudSize(this.scene)
    // pulses once per second
    this.countdown
      .setText(String(seconds))
      .setPosition(width / 2, height / 4)
      .setScale(1 + (left % 1000) / 3000)
  }

  // shortcut: in wrap worlds the arrow points at the hog itself, not at its nearer replica
  private drawArrows(): void {
    this.arrows.clear()
    if (viewState.ui !== "all" || vars.bShowAmmoMenu) return
    for (const team of vars.TeamsArray.slice(0, vars.TeamsCount))
      for (const hh of team.Hedgehogs)
        if (hh.Gear && hh !== vars.CurrentHedgehog) this.drawArrow(hh.Gear, teamColor(team))
  }

  private drawArrow(g: TGear, color: number): void {
    const cam = this.scene.scene.get("Game").cameras.main
    const toHud = cam.zoom / state.settings.uiScale
    const a = edgeArrow(
      (hwRound(g.X) - cam.worldView.x) * toHud - safeInsets.left,
      (hwRound(g.Y) - cam.worldView.y) * toHud - safeInsets.top,
      hudSize(this.scene),
    )
    if (!a) return
    const corner = (turn: number, r: number): [number, number] => [
      a.x + Math.cos(a.angle + turn) * r,
      a.y + Math.sin(a.angle + turn) * r,
    ]
    const points = [corner(0, ARROW), corner(2.5, ARROW), corner(-2.5, ARROW)].flat() as [
      number,
      number,
      number,
      number,
      number,
      number,
    ]
    this.arrows.fillStyle(color, 0.9).fillTriangle(...points)
    this.arrows.lineStyle(2, 0x00_00_00).strokeTriangle(...points)
  }
}
