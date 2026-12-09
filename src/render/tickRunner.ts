// Drives a fixed 1 ms engine tick from variable frame time (hwengine MainLoop → DoGameTick).
// Fractional ms carry over; after a stall (tab hidden, GC) at most maxTicksPerFrame run and the
// rest is dropped, so the game slows down instead of freezing to catch up.
export function createTickRunner(tick: () => void, maxTicksPerFrame = 100) {
  let carry = 0
  return (deltaMs: number): number => {
    carry += Math.max(0, deltaMs)
    const n = Math.min(Math.floor(carry), maxTicksPerFrame)
    carry = n === maxTicksPerFrame ? 0 : carry - n
    for (let i = 0; i < n; i++) tick()
    return n
  }
}
