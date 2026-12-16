import type { Scene } from "phaser"
import { settings } from "../../data/settings.ts"

// Safe-area insets in hud px: #ui padding (style.css --safe = env(safe-area-inset-*) / ui scale).
// The Hud camera draws only inside them, like the DOM touch buttons (`.touch` inset: var(--safe)),
// so nothing sits under the iOS status bar, notch or home indicator.
export const safeInsets = { top: 0, right: 0, bottom: 0, left: 0 }

export function readSafeInsets(): void {
  const ui = document.getElementById("ui")
  if (!ui) return
  const cs = getComputedStyle(ui)
  const px = (v: string): number => Number.parseFloat(v) || 0
  safeInsets.top = px(cs.paddingTop)
  safeInsets.right = px(cs.paddingRight)
  safeInsets.bottom = px(cs.paddingBottom)
  safeInsets.left = px(cs.paddingLeft)
}

// Hud camera zoom = UI scale, anchored top-left of the safe area; layout code uses this size
// instead of scale.width/height
export function hudSize(scene: Scene): { width: number; height: number } {
  const z = settings.uiScale
  const s = safeInsets
  return {
    width: scene.scale.width / z - s.left - s.right,
    height: scene.scale.height / z - s.top - s.bottom,
  }
}
