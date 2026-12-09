import { teamColors } from "../data/presets.ts"
import type { TTeam } from "../engine/gears/gear.ts"
import { state } from "../ui/state.ts"

// Okabe-Ito, one entry per teamColors index (red, blue, cyan, purple, pink, green, orange, brown, yellow)
const okabeIto: readonly number[] = [
  0xd5_5e_00, 0x00_72_b2, 0x56_b4_e9, 0xcc_79_a7, 0xf0_e4_42, 0x00_9e_73, 0xe6_9f_00, 0x99_99_99,
  0xff_ff_ff,
]

// View-side team color: the engine keeps the rgb from `eaddteam`, only the display is remapped
export function viewColor(rgb: number): number {
  const c = rgb & 0xff_ff_ff
  const i = teamColors.indexOf(c)
  return state.settings.colorblind && i >= 0 ? (okabeIto[i] ?? c) : c
}

export const teamColor = (t: TTeam | undefined): number => viewColor(t?.Clan?.Color ?? 0xff_ff_ff)

export const cssColor = (rgb: number): string => `#${rgb.toString(16).padStart(6, "0")}`
