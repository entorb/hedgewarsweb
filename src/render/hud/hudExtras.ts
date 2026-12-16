// Web additions on the HUD: arrows to hedgehogs outside the view and a big
// countdown for the last seconds of a turn. Reads engine state only.
import type { GameObjects, Scene } from "phaser"
import { settings } from "../../data/settings.ts"
import { teamColor } from "../../data/teamColor.ts"
import { hwRound } from "../../engine/fixed.ts"
import type { TGear } from "../../engine/gears/gear.ts"
import { vars } from "../../engine/variables.ts"
import { viewState } from "../viewState.ts"
import { hudSize, safeInsets } from "./hudSize.ts"

const COUNTDOWN_MS = 5000
const ARROW = 11
const ARROW_MARGIN = 18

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
  private readonly countdown: GameObjects.Text
  private readonly arrows: GameObjects.Graphics

  private readonly scene: Scene

  constructor(scene: Scene) {
    this.scene = scene
    const style = { fontFamily: "sans-serif", color: "#fff", stroke: "#000" }
    this.countdown = scene.add
      .text(0, 0, "", { ...style, fontSize: "96px", fontStyle: "bold", strokeThickness: 10 })
      .setOrigin(0.5)
    this.arrows = scene.add.graphics()
  }

  update(human: boolean): void {
    this.drawCountdown(human)
    this.drawArrows()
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
    for (let i = 0; i < vars.TeamsCount; i += 1) {
      const team = vars.TeamsArray[i]
      if (!team) continue
      for (const hh of team.Hedgehogs)
        if (hh.Gear && hh !== vars.CurrentHedgehog) this.drawArrow(hh.Gear, teamColor(team))
    }
  }

  private drawArrow(g: TGear, color: number): void {
    const cam = this.scene.scene.get("Game").cameras.main
    const toHud = cam.zoom / settings.uiScale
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
