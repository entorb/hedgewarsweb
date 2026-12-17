import { type GameObjects, Scene } from "phaser"
import type { GameSetup } from "../data/gameConfig.ts"
import { i18n } from "../data/i18n.ts"
import type { Mission } from "../data/mission.ts"
import { overlays } from "../data/overlays.ts"
import { saveSettings, settings } from "../data/settings.ts"
import { cssColor, teamColor } from "../data/teamColor.ts"
import { ammoprop_Power, sfMax } from "../engine/consts.ts"
import { onEngineEvent } from "../engine/events.ts"
import { hwFloat2Float } from "../engine/fixed.ts"
import type { TTeam } from "../engine/gears/gear.ts"
import { teamsState } from "../engine/teams.ts"
import { TAmmoType, TScreenFade, TSprite } from "../engine/types.ts"
import { vars } from "../engine/variables.ts"
import { effectiveBinds, keysFor } from "../input/binds.ts"
import { keyLabel } from "../input/controls.ts"
import { isTouchDevice } from "../input/device.ts"
import { queueSprite, spriteKey } from "../render/assets/spriteStore.ts"
import { AmmoMenu, preloadAmmoMenu } from "../render/hud/ammoMenu.ts"
import { ammoName, captionText } from "../render/hud/ammoName.ts"
import { goalsMission } from "../render/hud/goals.ts"
import { HudExtras } from "../render/hud/hudExtras.ts"
import { hudSize, readSafeInsets, safeInsets } from "../render/hud/hudSize.ts"
import { MissionPanel, preloadMissionIcons } from "../render/hud/missionPanel.ts"
import { teamBarsLayout } from "../render/hud/teamBarsLayout.ts"
import { timerRing } from "../render/hud/timerRing.ts"
import { hasHogs, turnOrder } from "../render/hud/turnOrder.ts"
import { UtilityIcons } from "../render/hud/utilityIcons.ts"
import { viewState } from "../render/viewState.ts"
import { setupLines } from "../ui/overlays/rulesInfo.ts"
import { openRules } from "../ui/overlays/rulesNotice.ts"

const CAPTION_MS = 2500
const BANNER_MS = 2000
const TIMER_X = 8
const RING = 56 // round timer, same size as the touch buttons
const WIND_Y = 8
const RING_COLORS = { white: 0xff_ff_ff, red: 0xff_30_30, green: 0x40_e0_40 }
const RING_CSS = { white: "#fff", red: "#ff3030", green: "#40e040" }
const CAPTION_Y = 52 // below the wind bar
// the banner starts below the caption block instead of at height/3 on short HUDs
const BANNER_MIN_Y = CAPTION_Y + 64

function phaseKey(): string {
  if (vars.ReadyTimeLeft !== 0) return "ready"
  return vars.IsGetAwayTime ? "away" : "turn"
}

// uInputHandler.pas:196 Trusted: keys only drive local human hogs, bots ignore them
export const humanTurn = (): boolean =>
  vars.CurrentTeam != null && !vars.CurrentTeam.ExtDriven && vars.CurrentHedgehog?.BotLevel === 0

// Ammoz[].Ammo.Propz of the current hog's weapon (0 without one)
export function curAmmoProps(): number {
  const a = vars.CurrentHedgehog?.CurAmmoType
  return a === undefined ? 0 : (vars.Ammoz[a]?.Ammo.Propz ?? 0)
}

// web addition: one-time captions at the first human turn (persisted in settings.hintsShown)
const hintTexts = (touch: boolean) =>
  touch
    ? { weapons: () => i18n("Ammo button: weapons"), power: i18n("Hold Fire: power") }
    : { weapons: keyWeaponsHint, power: i18n("Hold Space: power") }

// the current team's weapon menu keys (global binds, else defaults) plus right-click
function keyWeaponsHint(): string {
  const keys = keysFor(effectiveBinds(settings.binds), "ammoMenu").map(keyLabel)
  return i18n("%1: weapons", [...keys, i18n("right-click")].join(" / "))
}
const cTeamHealthWidth = 128 // uConsts.pas
const BAR_H = 16 // Clan HealthTex height
const BAR_EASE = 0.1 // shortcut: exponential ease instead of the linear cSorterWorkTime sorter animation
interface TeamBar {
  name: GameObjects.Text
  y: number // DrawHealthY
  health: number // TeamHealthBarHealth
}

