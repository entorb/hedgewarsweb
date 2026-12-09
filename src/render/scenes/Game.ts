import { type Input, Scene } from "phaser"
import { engineConfig, type GameSetup } from "../../data/gameConfig.ts"
import { defaultSchemes, defaultWeaponSets } from "../../data/presets.ts"
import { sampleTeams } from "../../data/teams.ts"
import { setThinker } from "../../engine/ai/ai.ts"
import { ParseCommand } from "../../engine/commands.ts"
import { EXPLAutoSound } from "../../engine/consts.ts"
import { onEngineEvent } from "../../engine/events.ts"
import { hwRound } from "../../engine/fixed.ts"
import { applyConfig, initEngine, startGame, tick } from "../../engine/game.ts"
import { doMakeExplosion } from "../../engine/gears/utils.ts"
import { themeState } from "../../engine/land/theme.ts"
import type { GameStats } from "../../engine/stats.ts"
import { TGameState } from "../../engine/types.ts"
import { vars } from "../../engine/variables.ts"
import { ProcessVisualGears } from "../../engine/visual/visualGears.ts"
import {
  type Action,
  actionCommand,
  attachKeyboard,
  type Binds,
  createActionInput,
} from "../../input/actions.ts"
import { state } from "../../ui/state.ts"
import { showStats } from "../../ui/stats.ts"
import { isTouchDevice, mountTouchControls } from "../../ui/touchControls.ts"
import { createWorkerThinker } from "../../workers/aiThinker.ts"
import { Backdrop, preloadBackdrop } from "../backdrop.ts"
import { GearView, preloadGearSprites } from "../gearView.ts"
import { buildLand, type LandBuild } from "../landLoader.ts"
import { LandView } from "../landView.ts"
import { attachSound, playMusic } from "../sound.ts"
import { createTickRunner } from "../tickRunner.ts"
import { preloadVisualSprites, VisualView } from "../visualView.ts"

const aiThinker = createWorkerThinker()

// uInputHandler.pas:196 Trusted: keys only drive local human hogs, bots ignore them
const humanTurn = (): boolean =>
  vars.CurrentTeam != null && !vars.CurrentTeam.ExtDriven && vars.CurrentHedgehog?.BotLevel === 0

const DEBUG_RADIUS = 50

// ?seed= debugging without the menu: default scheme, weapons and the two sample teams
function debugSetup(seed: string): GameSetup {
  return {
    map: { seed, theme: "Nature", mapgen: 0, templateFilter: 0, featureSize: 12, mazeSize: 0 },
    scheme: defaultSchemes[0] as GameSetup["scheme"],
    ammo: (defaultWeaponSets[0] as { ammo: string }).ammo,
    teams: sampleTeams().map((team, i) => ({ team, color: i, hogCount: 4 })),
  }
}

export class Game extends Scene {
  private view!: LandView
  private land: LandBuild | undefined
  private setup!: GameSetup
  private gears!: GearView
  private backdrop!: Backdrop
  private visuals!: VisualView
  private readonly runTicks = createTickRunner(tick)
  private readonly cleanup: (() => void)[] = []
  private stats: GameStats | null = null

  constructor() {
    super("Game")
  }

  // setup: from the menu (engine config, see data/gameConfig.ts engineConfig); ?seed= for debugging
  init(data: { land?: LandBuild; setup?: GameSetup }): void {
    this.stats = null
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
    this.gears = new GearView(this)
    this.visuals = new VisualView(this)
    this.scene.launch("Hud")
    this.cleanup.push(
      attachSound(this, this.land.theme),
      playMusic(this, themeState.MusicFN),
      () => this.scene.stop("Hud"),
      onEngineEvent((e) => {
        if (e.type === "landChanged") this.view.markDirty(e.rect.x, e.rect.y, e.rect.w, e.rect.h)
        else if (e.type === "gameStats") this.stats = e.stats
      }),
    )
    this.setupCamera(width, height)
    this.setupInput()
    this.events.once("shutdown", () => {
      for (const fn of this.cleanup.splice(0)) fn()
    })
  }

