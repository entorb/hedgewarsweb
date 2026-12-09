import { type GameObjects, Scene } from "phaser"
import { onEngineEvent } from "../../engine/events.ts"
import { hwFloat2Float } from "../../engine/fixed.ts"
import type { TTeam } from "../../engine/gears/gear.ts"
import { teamsState } from "../../engine/teams.ts"
import { vars } from "../../engine/variables.ts"
import { AmmoMenu, preloadAmmoMenu } from "../ammoMenu.ts"

const CAPTION_MS = 2500
const WIND_W = 100
const cTeamHealthWidth = 128 // uConsts.pas
const BAR_H = 16 // Clan HealthTex height
const BAR_EASE = 0.1 // shortcut: exponential ease instead of the linear cSorterWorkTime sorter animation

interface TeamBar {
  name: GameObjects.Text
  y: number // DrawHealthY
  health: number // TeamHealthBarHealth
}

// vgtTeamHealthSorter (uVisualGearsHandlers.pas): living teams by clan health, clan, team health
const sortFactor = (t: TTeam): number =>
  t.TeamHealth > 0
    ? ((t.Clan?.ClanHealth ?? 0) * 8 + (t.Clan?.ClanIndex ?? 0)) * 2 ** 30 + t.TeamHealth
    : 0
const hasHogs = (t: TTeam): boolean => t.TeamHealth > 0 && t.Hedgehogs.some((h) => h.Gear !== null)

// Parallel scene over Game (screen space): turn timer, wind bar, captions, team health bars, ammo menu.
export class Hud extends Scene {
  private timer!: GameObjects.Text
  private caption!: GameObjects.Text
  private wind!: GameObjects.Graphics
  private ammoMenu!: AmmoMenu
  private bars!: GameObjects.Graphics
  private readonly teamBars = new Map<TTeam, TeamBar>()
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
    this.bars = this.add.graphics()
    this.teamBars.clear()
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
    this.drawTeams()
    this.ammoMenu.update()
  }

  private teamBar(t: TTeam): TeamBar {
    let b = this.teamBars.get(t)
    if (!b) {
      const color = `#${((t.Clan?.Color ?? 0xff_ff_ff) & 0xff_ff_ff).toString(16).padStart(6, "0")}`
      const name = this.add
        .text(0, 0, t.TeamName, {
          fontFamily: "sans-serif",
          fontSize: "13px",
          color,
          stroke: "#000",
          strokeThickness: 3,
        })
        .setOrigin(1, 0)
      b = { name, y: 0, health: t.TeamHealth }
      this.teamBars.set(t, b)
    }
    return b
  }

  // uWorld.pas:990 DrawTeams: name tag left of the screen center, health bar right of it, bottom up
  private drawTeams(): void {
    const teams = vars.TeamsArray.slice(0, vars.TeamsCount).sort(
      (a, b) => sortFactor(a) - sortFactor(b),
    )
    const cx = this.scale.width / 2
    const maxHealth = Math.max(teamsState.MaxTeamHealth, 1)
    let ny = -4
    this.bars.clear()
    for (const t of teams) {
      const b = this.teamBar(t)
      b.health += (t.TeamHealth - b.health) * BAR_EASE
      const visible = hasHogs(t)
      b.name.setVisible(visible)
      if (!visible) continue
      ny -= BAR_H + 2
      b.y = b.y === 0 ? ny : b.y + (ny - b.y) * BAR_EASE
      const y = this.scale.height + b.y
      b.name.setPosition(cx - 4, y)
      this.bars.fillStyle(0x00_00_00, 0.6).fillRect(cx, y, cTeamHealthWidth + 4, BAR_H)
      this.bars
        .fillStyle(t.Clan?.Color ?? 0xff_ff_ff, 1)
        .fillRect(cx + 2, y + 2, (cTeamHealthWidth * b.health) / maxHealth, BAR_H - 4)
    }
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