// Parallel scene over Game (screen space): turn timer, wind bar, captions, team health bars, ammo menu.
export class Hud extends Scene {
  private timerGfx!: GameObjects.Graphics
  private timerText!: GameObjects.Text
  // last applied timer label/color: Text.setText/setColor re-render the texture each call
  private timerLabel = ""
  private timerColor = ""
  private phase = { key: "", total: 0 }
  private caption!: GameObjects.Text
  private windBar!: GameObjects.Image
  private windL!: GameObjects.Image
  private windR!: GameObjects.Image
  private windWidth = 0
  private windAcc = 0
  private windLast = 0
  ammoMenu!: AmmoMenu // Game routes keys to it while open
  private utilityIcons!: UtilityIcons
  private extras!: HudExtras
  private bars!: GameObjects.Graphics
  private cinema!: GameObjects.Graphics
  private cinematicSteps = 0
  private fade!: GameObjects.Graphics
  private readonly teamBars = new Map<TTeam, TeamBar>()
  private captionUntil = 0
  private banner!: GameObjects.Text
  private bannerTeam: TTeam | null = null
  private bannerUntil = 0
  private bannerFit = [0, 0] // hud width/height the banner font was fitted to
  private screenFit = [0, 0, 0] // screen width/height and UI scale the camera viewport was set for
  missionPanel!: MissionPanel // Game holds its key, Lua ShowMission will call show()
  private lastAmmo: { hog: unknown; ammo: number } | null = null
  private info: string[] = []
  private rulesPending = false // opens once the first-game controls overlay is closed
  private goals: Mission | null = null
  private readonly hint = hintTexts(isTouchDevice())

  constructor() {
    super("Hud")
  }

  preload(): void {
    preloadAmmoMenu(this)
    preloadMissionIcons(this)
    for (const s of [TSprite.sprWindBar, TSprite.sprWindL, TSprite.sprWindR])
      queueSprite(this, s, "")
  }

  init(data: { setup?: GameSetup }): void {
    this.info = data.setup ? setupLines(data.setup) : []
  }

  create(): void {
    this.cameras.main.setOrigin(0, 0)
    this.screenFit = [0, 0, 0] // update() sets the safe-area viewport
    readSafeInsets()
    const style = { fontFamily: "sans-serif", color: "#fff", stroke: "#000", strokeThickness: 4 }
    this.timerGfx = this.add.graphics()
    this.timerText = this.add
      .text(0, 0, "", { ...style, fontSize: "22px", fontStyle: "bold" })
      .setOrigin(0.5)
    this.timerLabel = ""
    this.timerColor = ""
    this.caption = this.add
      .text(hudSize(this).width / 2, CAPTION_Y, "", { ...style, fontSize: "22px" })
      .setOrigin(0.5, 0)
    this.banner = this.add
      .text(hudSize(this).width / 2, Math.max(hudSize(this).height / 3, BANNER_MIN_Y), "", {
        ...style,
        fontSize: "56px",
        strokeThickness: 8,
      })
      .setOrigin(0.5)
      .setDepth(10) // over the HUD (team bars), below the weapon menu (20)
      .setVisible(false)
    this.bannerTeam = null
    const wsprite = (spr: TSprite): GameObjects.Image =>
      this.add.image(0, 0, spriteKey(spr), "__BASE").setOrigin(0)
    this.windBar = wsprite(TSprite.sprWindBar)
    this.windL = wsprite(TSprite.sprWindL).setVisible(false)
    this.windR = wsprite(TSprite.sprWindR).setVisible(false)
    this.windWidth = 0
    this.windAcc = 0
    this.windLast = this.time.now
    this.bars = this.add.graphics()
    this.cinema = this.add.graphics().setDepth(-1)
    this.fade = this.add.graphics().setDepth(1000)
    this.teamBars.clear()
    Object.assign(this.fadeState, {
      seen: TScreenFade.sfNone,
      mode: TScreenFade.sfNone,
      value: 0,
      speed: 0,
    })
    this.ammoMenu = new AmmoMenu(this)
    this.utilityIcons = new UtilityIcons(this)
    this.extras = new HudExtras(this)
    this.missionPanel = new MissionPanel(this)
    this.lastAmmo = null
    const goals = goalsMission()
    // the mission key still shows the panel; the start notice is a modal dialog
    if (goals) {
      this.missionPanel.show(goals)
      this.missionPanel.hide()
    }
    this.rulesPending = true
    this.goals = goals
    const off = onEngineEvent((e) => {
      if (e.type !== "caption") return
      this.caption.setText(captionText(e.text))
      this.captionUntil = this.time.now + CAPTION_MS
    })
    this.events.once("shutdown", off)
  }

