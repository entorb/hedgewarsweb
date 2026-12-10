// FPS limit and display options (settings.fpsLimit / showFps): a small overlay on the page, no scene needed.
import type { Game } from "phaser"
import { state } from "../ui/state.ts"

let game: Game | undefined
let label: HTMLElement | undefined

// applies the current settings: call after loading and after each change
export function applyFps(): void {
  if (!game) return
  game.loop.setFPSLimit(state.settings.fpsLimit)
  if (state.settings.showFps && !label) {
    label = document.createElement("div")
    label.id = "fps"
    document.body.append(label)
  } else if (!state.settings.showFps && label) {
    label.remove()
    label = undefined
  }
}

export function attachFps(g: Game): void {
  game = g
  setInterval(() => {
    if (label) label.textContent = `${Math.round(g.loop.actualFps)} FPS`
  }, 500)
}
