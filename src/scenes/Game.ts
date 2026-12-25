import { type Input, Scene } from "phaser"
import { engineConfig, type GameSetup } from "../data/gameConfig.ts"
import { tr } from "../data/locale.ts"
import { overlays } from "../data/overlays.ts"
import { defaultSchemes, defaultWeaponSets } from "../data/presets.ts"
import { saveSettings } from "../data/settings.ts"
import { teamColor } from "../data/teamColor.ts"
import { sampleTeams } from "../data/teams.ts"
import { statsWrite } from "../data/webStats.ts"
import { setThinker } from "../engine/ai/ai.ts"
import { cycleWeapon } from "../engine/ammos.ts"
import { ParseCommand } from "../engine/commands.ts"
import { EXPLAutoSound, gstChooseTarget, MSGPARAM_INVALID } from "../engine/consts.ts"
import { onEngineEvent } from "../engine/events.ts"
import { hwRound } from "../engine/fixed.ts"
import { applyConfig, initEngine, startGame, tick } from "../engine/game.ts"
import type { TGear } from "../engine/gears/gear.ts"
import { HHGetBouncinessMsg, HHGetTimerMsg } from "../engine/gears/hedgehog.ts"
import { doMakeExplosion } from "../engine/gears/utils.ts"
import { landState } from "../engine/land/land.ts"
import { themeState } from "../engine/land/theme.ts"
import type { GameStats } from "../engine/stats.ts"
import { TAmmoType, TGameState, TGearType, TMsgStrId, TWorldEdge } from "../engine/types.ts"
import { vars } from "../engine/variables.ts"
import { ProcessVisualGears } from "../engine/visual/visualGears.ts"
import { type Action, actionCommand, attachKeyboard, createActionInput } from "../input/actions.ts"
import { ammoAdjustment } from "../input/ammoAdjustment.ts"
import { effectiveBinds } from "../input/binds.ts"
import { type CursorKey, cursorDelta, edgeDir, isCursorKey, keyVector } from "../input/cursor.ts"
import { isTouchDevice } from "../input/device.ts"
import { createEdgeMouse } from "../input/edgeMouse.ts"
import { createGamepad, padStick } from "../input/gamepad.ts"
import { createWheel } from "../input/wheel.ts"
import { ammoIconUrl } from "../render/assets/ammoIconUrl.ts"
import { buildLand, type LandBuild } from "../render/assets/landLoader.ts"
import { applyVolume, attachSound, playMusic, toggleMute } from "../render/audio/sound.ts"
import type { AmmoMenu } from "../render/hud/ammoMenu.ts"
import { createTickRunner } from "../render/tickRunner.ts"
import {
  resetViewState,
  rotateMask,
  rotateTags,
  tagsFromFlags,
  viewState,
} from "../render/viewState.ts"
import { Backdrop, preloadBackdrop } from "../render/views/backdrop.ts"
import { GearView, preloadGearSprites } from "../render/views/gearView.ts"
import { LandView } from "../render/views/landView.ts"
import { preloadVisualSprites, VisualView } from "../render/views/visualView.ts"
import { WrapView } from "../render/views/wrapView.ts"
import { clearUi } from "../ui/core/dom.ts"
import { saveTeams, state } from "../ui/core/state.ts"
import { attachControlsKey, closeControls, openControls } from "../ui/overlays/controlsOverlay.ts"
import { closePause, openPause, type PauseTeam } from "../ui/overlays/pauseMenu.ts"
import { closeRules } from "../ui/overlays/rulesNotice.ts"
import { type HealthSample, showStats } from "../ui/overlays/stats.ts"
import { mountHudButtons, mountTouchControls } from "../ui/overlays/touchControls.ts"
import { createWorkerThinker } from "../workers/aiThinker.ts"
import { curAmmoProps, type Hud, humanTurn } from "./Hud.ts"
import { createNetDriver, type NetDriver } from "./netGame.ts"

const aiThinker = createWorkerThinker()

const DEBUG_RADIUS = 50

