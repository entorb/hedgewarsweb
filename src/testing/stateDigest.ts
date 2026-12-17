// Deterministic synced-state digest: RNG state, gears in list order (uid/kind/X/Y/dX/dY as raw
// fixed-point words), hog HP. One line per turn for the replay oracle, or toMatchSnapshot.
import type { hwFloat } from "../engine/fixed.ts"
import { randomStateDigest } from "../engine/random.ts"
import { vars } from "../engine/variables.ts"

const fx = (f: hwFloat): string => `${f.isNegative ? "-" : ""}${f.Round}.${f.Frac}`

export function stateDigest(): string {
  const gears: string[] = []
  for (let g = vars.GearsList; g; g = g.NextGear) {
    gears.push(`${g.uid}/${g.Kind}/${fx(g.X)}/${fx(g.Y)}/${fx(g.dX)}/${fx(g.dY)}`)
  }
  const hogs: string[] = []
  for (const t of vars.TeamsArray) {
    for (let i = 0; i < t.HedgehogsNumber; i++) {
      const hh = t.Hedgehogs[i]
      hogs.push(`${hh?.Gear?.Health ?? "-"}`)
    }
  }
  return `rnd=${randomStateDigest()}\ngears=${gears.join(" ")}\nhp=${hogs.join(",")}`
}
