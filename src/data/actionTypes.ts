// Action names live in data/ so settings can type the binds map without importing input/.
type Digit = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10

export type Action =
  | "left"
  | "right"
  | "up"
  | "down"
  | "precise"
  | "jump"
  | "backjump"
  | "attack"
  | "switch"
  | "ammoMenu"
  | "zoomIn"
  | "zoomOut"
  | "curUp"
  | "curDown"
  | "curLeft"
  | "curRight"
  | "put"
  | "zoomReset"
  | "findHog"
  | "hideBars"
  | "rotateTags"
  | "mute"
  | "volUp"
  | "volDown"
  | "gearInfo"
  | "mission"
  | `slot${Digit}`
  | `timer${1 | 2 | 3 | 4 | 5}`

// KeyboardEvent.code → action, one global map (no per-team keys).
export type Binds = Readonly<Record<string, Action>>