// web addition: arrow key-downs steer the open weapon menu instead of the hog
const menuSteps: Partial<Record<Action, [number, number]>> = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, -1],
  down: [0, 1],
}

// true: the key-down went to the open weapon menu (key-ups always reach the engine)
function menuKey(menu: AmmoMenu | undefined, action: Action): boolean {
  if (!(menu && vars.bShowAmmoMenu && humanTurn())) return false
  const step = menuSteps[action]
  if (step) menu.move(step[0], step[1])
  else if (action === "jump" || action === "attack") menu.confirm()
  else return false
  return true
}

// ?seed= debugging without the menu: default scheme, weapons and the two sample teams
function debugSetup(seed: string): GameSetup {
  return {
    map: { seed, theme: "Nature", mapgen: 0, templateFilter: 0, featureSize: 12, mazeSize: 0 },
    scheme: defaultSchemes[0] as GameSetup["scheme"],
    ammo: (defaultWeaponSets[0] as { ammo: string }).ammo,
    teams: sampleTeams().map((team, i) => ({ team, color: i, hogCount: 4 })),
  }
}

const fmtVolume = (v: number): string => tr(1, TMsgStrId.sidVolume).replace("%1", String(v))

const EDGE_PX = 40 // screen-edge scroll band
const EDGE_HOLD_MS = 200 // a shorter touch in the band is a tap or swipe

export class Game extends Scene {
  private view!: LandView
  private land: LandBuild | undefined
  private pollPad: ((muted: boolean) => void) | undefined
  private wasPaused = false
  private readonly curHeld = new Set<CursorKey>()
  private precise = false
  private switchHeld = false
  private startZoom = 1
  private pinned: TGear | null = null // find-hog: follow target until the engine picks its own
  private readonly volKeys = [false, false] // up, down
  private volAcc = 0
  private released: TGear | null = null // follow target the player scrolled away from
  private dragged = false // the pointer press panned or scrolled: its release is no tap
  private edgeMouse?: ReturnType<typeof createEdgeMouse>
  private setup!: GameSetup
  private gears!: GearView
  private backdrop!: Backdrop
  private wrap?: WrapView
  private visuals!: VisualView
  private readonly runTicks = createTickRunner(tick)
  private netDriver: NetDriver | null = null
  private readonly cleanup: (() => void)[] = []
  private stats: GameStats | null = null
  // per turn: health of each team (siClanHealth graph on the stats page)
  private health: HealthSample[] = []
  private landSize = { width: 1, height: 1 }

  constructor() {
    super("Game")
  }

  // setup: from the menu (engine config, see data/gameConfig.ts engineConfig); ?seed= for debugging
  init(data: { land?: LandBuild; setup?: GameSetup }): void {
    this.stats = null
    this.health = []
    const seed =
      data.setup?.map.seed ??
      new URLSearchParams(location.search).get("seed") ??
      Math.random().toString(36).slice(2)
    this.setup = data.setup ?? debugSetup(seed)
    this.land = data.land
    // without a prebuilt land (?seed= debugging): load theme/map files, then start again with it
    if (!this.land)
      buildLand(this.setup, false).then(
        (land) => this.scene.restart({ setup: this.setup, land }),
        (err: unknown) => {
          console.error("land build failed", err)
          this.scene.start("Boot")
        },
      )
  }

  preload(): void {
    if (this.land) preloadBackdrop(this, this.land)
    preloadGearSprites(this, this.setup.map.theme)
    preloadVisualSprites(this, this.setup.map.theme)
  }

