import type { Scene } from "phaser"
import { state } from "../ui/state.ts"

// Hud camera zoom = UI scale, anchored top-left; layout code uses this size instead of scale.width/height
export function hudSize(scene: Scene): { width: number; height: number } {
  const z = state.settings.uiScale
  return { width: scene.scale.width / z, height: scene.scale.height / z }
}