  private layout(): void {
    const z = settings.uiScale
    const sw = this.scale.width
    const sh = this.scale.height
    // computed style only when the screen or UI scale changed (turning the device moves the notch)
    if (sw !== this.screenFit[0] || sh !== this.screenFit[1] || z !== this.screenFit[2]) {
      this.screenFit = [sw, sh, z]
      readSafeInsets()
      const s = safeInsets
      this.cameras.main.setViewport(
        s.left * z,
        s.top * z,
        sw - (s.left + s.right) * z,
        sh - (s.top + s.bottom) * z,
      )
    }
    const { width, height } = hudSize(this)
    this.cameras.main.setZoom(z)
    this.caption.setX(width / 2)
    this.banner.setPosition(width / 2, Math.max(height / 3, BANNER_MIN_Y))
    if (width !== this.bannerFit[0] || height !== this.bannerFit[1]) {
      this.bannerFit = [width, height]
      this.fitBanner()
    }
  }

  // short or narrow HUDs get a smaller banner; long team names shrink to the screen width
  private fitBanner(): void {
    const { width, height } = hudSize(this)
    this.banner.setFontSize(Math.min(56, width / 10, height / 8))
    const limit = width * 0.9
    this.banner.setScale(this.banner.width > limit ? limit / this.banner.width : 1)
  }

  update(_time: number, delta: number): void {
    this.layout()
    // UIDisplay = uiNone hides the whole HUD (hide-bars key with precise + switch)
    this.scene.setVisible(viewState.ui !== "none")
    this.missionPanel.update(delta, vars.ReadyTimeLeft > 0)
    if (this.rulesPending && !overlays.controls) {
      openRules(this.goals, this.info)
      this.rulesPending = false
    }
    this.announceWeapon()
    this.drawCinematic(delta)
    this.drawFade(delta)
    this.drawTimer()
    if (this.time.now > this.captionUntil) this.caption.setText("")
    this.showBanner()
    this.showHints()
    this.drawWind()
    this.drawTeams()
    this.ammoMenu.update()
    this.utilityIcons.update()
    this.extras.update(humanTurn())
  }

  // one-line message at the top (volume, camera, weapon)
  say(text: string): void {
    this.caption.setText(text)
    this.captionUntil = this.time.now + CAPTION_MS
  }

  // web addition: selecting a weapon (F1-F10, menu) prints its name
  private announceWeapon(): void {
    const hog = vars.CurrentHedgehog
    const ammo = hog?.CurAmmoType ?? 0
    const prev = this.lastAmmo
    this.lastAmmo = { hog, ammo }
    if (prev?.hog === hog && prev.ammo !== ammo && humanTurn() && ammo !== TAmmoType.amNothing)
      this.say(ammoName(ammo))
  }

  // uWorld.pas:1428 cinematic bars for bot/remote turns (autoCameraOn assumed). Pascal's HUD hide
  // (isNotHiddenByCinematic) only lasts the one frame steps reach 300, so the HUD stays.
  private drawCinematic(delta: number): void {
    const hh = vars.CurrentHedgehog
    const on = vars.InCinematicMode && (hh === null || hh.Team.ExtDriven || hh.BotLevel !== 0)
    const steps = this.cinematicSteps + (on ? delta : -delta)
    this.cinematicSteps = Math.min(300, Math.max(0, steps))
    this.cinema.clear()
    if (this.cinematicSteps === 0) return
    const { width, height } = hudSize(this)
    const h = (height * this.cinematicSteps) / 2048
    this.cinema
      .fillStyle(0x00_00_00)
      .fillRect(0, 0, width, h)
      .fillRect(0, height - h, width, h)
  }