  create(): void {
    if (!this.land) return
    const { width, height } = this.land
    this.backdrop = new Backdrop(this, this.land)
    this.view = new LandView(this, this.land)
    setThinker(aiThinker)
    initEngine()
    applyConfig(engineConfig(this.setup))
    startGame()
    const { net } = this.setup
    this.netDriver = net ? createNetDriver(net, (alert) => this.leaveNet(alert)) : null
    this.gears = new GearView(this)
    this.visuals = new VisualView(this)
    this.wrap =
      landState.WorldEdge === TWorldEdge.weWrap
        ? new WrapView(this, this.view, this.backdrop.objects())
        : undefined
    const st = state.settings
    resetViewState(landState.GameFlags, tagsFromFlags(st.tagName, st.tagHealth))
    this.scene.launch("Hud", { setup: this.setup })
    this.cleanup.push(
      attachSound(this, this.land.theme),
      playMusic(this, themeState.MusicFN),
      () => this.scene.stop("Hud"),
      onEngineEvent((e) => {
        if (e.type === "landChanged") this.view.markDirty(e.rect.x, e.rect.y, e.rect.w, e.rect.h)
        else if (e.type === "turnStart") this.sampleHealth()
        else if (e.type === "shakeCamera") this.shakeCamera(e.amount)
        else if (e.type === "gameStats") {
          this.sampleHealth()
          this.stats = e.stats
        }
      }),
    )
    this.setupCamera(width, height)
    this.setupInput()
    if (!state.settings.seenControls) {
      state.settings.seenControls = true
      void saveSettings()
      openControls()
    }
    // one battle started, also after "Play again"; quitting to the menu does not count
    void statsWrite("hedgewars")
    this.events.once("shutdown", () => {
      this.netDriver?.dispose()
      this.netDriver = null
      for (const fn of this.cleanup.splice(0)) fn()
    })
  }

  private setupCamera(width: number, height: number): void {
    const cam = this.cameras.main
    this.landSize = { width, height }
    this.setZoom(Math.max(this.scale.width / width, 0.5) * state.settings.zoom)
    this.startZoom = cam.zoom
    cam.centerOn(width / 2, height / 2)
    const refit = (): void => this.setZoom(cam.zoom)
    this.scale.on("resize", refit)
    this.events.once("shutdown", () => this.scale.off("resize", refit))
    this.input.addPointer(1) // second finger for pinch zoom
    let pinch = 0 // previous finger distance while two pointers are down
    const { pointer1, pointer2 } = this.input
    this.input.on("pointermove", (p: Input.Pointer) => {
      this.gears.cursorOverride = null // the mouse takes the target cursor back
      if (!(p.isDown && this.onCanvas(p))) return
      if (
        pointer1.isDown &&
        pointer2.isDown &&
        this.onCanvas(pointer1) &&
        this.onCanvas(pointer2)
      ) {
        this.dragged = true // no tap "put" after the pinch
        const d = Math.hypot(pointer1.x - pointer2.x, pointer1.y - pointer2.y)
        if (pinch > 0 && d > 0) this.zoomBy(d / pinch)
        pinch = d
        return
      }
      pinch = 0
      if (this.edgeTouch() === p) return
      this.dragged ||= p.getDistance() > 8
      if (this.dragged) this.release()
      cam.scrollX -= (p.x - p.prevPosition.x) / cam.zoom
      cam.scrollY -= (p.y - p.prevPosition.y) / cam.zoom
    })
    this.input.mouse?.disableContextMenu()
    this.input.on("pointerdown", (p: Input.Pointer) => {
      this.dragged = pointer1.isDown && pointer2.isDown // second finger: pinch, never a tap
      pinch = 0 // a new pinch starts from its own finger distance
      // QTfrontend binds.cpp: right mouse button = "ammomenu"
      if (p.rightButtonDown()) ParseCommand("ammomenu")
    })
    // debug: click = explosion (engine-side, so gears get shoved and damaged)
    this.input.on("pointerup", (p: Input.Pointer) => {
      if (!this.onCanvas(p)) return
      // uTouch/QTfrontend binds: left click while choosing a target = "put" (world coordinates)
      if (
        !(this.dragged || vars.bShowAmmoMenu || p.rightButtonReleased()) &&
        vars.isCursorVisible
      ) {
        this.putAt({ x: p.worldX, y: p.worldY })
        return
      }
      // dev builds only: players must not blow up the map by clicking
      if (import.meta.env.DEV && !(this.dragged || vars.bShowAmmoMenu || p.rightButtonReleased()))
        doMakeExplosion(
          Math.round(p.worldX),
          Math.round(p.worldY),
          DEBUG_RADIUS,
          null,
          EXPLAutoSound,
        )
    })
    this.input.on("pointerdown", (p: Input.Pointer) => {
      if (p.middleButtonDown()) this.resetZoom()
    })
    this.setupWindowPointer()
  }

