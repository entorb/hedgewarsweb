// uLocale.pas GetEventString/TEventId + en.txt section 02.
import { GetRandom } from "./random.ts"

export const TEventId = {
  eidDied: 0,
  eidDrowned: 1,
  eidRoundStart: 2,
  eidRoundWin: 3,
  eidRoundDraw: 4,
  eidNewHealthPack: 5,
  eidNewAmmoPack: 6,
  eidNewUtilityPack: 7,
  eidTurnSkipped: 8,
  eidHurtSelf: 9,
  eidHomerun: 10,
  eidGone: 11,
  eidPoisoned: 12,
  eidResurrected: 13,
  eidKamikaze: 14,
  eidTimeTravelEnd: 15,
  eidTimeout: 16,
  eidKingDied: 17,
} as const
export type TEventId = (typeof TEventId)[keyof typeof TEventId]

// Variant count per id in 1.0.3 en.txt (uLocale trevt_n): GetEventString consumes the synced
// GetRandom(n), so n must not depend on whether the view loaded the locale (eventStrings.test.ts checks it).
const COUNTS = [97, 57, 53, 35, 10, 112, 145, 97, 53, 66, 21, 27, 43, 49, 41, 7, 44, 34]

// fallback text (first en.txt variant) until the view hands over the loaded variants
const EN = [
  "%1 has kicked the bucket!",
  "%1 plays submarine!",
  "Let's fight!",
  "%1 wins!",
  "Round draw",
  "Incoming aid!",
  "More weapons!",
  "Tooltime!",
  "%1 is sooo boring ...",
  "%1 should practice aiming!",
  "Home Run!",
  "%1 has to go to bed!",
  "%1 feels sick",
  "%1 has been resurrected",
  "%1 dies in honor",
  "%1 returns from time travel",
  "%1 was too slow",
  "Royal tragedy",
]

const state = { variants: [] as string[][] }

export const setEventStrings = (variants: string[][]): void => {
  state.variants = variants
}

// uLocale.pas FormatA(GetEventString(e), name)
export function GetEventString(e: TEventId, name = ""): string {
  const i = GetRandom(COUNTS[e] ?? 1)
  // function replacer: `$&`-style patterns in a player name stay literal
  // other locales have other counts: wrap around, the RNG call stays language-independent
  const loaded = state.variants[e]
  return (loaded?.[i % loaded.length] ?? EN[e] ?? "").replace("%1", () => name)
}
