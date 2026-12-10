// Key rebinding (QTfrontend binds.cpp / pageoptions.cpp / pageeditteam.cpp): one key per action,
// a global map in settings and an optional override per team (Team.binds).
import { type Action, type Binds, defaultBinds } from "./actions.ts"

// Gives `code` to `action`: the action's old keys go, the key's old action ends up unbound.
export function rebind(binds: Binds, action: Action, code: string): Binds {
  const next: Record<string, Action> = {}
  for (const [k, a] of Object.entries(binds)) if (a !== action && k !== code) next[k] = a
  next[code] = action
  return next
}

export const keysFor = (binds: Binds, action: Action): string[] =>
  Object.keys(binds).filter((k) => binds[k] === action)

// precedence: team override, then the global map, then the defaults
export const effectiveBinds = (team?: Binds, global?: Binds): Binds =>
  team ?? global ?? defaultBinds
