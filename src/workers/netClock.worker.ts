// Net game clock: worker timers keep firing in a hidden tab, where requestAnimationFrame stops and
// main-thread timers get throttled to once per second or minute. Message in = period ms.
globalThis.onmessage = (e: MessageEvent<number> /* NOSONAR */): void => {
  setInterval(() => globalThis.postMessage(0, { transfer: [] }), e.data)
}
