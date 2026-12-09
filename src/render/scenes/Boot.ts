import { Scene } from "phaser"
import { showMainMenu } from "../../ui/menu.ts"

// Placeholder backdrop until Phase 3 theme rendering: default theme sky + horizon.
const THEME = "data/Themes/Nature"

export class Boot extends Scene {
  constructor() {
    super("Boot")
  }

  preload(): void {
    this.load.image("sky", `${THEME}/Sky.png`)
    this.load.image("horizont", `${THEME}/horizont.png`)
    this.load.image("landtex", `${THEME}/LandTex.png`)
    this.load.image("landbacktex", `${THEME}/LandBackTex.png`)
    this.load.image("border", `${THEME}/Border.png`)
  }

  create(): void {
    // tiles horizontally only; above it the game background (theme sky color) shows
    const sky = this.add.tileSprite(0, 0, 0, 0, "sky").setOrigin(0, 1)
    const hor = this.add.tileSprite(0, 0, 0, 0, "horizont").setOrigin(0, 1)
    const layout = (w: number, h: number): void => {
      sky.setPosition(0, h - hor.height / 2).setSize(w, sky.height)
      hor.setPosition(0, h).setSize(w, hor.height)
    }
    layout(this.scale.width, this.scale.height)
    this.scale.on("resize", (s: { width: number; height: number }) => layout(s.width, s.height))
    showMainMenu((setup) => this.scene.start("Game", { setup }))
  }
}