  // wheel and edge-scroll mouse come from window events (see input/wheel.ts, input/edgeMouse.ts)
  private setupWindowPointer(): void {
    const wheel = createWheel()
    const onWheel = (e: WheelEvent): void => {
      if (e.target !== this.game.canvas) return
      e.preventDefault() // no browser page zoom or history swipe
      const move = wheel(e)
      if ("zoom" in move) {
        this.zoomBy(move.zoom)
        return
      }
      const cam = this.cameras.main
      cam.scrollX += move.x / cam.zoom
      cam.scrollY += move.y / cam.zoom
      this.release()
    }
    // capture: runs before Phaser reads the deltas
    const opts = { capture: true, passive: false }
    globalThis.addEventListener("wheel", onWheel, opts)
    const mouse = createEdgeMouse(globalThis, () => this.scale)
    this.edgeMouse = mouse
    this.cleanup.push(mouse.detach, () => globalThis.removeEventListener("wheel", onWheel, opts))
  }

  // cursor / put / precise bookkeeping of the view; true = consumed
  private viewAction(action: Action, down: boolean): boolean {
    if (isCursorKey(action)) {
      this.curHeld[down ? "add" : "delete"](action)
      return true
    }
    if (action === "precise") this.precise = down
    if (action === "switch") this.switchHeld = down
    const handler = this.viewActions[action]
    handler?.(down)
    return handler !== undefined
  }

  private hud(): Hud {
    return this.scene.get("Hud") as Hud
  }

  // actions handled by the view alone (uCommandHandlers chZoomReset, chFindhh, chRotateMask ...)
  private readonly viewActions: Partial<Record<Action, (down: boolean) => void>> = {
    put: (down) => {
      if (down && vars.isCursorVisible) this.putAt(this.cursorWorld())
    },
    zoomIn: (down) => down && this.zoomBy(1.25),
    zoomOut: (down) => down && this.zoomBy(0.8),
    zoomReset: (down) => down && this.resetZoom(),
    findHog: (down) => down && this.toggleAutoCamera(),
    hideBars: (down) => down && rotateMask({ precise: this.precise, switch: this.switchHeld }),
    rotateTags: (down) =>
      down && rotateTags({ precise: this.precise, switch: this.switchHeld }, landState.GameFlags),
    gearInfo: (down) => {
      if (down) viewState.gearInfo = !viewState.gearInfo
    },
    mute: (down) =>
      down &&
      this.hud().say(toggleMute() ? tr(1, TMsgStrId.sidMute) : fmtVolume(state.settings.volume)),
    mission: (down) => this.hud().missionPanel.setHeld(down),
    volUp: (down) => {
      this.volKeys[0] = down
    },
    volDown: (down) => {
      this.volKeys[1] = down
    },
  }

  // chFindhh: auto camera on/off; on = look at the current hog again
  private toggleAutoCamera(): void {
    if (vars.CurrentHedgehog === null) return
    viewState.autoCamera = !viewState.autoCamera
    this.pinned = viewState.autoCamera ? (vars.CurrentHedgehog.Gear ?? null) : null
    this.released = null
    this.hud().say(
      tr(1, viewState.autoCamera ? TMsgStrId.sidAutoCameraOn : TMsgStrId.sidAutoCameraOff),
    )
  }

  private resetZoom(): void {
    this.setZoom(this.startZoom)
  }

