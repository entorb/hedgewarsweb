// Mission panel (uWorld.pas ShowMission / RenderHelpWindow, drawn at uWorld.pas:1672): icon, caption,
// subcaption and text lines centered above the bottom. Hooks for Lua ShowMission: `show` / `hide`.
import type { GameObjects, Scene } from "phaser"
import type { Mission } from "../../data/mission.ts"
import { hudSize } from "./hudSize.ts"

const MISSION_MS = 5000 // ShowMission time 0 = 5000
const KEY = "missions"

export function preloadMissionIcons(scene: Scene): void {
  scene.load.spritesheet(KEY, "data/Graphics/Missions.png", { frameWidth: 32, frameHeight: 32 })
}

export class MissionPanel {
  private parts: {
    o: GameObjects.Text | GameObjects.Image | GameObjects.Graphics
    dx: number
    dy: number
  }[] = []
  private width = 0
  private height = 0
  private left = 0 // missionTimer
  private held = false // isShowMission
  private force = false // isForceMission

  private readonly scene: Scene

  constructor(scene: Scene) {
    this.scene = scene
  }

  // ms 0 = default; force: releasing the mission key does not hide it
  show(m: Mission, ms = 0, force = false): void {
    for (const p of this.parts) p.o.destroy()
    const style = { fontFamily: "sans-serif", color: "#fff", fontSize: "16px" }
    const texts = [
      this.scene.add.text(0, 0, m.caption, { ...style, fontStyle: "bold" }),
      this.scene.add.text(0, 0, m.subcaption, style),
      ...m.lines.map((l) => this.scene.add.text(0, 0, l, { ...style, fontSize: "14px" })),
    ]
    const w = Math.max(...texts.map((t, i) => t.width + (i < 2 ? 40 : 0))) + 16
    let y = 6
    this.parts = []
    for (const [i, t] of texts.entries()) {
      this.parts.push({ o: t, dx: i < 2 ? 44 : 8, dy: y })
      y += t.height + 2
    }
    this.height = y + 6
    const bg = this.scene.add.graphics()
    bg.fillStyle(0x00_00_00, 0.75).fillRoundedRect(0, 0, w, this.height, 8)
    bg.lineStyle(2, 0xa0_a0_a0).strokeRoundedRect(0, 0, w, this.height, 8)
    const icon = this.scene.add.image(6, 6, KEY, m.icon).setOrigin(0)
    this.parts.unshift({ o: bg, dx: 0, dy: 0 }, { o: icon, dx: 6, dy: 6 })
    for (const p of this.parts) p.o.setDepth(50).setVisible(false)
    this.width = w
    this.left = ms === 0 ? MISSION_MS : ms
    this.force = force
  }

  hide(): void {
    this.left = 0
    this.force = false
  }

  setHeld(on: boolean): void {
    this.held = on
    if (!(on || this.force)) this.hide()
  }

  // the countdown runs once the ready phase is over
  update(delta: number, ready: boolean): void {
    if (!ready && this.left > 0) this.left = Math.max(0, this.left - delta)
    if (this.left === 0) this.force = false
    const visible = this.parts.length > 0 && (this.left > 0 || this.held)
    const { width, height } = hudSize(this.scene)
    const x = Math.round((width - this.width) / 2)
    const y = Math.min(height / 2 + 100, height - 48 - this.height)
    for (const p of this.parts) p.o.setVisible(visible).setPosition(x + p.dx, y + p.dy)
  }
}
