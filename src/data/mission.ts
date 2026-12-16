// Rules notice content (built by render/goals.ts, shown by ui/rulesNotice.ts).
export interface Mission {
  caption: string
  subcaption: string
  lines: string[]
  icon: number // row in Graphics/Missions.png: 0 crown (king), 1 target
}
