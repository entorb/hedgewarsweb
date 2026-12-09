// Scheme and weapon set editing helpers (QTfrontend gameSchemeModel.cpp, weapons.h).
// A weapon set string = 4 equal parts (quantity, probability, delay, crate), one digit per ammo type
// starting at amGrenade.

export interface WeaponSet {
  name: string
  ammo: string
}

export const AMMO_FIELDS = ["Quantity", "Probability", "Delay", "Crate"] as const

export const ammoDigit = (ammo: string, field: number, index: number): number =>
  Number(ammo[field * (ammo.length / 4) + index] ?? 0)

export function setAmmoDigit(ammo: string, field: number, index: number, value: number): string {
  const at = field * (ammo.length / 4) + index
  return ammo.slice(0, at) + Math.min(9, Math.max(0, Math.trunc(value))) + ammo.slice(at + 1)
}

// "Name", "Name 2", "Name 3" ... not yet in `names`
export function uniqueName(base: string, names: readonly string[]): string {
  let n = 1
  let name = base
  while (names.includes(name)) name = `${base} ${++n}`
  return name
}