  /** zoom + bounds: one land height above and beside the land, but always at least one screen tall
   * and ending at the land bottom (a taller view would center on the bounds: land cut off at the bottom) */
  private setZoom(zoom: number): void {
    const cam = this.cameras.main
    const { width, height } = this.landSize
    const top = Math.min(-height, height - this.scale.height / zoom)
    cam.setBounds(-width, top, width * 3, height - top).setZoom(zoom)
  }

  // uGame.pas: held volume keys change the volume every 50 ms by 3 (1 with precise)
  private volumeKeys(delta: number): void {
    const dir = (this.volKeys[0] ? 1 : 0) - (this.volKeys[1] ? 1 : 0)
    this.volAcc = dir === 0 ? 0 : this.volAcc + delta
    if (this.volAcc < 50) return
    this.volAcc = 0
    const v = Math.max(0, Math.min(100, state.settings.volume + dir * (this.precise ? 1 : 3)))
    state.settings.volume = v
    applyVolume()
    this.hud().say(fmtVolume(v))
  }

  private cursorWorld(): { x: number; y: number } {
    const o = this.gears.cursorOverride
    const p = this.input.activePointer
    return o ?? { x: p.worldX, y: p.worldY }
  }

  private putAt(c: { x: number; y: number }): void {
    ParseCommand(`put ${Math.round(c.x)} ${Math.round(c.y)}`, humanTurn())
  }

  private followTarget(): TGear | null {
    return vars.FollowGear ?? this.pinned
  }

  // uWorld.pas MoveCamera: a manual move drops the followed gear until another one or a command
  private release(): void {
    this.released = this.followTarget()
  }

  // uCursor.handlePositionUpdate: held cursor keys move the target cursor while choosing a target,
  // else the camera
  // padMuted: overlay open or just closed, the right stick stays still like the pad buttons
  private moveCursor(delta: number, padMuted: boolean): void {
    const cam = this.cameras.main
    const choosing = vars.isCursorVisible && humanTurn()
    const k = cursorDelta(keyVector(this.curHeld), this.precise, delta)
    const st = padMuted ? { x: 0, y: 0 } : cursorDelta(padStick(), this.precise, delta, true)
    const d = { x: k.x + st.x, y: k.y + st.y }
    if (d.x !== 0 || d.y !== 0) {
      if (choosing) {
        const c = this.cursorWorld()
        const { width, height } = this.landSize
        this.gears.cursorOverride = {
          x: Math.min(width, Math.max(0, c.x + d.x / cam.zoom)),
          y: Math.min(height, Math.max(0, c.y + d.y / cam.zoom)),
        }
      } else {
        cam.scrollX += d.x / cam.zoom
        cam.scrollY += d.y / cam.zoom
        this.release()
      }
    }
  }

  // finger put down and held in the edge band
  private edgeTouch(): Input.Pointer | null {
    const { pointer1: p, pointer2 } = this.input
    if (!(p.isDown && this.onCanvas(p)) || pointer2.isDown || p.getDuration() <= EDGE_HOLD_MS)
      return null
    return this.inEdge(p.downX, p.downY) && this.inEdge(p.x, p.y) ? p : null
  }

  // Phaser also tracks presses on the DOM touch/HUD buttons (window listeners): those must not
  // scroll, pan or "put"
  private onCanvas(p: Input.Pointer): boolean {
    return p.downElement === this.game.canvas
  }

  private inEdge(x: number, y: number): boolean {
    const { width, height } = this.scale
    return edgeDir(x, width, EDGE_PX) !== 0 || edgeDir(y, height, EDGE_PX) !== 0
  }

  // screen position that scrolls: keyboard/pad target cursor, held finger or mouse
  private edgePos(): { x: number; y: number } | null {
    const o = this.gears.cursorOverride
    if (o && vars.isCursorVisible && humanTurn()) {
      const cam = this.cameras.main
      return { x: (o.x - cam.worldView.x) * cam.zoom, y: (o.y - cam.worldView.y) * cam.zoom }
    }
    const touch = this.edgeTouch()
    if (touch) {
      this.dragged = true // no tap "put" after scrolling
      return touch
    }
    return this.edgeMouse?.pos() ?? null
  }

