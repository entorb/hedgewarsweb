import { type GameObjects, Scene } from "phaser"
import { onEngineEvent } from "../../engine/events.ts"
import { hwFloat2Float } from "../../engine/fixed.ts"
import { vars } from "../../engine/variables.ts"
import { AmmoMenu, preloadAmmoMenu } from "../ammoMenu.ts"

const CAPTION_MS = 2500
const WIND_W = 100

// Parallel scene over Game (screen space): turn timer, wind bar, captions, ammo menu.
export class Hud extends Scene {
  private timer!: GameObjects.Text
  private caption!: GameObjects.Text
  private wind!: GameObjects.Graphics
  private ammoMenu!: AmmoMenu
  private captionUntil = 0

  constructor() {
    super("Hud")
  }

  preload(): void {
    preloadAmmoMenu(this)
  }

  create(): void {
    const style = { fontFamily: "sans-serif", color: "#fff", stroke: "#000", strokeThickness: 4 }
    this.timer = this.add.text(8, 8, "", { ...style, fontSize: "16px" })
    this.caption = this.add
      .text(this.scale.width / 2, 40, "", { ...style, fontSize: "22px" })
      .setOrigin(0.5, 0)
    this.wind = this.add.graphics()
    this.ammoMenu = new AmmoMenu(this)
    const off = onEngineEvent((e) => {
      if (e.type !== "caption") return
      this.caption.setText(e.text)
      this.captionUntil = this.time.now + CAPTION_MS
    })
    this.events.once("shutdown", off)
    this.scale.on("resize", (s: { width: number }) => this.caption.setX(s.width / 2))
  }

  update(): void {
    const team = vars.CurrentTeam?.TeamName ?? ""
    const ready = vars.ReadyTimeLeft > 0 ? ` ready ${Math.ceil(vars.ReadyTimeLeft / 1000)}` : ""
    this.timer.setText(`${team}  ${Math.ceil(vars.TurnTimeLeft / 1000)}s${ready}`)
    if (this.time.now > this.captionUntil) this.caption.setText("")
    this.drawWind()
    this.ammoMenu.update()
  }

  // wind bar: centered at the bottom, length ∝ cWindSpeed / cMaxWindSpeed
  private drawWind(): void {
    const ratio = hwFloat2Float(vars.cWindSpeed) / hwFloat2Float(vars.cMaxWindSpeed)
    const cx = this.scale.width - WIND_W - 12
    const y = this.scale.height - 20
    this.wind
      .clear()
      .fillStyle(0x00_00_00, 0.5)
      .fillRect(cx - WIND_W, y, WIND_W * 2, 8)
    this.wind
      .fillStyle(0x6a_b4_ff, 1)
      .fillRect(ratio < 0 ? cx + ratio * WIND_W : cx, y, Math.abs(ratio) * WIND_W, 8)
  }
}
