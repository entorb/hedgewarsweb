import { Scene } from "phaser"
import type { GameSetup, NetLink } from "../data/gameConfig.ts"
import { buildLand } from "../render/assets/landLoader.ts"
import { showMainMenu } from "../ui/core/menu.ts"
import { state } from "../ui/core/state.ts"

let resolveBooted: (boot: Boot) => void = () => undefined
// first Boot.create: assets loaded, the menu backdrop is up and games can start
export const booted = new Promise<Boot>((resolve) => {
  resolveBooted = resolve
})
let menuShown = false

// Placeholder backdrop until Phase 3 theme rendering: default theme sky + horizon.
const THEME = "data/Themes/Nature"

export class Boot extends Scene {
  constructor() {
    super("Boot")
  }

  preload(): void {
    this.load.image("sky", `${THEME}/Sky.png`)
    this.load.image("horizont", `${THEME}/horizont.png`)
  }

  /** net: an online game ended, its session redraws the room instead of the main menu */
  create(data?: { net?: NetLink; alert?: string }): void {
    // tiles horizontally only; above it the game background (theme sky color) shows
    const sky = this.add.tileSprite(0, 0, 0, 0, "sky").setOrigin(0, 1)
    const hor = this.add.tileSprite(0, 0, 0, 0, "horizont").setOrigin(0, 1)
    const layout = (w: number, h: number): void => {
      sky.setPosition(0, h - hor.height / 2).setSize(w, sky.height)
      hor.setPosition(0, h).setSize(w, hor.height)
    }
    layout(this.scale.width, this.scale.height)
    // the ScaleManager is game-wide: drop the listener when Boot shuts down (each game start)
    const onResize = (s: { width: number; height: number }): void => layout(s.width, s.height)
    this.scale.on("resize", onResize)
    this.events.once("shutdown", () => this.scale.off("resize", onResize))
    // app.ts shows the first menu without Phaser; later Boot starts are returns from a game
    if (data?.net) data.net.done(data.alert)
    else if (menuShown) void showMainMenu((setup) => this.startGame(setup))
    menuShown = true
    resolveBooted(this)
  }

  // theme/map PNGs load asynchronously, GenMap runs before the Game scene starts
  startGame(setup: GameSetup): Promise<void> {
    return buildLand(setup, state.settings.halfResLand).then((land) => {
      this.scene.start("Game", { setup, land })
    })
  }
}