  // uWorld.pas:1788 screen fade (start, Sudden Death flash, end of game), Lag = real ms.
  // Engine only requests a fade (mode + start value + speed); the view animates a local copy.
  private readonly fadeState = {
    seen: TScreenFade.sfNone as TScreenFade,
    mode: TScreenFade.sfNone as TScreenFade,
    value: 0,
    speed: 0,
  }
  private drawFade(delta: number): void {
    this.fade.clear()
    const st = this.fadeState
    if (vars.ScreenFade !== st.seen) {
      st.seen = vars.ScreenFade
      st.mode = vars.ScreenFade
      st.value = vars.ScreenFadeValue
      st.speed = vars.ScreenFadeSpeed
    }
    const f = st.mode
    if (f === TScreenFade.sfNone) return
    const step = Math.round(delta) * st.speed
    if (f === TScreenFade.sfToBlack || f === TScreenFade.sfToWhite) {
      st.value = Math.min(sfMax, st.value + step)
    } else {
      st.value = Math.max(0, st.value - step)
    }
    const white = f === TScreenFade.sfToWhite || f === TScreenFade.sfFromWhite
    const { width, height } = hudSize(this)
    this.fade.fillStyle(white ? 0xff_ff_ff : 0, st.value / sfMax).fillRect(0, 0, width, height)
    if (st.value === 0 || st.value === sfMax) {
      st.mode = TScreenFade.sfNone
    }
  }

  // web addition: "Next: <team>" banner in clan color when a human team's turn starts
  private showBanner(): void {
    const t = vars.CurrentTeam
    if (t !== this.bannerTeam) {
      this.bannerTeam = t
      if (t && humanTurn()) {
        this.banner.setText(i18n("Next: %1", t.TeamName)).setColor(cssColor(teamColor(t)))
        this.fitBanner()
        this.bannerUntil = this.time.now + BANNER_MS
      }
    }
    const left = this.bannerUntil - this.time.now
    this.banner.setVisible(left > 0).setAlpha(Math.min(1, left / 400))
  }

  private showHints(): void {
    if (!humanTurn() || this.time.now < this.captionUntil) return
    this.hintOnce(this.hint.weapons())
    if (curAmmoProps() & ammoprop_Power) this.hintOnce(this.hint.power)
  }

  // shown after the current caption expired, never over an engine caption
  private hintOnce(text: string): void {
    const shown = settings.hintsShown
    if (this.time.now < this.captionUntil || shown.includes(text)) return
    shown.push(text)
    void saveSettings()
    this.caption.setText(text)
    this.captionUntil = this.time.now + CAPTION_MS
  }

