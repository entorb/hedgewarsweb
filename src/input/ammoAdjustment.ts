import { ammoprop_SetBounce, ammoprop_Timerable } from "../engine/consts.ts"

export type AmmoAdjustment = "timer" | "bounce" | null

export function ammoAdjustment(props: number, precise: boolean): AmmoAdjustment {
  if (precise && (props & ammoprop_SetBounce) !== 0) return "bounce"
  return (props & ammoprop_Timerable) === 0 ? null : "timer"
}
