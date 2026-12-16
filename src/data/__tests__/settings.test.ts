import { expect, test as it, vi } from "vitest"
import { onSettingsChange, setSetting, settings } from "../settings.ts"

it("setSetting assigns and notifies until unsubscribed", () => {
  const fn = vi.fn()
  const off = onSettingsChange(fn)
  setSetting("volume", 40)
  expect(settings.volume).toBe(40)
  expect(fn).toHaveBeenCalledTimes(1)
  off()
  setSetting("volume", 50)
  expect(fn).toHaveBeenCalledTimes(1)
})