  private edgeScroll(delta: number): void {
    const pos = vars.bShowAmmoMenu ? null : this.edgePos()
    if (!pos) return
    const dx = edgeDir(pos.x, this.scale.width, EDGE_PX)
    const dy = edgeDir(pos.y, this.scale.height, EDGE_PX)
    if (dx === 0 && dy === 0) return
    const cam = this.cameras.main
    const step = cursorDelta({ x: 1, y: 0 }, false, delta).x / cam.zoom
    cam.scrollX += dx * step
    cam.scrollY += dy * step
    this.release()
  }

  // zoom out until the whole land stays visible even with the follow-camera centered on a land edge
  private zoomBy(f: number): void {
    const cam = this.cameras.main
    const { width, height } = this.landSize
    const min = Math.min(this.scale.width / width, this.scale.height / height) / 2
    // from scroll, not worldView: that updates only at render and would undo a pan since then
    const centerX = cam.scrollX + cam.width / 2
    const bottom = cam.scrollY + (cam.height + cam.height / cam.zoom) / 2
    const top = bottom - cam.height / cam.zoom
    const zoom = Math.min(2, Math.max(min, cam.zoom * f))
    this.setZoom(zoom)
    // zoomed out past the land top: keep the bottom edge (land) in place, else zooming in shows only sky
    if (top < 0) {
      cam.centerOn(centerX, bottom - this.scale.height / zoom / 2)
    }
  }

  // hwengine.pas gsExit: the frontend shows the stats page, then returns to the menu
  private endGame(): void {
    const stats = this.stats
    this.stats = null
    if (!stats) return
    // online games run on under these overlays: drop them (and their input blockers) for the stats page
    closePause()
    closeControls()
    closeRules()
    if (this.setup.net) {
      showStats({ stats, health: this.health, onDone: () => this.leaveNet() })
      return
    }
    showStats({
      stats,
      health: this.health,
      onDone: () => this.scene.start("Boot"),
      onAgain: () => {
        clearUi() // the stats page lives in #ui and would stay over the new game
        this.scene.restart({ setup: this.setup })
      },
    })
  }

  // online game over or left: Boot hands back to the room session (net.done) instead of the menu
  private leaveNet(alert?: string): void {
    this.scene.start("Boot", { net: this.setup.net, alert })
  }

  // HWForm gsInterrupted: quitting a net game ends the round for this client (ROUNDFINISHED)
  private quit(): void {
    if (this.setup.net) {
      this.setup.net.finished()
      this.leaveNet()
    } else {
      this.scene.start("Boot")
    }
  }

  private sampleHealth(): void {
    this.health.push(
      vars.TeamsArray.slice(0, vars.TeamsCount).map((t) => ({
        team: t.TeamName,
        color: teamColor(t),
        health: t.TeamHealth,
      })),
    )
  }

  // voice is cosmetic, so it may change mid-game; setup teams are the stored ones
  private pauseTeams(): PauseTeam[] {
    return this.setup.teams.map(({ team }) => ({
      name: team.name,
      voice: team.voice,
      setVoice: (voice) => {
        team.voice = voice
        for (const t of vars.TeamsArray) if (t.TeamName === team.name) t.voicepack = voice
        void saveTeams()
      },
    }))
  }

