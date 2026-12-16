// Web addition: round timer ring state. uWorld.pas shows the clock while ReadyTimeLeft <> 0 or
// 0 < TurnTimeLeft < 999000 (so an infinite turn time hides it); ready digits are green.
export interface TimerRing {
  seconds: number
  fraction: number // 1 = phase just started, 0 = over
  color: "white" | "red" | "green"
}

const HIDE_AT_MS = 999_000
const RED_BELOW_MS = 5000

// total = length of the running phase in ms (ready delay, turn time or retreat time)
export function timerRing(turnMs: number, readyMs: number, total: number): TimerRing | null {
  const ready = readyMs !== 0
  if (!ready && (turnMs === 0 || turnMs >= HIDE_AT_MS)) return null
  const left = ready ? readyMs : turnMs
  const fraction = total > 0 ? Math.min(1, left / total) : 0
  return { seconds: Math.ceil(left / 1000), fraction, color: ringColor(ready, left) }
}

function ringColor(ready: boolean, left: number): TimerRing["color"] {
  if (ready) return "green"
  return left < RED_BELOW_MS ? "red" : "white"
}
