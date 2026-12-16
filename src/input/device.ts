// Device capability check: pointer: coarse = touch screen.
export const isTouchDevice = (): boolean => matchMedia("(pointer: coarse)").matches