  private setupInput(): void {
    // any key but the cursor keys ends the Get Ready phase (uInputHandler readyAborter)
    const abortReady = (): void => {
      if (humanTurn() && vars.ReadyTimeLeft > 1) ParseCommand("gencmd R", true)
    }
    const emit = (action: Action, down: boolean): void => {
      if (!isCursorKey(action)) abortReady()
      if (this.viewAction(action, down)) return
      if (down) this.released = null // a game command: follow again
      if (down && menuKey((this.scene.get("Hud") as Hud).ammoMenu, action)) return
      const cmd = actionCommand(action, down)
      if (cmd) ParseCommand(cmd, humanTurn())
    }
    const onAction = createActionInput(() => effectiveBinds(state.settings.binds), emit)
    // Escape is no bind (nothing in binds.cpp): closes the open weapon menu
    const pause = (): void => openPause(() => this.quit(), this.pauseTeams())
    const onKey = (code: string, down: boolean): boolean => {
      if (code !== "Escape") return onAction(code, down)
      if (!(vars.bShowAmmoMenu && humanTurn())) {
        if (down) pause()
        return true
      }
      if (down) ParseCommand("ammomenu")
      return true
    }
    const ammoMenuOpen = (): boolean => vars.bShowAmmoMenu && humanTurn()
    this.pollPad = createGamepad({
      emit,
      pause: () => {
        if (!(overlays.pause || overlays.controls || overlays.rules)) pause()
      },
      menuOpen: ammoMenuOpen,
      choosingTarget: () =>
        !vars.bShowAmmoMenu && ((vars.CurrentHedgehog?.Gear?.State ?? 0) & gstChooseTarget) !== 0,
      weapon: (step) => {
        abortReady()
        const hh = vars.CurrentHedgehog
        const a = hh && humanTurn() ? cycleWeapon(hh, step) : TAmmoType.amNothing
        if (a !== TAmmoType.amNothing) ParseCommand(`setweap ${String.fromCodePoint(a)}`)
      },
      timer: (step) => {
        abortReady()
        this.padTimer(step)
      },
      back: () => {
        if (!ammoMenuOpen()) return false
        ParseCommand("ammomenu")
        return true
      },
    })
    this.cleanup.push(
      attachControlsKey(),
      attachKeyboard(globalThis, onKey),
      closeControls,
      closePause,
      closeRules,
    )
    const ui = document.getElementById("ui")
    if (ui) {
      // HUD buttons stay inert (presses only, releases pass) while pause/controls are open
      const hudEmit: typeof emit = (a, down) => {
        if (!(down && (overlays.pause || overlays.controls || overlays.rules))) emit(a, down)
      }
      const hudCb = {
        onPause: pause,
        onTimer: (step: number) => {
          abortReady()
          this.padTimer(step)
        },
      }
      const mount = isTouchDevice()
        ? mountTouchControls(ui, hudEmit, hudCb)
        : mountHudButtons(ui, hudEmit, hudCb)
      this.cleanup.push(mount, () => {
        ui.classList.remove(
          "timerable",
          "switchable",
          "ammo-open",
          "weapon-icon",
          "timer-open",
          "bounce-adjust",
        )
        this.uiEl = undefined
        this.uiClasses.clear()
      })
    }
  }

  // gamepad/touch timer: 0 = cycle (timer_u), else step clamped to 1..5; Precise sets bounciness
  private padTimer(step: number): void {
    const g = vars.CurrentHedgehog?.Gear
    if (step === 0 || !g) {
      ParseCommand("timer_u", humanTurn())
      return
    }
    const t = this.adjustmentMsg()
    if (t !== MSGPARAM_INVALID) {
      ParseCommand(`timer ${Math.min(5, Math.max(1, t + step))}`, humanTurn())
    }
  }

  private adjustmentMsg(): number {
    const g = vars.CurrentHedgehog?.Gear
    if (!g) return MSGPARAM_INVALID
    const adjustment = ammoAdjustment(curAmmoProps(), this.precise)
    if (adjustment === "bounce") return HHGetBouncinessMsg(g)
    return adjustment === "timer" ? HHGetTimerMsg(g) : MSGPARAM_INVALID
  }

  // `#ui` cached once (false = absent); class state tracked so classList is touched only on change
  private uiEl: HTMLElement | false | undefined
  private readonly uiClasses = new Map<string, boolean>()
  private setUiClass(ui: HTMLElement | null, name: string, on: boolean): void {
    if (!ui || this.uiClasses.get(name) === on) return
    this.uiClasses.set(name, on)
    ui.classList.toggle(name, on)
  }

