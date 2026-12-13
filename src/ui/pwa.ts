// PWA install prompt (entorb.net/howto-pwa.md, copy of ../raptor/src/game/pwa.ts). Chrome/Android fire
// `beforeinstallprompt` once the app is installable; we stash the event so the menu's install button
// can trigger the native prompt. iOS Safari never fires it, so the button falls back to the
// manual instruction there.

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
}

interface InstallPrompt {
  has(): boolean
  prompt(): Promise<boolean>
}

let controller: InstallPrompt | null = null

/** Start listening for `beforeinstallprompt`. Call once at startup. */
export function captureInstallPrompt(target: EventTarget = globalThis): void {
  let deferred: InstallPromptEvent | null = null
  target.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault()
    deferred = event as InstallPromptEvent
  })
  controller = {
    has: () => deferred !== null,
    prompt: async () => {
      const event = deferred
      if (!event) return false
      deferred = null
      await event.prompt()
      const choice = await event.userChoice
      return choice.outcome === "accepted"
    },
  }
}

/** Running as the installed app (Home Screen / PWA window), not in a browser tab. */
export function isInstalled(): boolean {
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
  return globalThis.matchMedia("(display-mode: standalone)").matches || standalone
}

export function hasInstallPrompt(): boolean {
  return controller?.has() ?? false
}

/** Show the native install prompt. Resolves true if the user accepted. */
export function promptInstall(): Promise<boolean> {
  return controller?.prompt() ?? Promise.resolve(false)
}

export type InstallPlatform = "android" | "ios" | "mac" | "desktop"

/** Device family for the manual install hint (entorb.net/howto-pwa.md). */
// shortcut: UA sniffing, desktop Firefox/Safari-on-Windows get the Chrome/Edge hint; upgrade if users report wrong hints
export function installPlatform(
  ua = navigator.userAgent,
  touchPoints = navigator.maxTouchPoints,
): InstallPlatform {
  if (/android/iu.test(ua)) return "android"
  // iPadOS reports itself as Mac, touch points tell them apart
  if (/iphone|ipad|ipod/iu.test(ua) || (/macintosh/iu.test(ua) && touchPoints > 1)) return "ios"
  if (/macintosh/iu.test(ua)) return "mac"
  return "desktop"
}
