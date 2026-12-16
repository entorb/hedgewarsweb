export interface BarsLayout {
  barX: number
  barW: number
  names: boolean
}

const PAD = 4 // frame around the bar and gap to the names

// Bottom-center team bars between the touch button groups (gapL..gapR, hud px): names left of
// the bars at the screen center when all fits, else bars only centered in the gap, else a shrunken bar.
export function teamBarsLayout(a: {
  cx: number
  gapL: number
  gapR: number
  nameW: number
  barW: number
}): BarsLayout {
  const { cx, gapL, gapR, nameW, barW } = a
  const full = barW + PAD
  if (cx - nameW - PAD >= gapL && cx + full <= gapR) return { barX: cx, barW, names: true }
  const free = Math.max(gapR - gapL, 0)
  const w = Math.min(full, free)
  return { barX: (gapL + gapR) / 2 - w / 2, barW: Math.max(w - PAD, 0), names: false }
}