  private teamBar(t: TTeam): TeamBar {
    let b = this.teamBars.get(t)
    if (!b) {
      const color = cssColor(teamColor(t))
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
    const all = vars.TeamsArray.slice(0, vars.TeamsCount)
    // current team on top, then in play order; teams without hogs are hidden
    const order = turnOrder(all, vars.CurrentTeam)
    const teams = [...all.filter((t) => !order.includes(t)), ...order.slice().reverse()]
    const cx = hudSize(this).width / 2
    const nameW = Math.max(0, ...teams.filter(hasHogs).map((t) => this.teamBar(t).name.width))
    const lay = teamBarsLayout({ cx, ...this.freeGap(), nameW, barW: cTeamHealthWidth })
    const maxHealth = Math.max(teamsState.MaxTeamHealth, 1)
    let ny = -4
    this.bars.clear()
    for (const t of teams) {
      const b = this.teamBar(t)
      b.health += (t.TeamHealth - b.health) * BAR_EASE
      const visible = hasHogs(t) && viewState.ui === "all"
      b.name.setVisible(visible && lay.names)
      if (!visible) continue
      ny -= BAR_H + 2
      b.y = b.y === 0 ? ny : b.y + (ny - b.y) * BAR_EASE
      const y = hudSize(this).height + b.y
      b.name.setPosition(lay.barX - 4, y)
      const fillW = (lay.barW * b.health) / maxHealth
      this.bars.fillStyle(0x00_00_00, 0.6).fillRect(lay.barX, y, lay.barW + 4, BAR_H)
      this.bars.fillStyle(teamColor(t), 1).fillRect(lay.barX + 2, y + 2, fillW, BAR_H - 4)
      this.splitLines(t, { x: lay.barX + 2, y: y + 2 }, fillW)
    }
  }

  // hud x range between the bottom touch button groups (whole width without them, e.g. desktop)
  private freeGap(): { gapL: number; gapR: number } {
    const z = settings.uiScale
    const edge = (sel: string, side: "left" | "right"): number | null => {
      const r = document.querySelector(sel)?.getBoundingClientRect()
      return r?.width ? r[side] / z - safeInsets.left : null
    }
    return {
      gapL: (edge(".pad-move", "right") ?? 0) + 4,
      gapR: (edge(".pad-aim", "left") ?? hudSize(this).width) - 4,
    }
  }

  // web addition: one dark line per hedgehog share, scaled to the eased bar width
  private splitLines(t: TTeam, at: { x: number; y: number }, fillW: number): void {
    const total = Math.max(t.TeamHealth, 1)
    let cum = 0
    this.bars.fillStyle(0x00_00_00, 0.8)
    for (const h of t.Hedgehogs) {
      const hp = h.Gear?.Health ?? 0
      if (hp <= 0) continue
      cum += hp
      const lx = Math.round((fillW * cum) / total)
      if (lx > 0 && lx < fillW) this.bars.fillRect(at.x + lx - 1, at.y, 1, BAR_H - 4)
    }
  }

  // ring of the round clock (uWorld.pas shows digits): fraction of the running phase left
  private drawTimer(): void {
    const key = phaseKey()
    const left = key === "ready" ? vars.ReadyTimeLeft : vars.TurnTimeLeft
    // the phase length is not stored: ready delay is known, turn/retreat start at their first tick
    if (key !== this.phase.key || left > this.phase.total) this.phase = { key, total: left }
    const ring = timerRing(vars.TurnTimeLeft, vars.ReadyTimeLeft, this.phase.total)
    this.timerGfx.clear()
    this.timerText.setVisible(ring !== null)
    if (!ring) return
    const c = RING_COLORS[ring.color]
    const cx = TIMER_X + RING / 2
    const cy = 8 + RING / 2
    const r = RING / 2 - 3
    this.timerGfx.fillStyle(0x00_00_00, 0.45).fillCircle(cx, cy, RING / 2)
    this.timerGfx.lineStyle(5, 0x00_00_00, 0.6).strokeCircle(cx, cy, r)
    if (ring.fraction > 0) {
      const top = -Math.PI / 2
      this.timerGfx.lineStyle(5, c).beginPath()
      this.timerGfx.arc(cx, cy, r, top, top + ring.fraction * Math.PI * 2, false)
      this.timerGfx.strokePath()
    }
    this.timerText.setPosition(cx, cy)
    const label = String(ring.seconds)
    if (label !== this.timerLabel) {
      this.timerLabel = label
      this.timerText.setText(label)
    }
    const color = RING_CSS[ring.color]
    if (color !== this.timerColor) {
      this.timerColor = color
      this.timerText.setColor(color)
    }
  }

  // uWorld.pas wind indicator; WindBarWidth eases 1 px / 10 ms to cWindSpeed * 72 / cMaxWindSpeed (vgtSmoothWindBar)
  private drawWind(): void {
    const now = this.time.now
    this.windAcc += Math.min(now - this.windLast, 200)
    this.windLast = now
    const target = Math.round(
      (hwFloat2Float(vars.cWindSpeed) * 72) / (hwFloat2Float(vars.cMaxWindSpeed) || 1),
    )
    for (; this.windAcc >= 10; this.windAcc -= 10) {
      this.windWidth = Math.max(
        -73,
        Math.min(73, this.windWidth + Math.sign(target - this.windWidth)),
      )
    }
    const { width } = hudSize(this)
    // top center, clear of the bottom touch buttons
    const x = Math.floor((width - this.windBar.width) / 2)
    const y = WIND_Y // camera viewport already excludes the safe insets
    const w = this.windWidth
    this.windBar.setPosition(x, y)
    this.windR.setVisible(w > 0)
    this.windL.setVisible(w < 0)
    if (w > 0) {
      const sx = 8 - (Math.floor(now / 64) % 9)
      this.windR.setCrop(sx, 0, w, 13).setPosition(x + 77 - sx, y + 2)
    } else if (w < 0) {
      const sx = (((w + Math.floor(now / 64)) % 9) + 9) % 9
      this.windL.setCrop(sx, 0, -w, 13).setPosition(x + 74 + w - sx, y + 2)
    }
  }
}