  private setupCamera(width: number, height: number): void {
    const cam = this.cameras.main
    cam
      .setBounds(-width, -height, width * 3, height * 2)
      .setZoom(Math.max(this.scale.width / width, 0.5))
    cam.centerOn(width / 2, height / 2)
    let dragged = false
    this.input.on("pointermove", (p: Input.Pointer) => {
      if (!p.isDown) return
      dragged ||= p.getDistance() > 8
      cam.scrollX -= (p.x - p.prevPosition.x) / cam.zoom
      cam.scrollY -= (p.y - p.prevPosition.y) / cam.zoom
    })
    this.input.mouse?.disableContextMenu()
    this.input.on("pointerdown", (p: Input.Pointer) => {
      dragged = false
      // QTfrontend binds.cpp: right mouse button = "ammomenu"
      if (p.rightButtonDown()) ParseCommand("ammomenu")
    })
    // debug: click = explosion (engine-side, so gears get shoved and damaged)
    this.input.on("pointerup", (p: Input.Pointer) => {
      // uTouch/QTfrontend binds: left click while choosing a target = "put" (world coordinates)
      if (!(dragged || vars.bShowAmmoMenu || p.rightButtonReleased()) && vars.isCursorVisible) {
        ParseCommand(`put ${Math.round(p.worldX)} ${Math.round(p.worldY)}`, humanTurn())
        return
      }
      // dev builds only: players must not blow up the map by clicking
      if (import.meta.env.DEV && !(dragged || vars.bShowAmmoMenu || p.rightButtonReleased()))
        doMakeExplosion(
          Math.round(p.worldX),
          Math.round(p.worldY),
          DEBUG_RADIUS,
          null,
          EXPLAutoSound,
        )
    })
    this.input.on("wheel", (_p: Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      cam.setZoom(Math.min(2, Math.max(0.1, cam.zoom * (dy > 0 ? 0.9 : 1.1))))
    })
  }

  // hwengine.pas gsExit: the frontend shows the stats page, then returns to the menu
  private endGame(): void {
    const stats = this.stats
    this.stats = null
    if (!stats) return
    showStats(stats, () => this.scene.start("Boot"))
  }

  // the team on turn plays with its own keys (Team.Binds), else the global ones
  private readonly currentBinds = (): Binds => {
    const name = vars.CurrentTeam?.TeamName
    const team = this.setup.teams.find((t) => t.team.name === name)?.team
    return team?.binds ?? state.settings.binds
  }

  private setupInput(): void {
    const cam = this.cameras.main
    const emit = (action: Action, down: boolean): void => {
      if (action === "zoomIn" || action === "zoomOut") {
        if (down)
          cam.setZoom(Math.min(2, Math.max(0.1, cam.zoom * (action === "zoomIn" ? 1.25 : 0.8))))
        return
      }
      const cmd = actionCommand(action, down)
      if (cmd) ParseCommand(cmd, humanTurn())
    }
    const onAction = createActionInput(this.currentBinds, emit)
    this.cleanup.push(attachKeyboard(window, onAction))
    const ui = document.getElementById("ui")
    if (ui && isTouchDevice()) this.cleanup.push(mountTouchControls(ui, emit))
  }

  update(time: number, delta: number): void {
    if (!this.land) return
    if (vars.GameState === TGameState.gsExit) {
      this.endGame()
      return
    }
    this.runTicks(delta)
    this.view.flush()
    ProcessVisualGears(Math.round(delta))
    this.gears.update()
    this.visuals.update()
    const f = vars.FollowGear
    if (f) {
      const cam = this.cameras.main
      cam.centerOn(
        cam.midPoint.x + (hwRound(f.X) - cam.midPoint.x) * 0.1,
        cam.midPoint.y + (hwRound(f.Y) - cam.midPoint.y) * 0.1,
      )
    }
    // after the camera moved: layers follow the scroll of this frame
    this.backdrop.update(time)
  }
}
