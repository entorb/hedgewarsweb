import { Scene } from "phaser"
import { lang } from "../data/i18n.ts"
import { mergeEventStrings, parseEventStrings, parseLocale, setLocale } from "../data/locale.ts"
import { setEventStrings } from "../engine/eventStrings.ts"
import { buildLand } from "../render/assets/landLoader.ts"
import { showMainMenu } from "../ui/core/menu.ts"
import { state } from "../ui/core/state.ts"

// Placeholder backdrop until Phase 3 theme rendering: default theme sky + horizon.
const THEME = "data/Themes/Nature"

export class Boot extends Scene {
  constructor() {
    super("Boot")
  }

  preload(): void {
    this.load.image("sky", `${THEME}/Sky.png`)
    this.load.image("horizont", `${THEME}/horizont.png`)
    this.load.text("locale-en", "data/Locale/en.txt")
    if (lang !== "en") this.load.text("locale", `data/Locale/${lang}.txt`)
  }

  create(): void {
    const en = this.cache.text.get("locale-en") as string
    // missing (offline, never cached) → English only
    const local = (this.cache.text.get("locale") as string | undefined) ?? ""
    setLocale(new Map([...parseLocale(en), ...parseLocale(local)]))
    setEventStrings(mergeEventStrings(parseEventStrings(en), parseEventStrings(local)))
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
    // theme/map PNGs load asynchronously, GenMap runs before the Game scene starts
    showMainMenu((setup) =>
      buildLand(setup, state.settings.halfResLand).then((land) => {
        this.scene.start("Game", { setup, land })
      }),
    )
  }
}
