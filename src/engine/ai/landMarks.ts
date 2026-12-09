// Port of uAILandMarks.pas: per 4x4 px cell flags so Walk does not test the same spot twice.
import { landState } from "../land/land.ts"

export const markWalkedHere = 0x01
export const markHJumped = 0x02
export const markLJumped = 0x04

const gr = 2

const lm = { marks: new Uint8Array(0), WIDTH: 0 }

// uAILandMarks.pas:27
export function addMark(X: number, Y: number, mark: number): void {
  if ((X & landState.LAND_WIDTH_MASK) === 0 && (Y & landState.LAND_HEIGHT_MASK) === 0) {
    const i = (Y >> gr) * lm.WIDTH + (X >> gr)
    lm.marks[i] = (lm.marks[i] as number) | mark
  }
}

// uAILandMarks.pas:37
export function checkMark(X: number, Y: number, mark: number): boolean {
  return (
    (X & landState.LAND_WIDTH_MASK) === 0 &&
    (Y & landState.LAND_HEIGHT_MASK) === 0 &&
    ((lm.marks[(Y >> gr) * lm.WIDTH + (X >> gr)] as number) & mark) !== 0
  )
}

// uAILandMarks.pas:44 (+ setAILandMarks: sized lazily to the current land)
export function clearAllMarks(): void {
  const WIDTH = landState.LAND_WIDTH >> gr
  const size = WIDTH * (landState.LAND_HEIGHT >> gr)
  if (lm.marks.length === size) lm.marks.fill(0)
  else lm.marks = new Uint8Array(size)
  lm.WIDTH = WIDTH
}
