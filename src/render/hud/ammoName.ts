import { formatMsg } from "../../data/i18n.ts"
import { tr } from "../../data/locale.ts"
import type { CaptionText } from "../../engine/events.ts"
import { TAmmoStrId, type TAmmoType } from "../../engine/types.ts"
import { vars } from "../../engine/variables.ts"

// generated enum: values are 0..n in key order
const sidNames = Object.keys(TAmmoStrId)

// Locale/<lang>.txt name; without a loaded locale (tests) from the enum ("sidClusterBomb" → "Cluster Bomb")
export const ammoName = (a: TAmmoType): string =>
  tr(0, vars.Ammoz[a]?.NameId ?? 0) ||
  (sidNames[vars.Ammoz[a]?.NameId ?? 0]?.slice(3).replace(/([a-z])([A-Z])/gu, "$1 $2") ?? "")

// caption event text → display string
export const captionText = (t: CaptionText): string => {
  if (typeof t === "string") return t
  return "ammo" in t ? `${ammoName(t.ammo)} (+${t.count})` : formatMsg(t)
}