  private syncUi(): void {
    this.uiEl ??= document.getElementById("ui") ?? false
    const ui = this.uiEl || null
    const adjustment = humanTurn() ? ammoAdjustment(curAmmoProps(), this.precise) : null
    this.setUiClass(ui, "timerable", adjustment !== null)
    this.setUiClass(ui, "bounce-adjust", adjustment === "bounce")
    this.syncTimer(ui, adjustment !== null)
    // the switch key only acts while a switcher runs (gfSwitchHog turn start or the Switch weapon)
    this.setUiClass(
      ui,
      "switchable",
      humanTurn() && vars.CurAmmoGear?.Kind === TGearType.gtSwitcher,
    )
    this.setUiClass(ui, "ammo-open", vars.bShowAmmoMenu)
    this.syncFireIcon(ui)
  }

  // touch timer/bounce label (css counter reads --timer); popup closes when adjustment is unavailable
  private syncTimer(ui: HTMLElement | null, adjustable: boolean): void {
    if (!adjustable) {
      ui?.classList.remove("timer-open")
      return
    }
    const t = this.adjustmentMsg()
    if (t !== MSGPARAM_INVALID) ui?.style.setProperty("--timer", String(t))
  }

  // Fire button icon = selected weapon; DOM only touched on change
  private fireAmmo: TAmmoType | null = null
  private syncFireIcon(ui: HTMLElement | null): void {
    const ammo = humanTurn()
      ? (vars.CurrentHedgehog?.CurAmmoType ?? TAmmoType.amNothing)
      : TAmmoType.amNothing
    if (!ui || ammo === this.fireAmmo) return
    this.fireAmmo = ammo
    ui.classList.remove("timer-open")
    const url = ammoIconUrl(this, ammo)
    ui.classList.toggle("weapon-icon", url !== "")
    ui.style.setProperty("--weapon-icon", url === "" ? "none" : `url(${url})`)
  }

  // uWorld.pas ShakeCamera: WorldDx/Dy jump by up to amount * zoom / 2 screen px, follow eases back
  private shakeCamera(amount: number): void {
    if (vars.isCursorVisible) return
    const cam = this.cameras.main
    const a = Math.max(1, Math.round((amount * cam.zoom) / 2))
    const jitter = (): number => (Math.floor(Math.random() * (1 + a * 2)) - a) / cam.zoom
    cam.scrollX += jitter()
    cam.scrollY += jitter()
  }

  update(time: number, delta: number): void {
    if (!this.land) return
    if (vars.GameState === TGameState.gsExit) {
      this.endGame()
      return
    }
    // local pause (pause menu, controls overlay, rules notice): engine and visual gears stand still
    const overlay = overlays.pause || overlays.controls || overlays.rules
    // online games never pause locally: the other clients keep playing
    const paused = overlay && !this.netDriver
    // padNav may close the overlay earlier in this frame: the closing press must not reach the hog
    const padMuted = overlay || this.wasPaused
    this.pollPad?.(padMuted)
    this.wasPaused = overlay
    if (this.netDriver) this.netDriver.step()
    else if (!paused) this.runTicks(delta)
    this.syncUi()
    this.view.flush()
    if (!paused) ProcessVisualGears(Math.round(delta))
    this.gears.update()
    this.visuals.update()
    this.moveCursor(delta, padMuted)
    if (!paused) this.edgeScroll(delta)
    if (!paused) this.volumeKeys(delta)
    if (vars.FollowGear) this.pinned = null
    const f = viewState.autoCamera ? (vars.FollowGear ?? this.pinned) : null
    if (f && f !== this.released) {
      const cam = this.cameras.main
      cam.centerOn(
        cam.midPoint.x + (hwRound(f.X) - cam.midPoint.x) * 0.1,
        cam.midPoint.y + (hwRound(f.Y) - cam.midPoint.y) * 0.1,
      )
    }
    // after the camera moved: layers follow the scroll of this frame
    this.backdrop.update(time)
    this.wrap?.update()
  }
}
