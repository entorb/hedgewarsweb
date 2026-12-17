import { cMinPlayWidth, gsttmpFlag } from "../../consts.ts"
import { GetEventString, TEventId } from "../../eventStrings.ts"
import { emit } from "../../events.ts"
import { hwMul, hwRound, hwSub, int2hwFloat } from "../../fixed.ts"
import { _90, _360 } from "../../fixedConsts.ts"
import { SendIPC } from "../../ipc.ts"
import { landState } from "../../land/land.ts"
import { GetRandom, GetRandomf } from "../../random.ts"
import { TGameState, TGearType, TScreenFade, TWorldEdge } from "../../types.ts"
import { vars } from "../../variables.ts"
import type { TGear } from "../gear.ts"
import { DeleteGear } from "../list.ts"
import { SetAllToActive } from "../utils.ts"
import { doStepFallingGear } from "./falling.ts"

// uGearsHandlersMess.pas:1681
export function doStepActionTimer(Gear: TGear): void {
  Gear.Timer = (Gear.Timer - 1) >>> 0
  if (Gear.Kind === TGearType.gtATStartGame) {
    vars.AllInactive = false
    if (Gear.Timer === 0) emit({ type: "caption", text: GetEventString(TEventId.eidRoundStart) })
  } else if (Gear.Kind === TGearType.gtATFinishGame) {
    vars.AllInactive = false
    if (Gear.Timer === 1000) {
      vars.ScreenFade = TScreenFade.sfToBlack
      vars.ScreenFadeValue = 0
      vars.ScreenFadeSpeed = 1
    }
    // uGearsHandlersMess.pas:1702 'q' = round finished (frontend); shortcut: no 'm' (luaCmdUsed, no Lua)
    if (Gear.Timer === 0) {
      SendIPC("N")
      SendIPC("q")
      vars.GameState = TGameState.gsExit
    }
  }
  if (Gear.Timer === 0) DeleteGear(Gear)
}

function respawnFaller(Gear: TGear): void {
  const s = landState
  Gear.X = int2hwFloat(GetRandom(s.rightX - s.leftX) + s.leftX)
  Gear.Y = int2hwFloat(GetRandom(s.LAND_HEIGHT - s.topY) + s.topY)
  Gear.dX = hwSub(_90, hwMul(GetRandomf(), _360))
  Gear.dY = hwSub(_90, hwMul(GetRandomf(), _360))
}

// uGearsHandlersMess.pas:6819
export function doStepGenericFaller(Gear: TGear): void {
  if (Gear.Timer < 0xff_ff_ff_ff) {
    if (Gear.Timer > 0) Gear.Timer--
    else {
      DeleteGear(Gear)
      return
    }
  }
  if ((Gear.State & gsttmpFlag) === 0 && (vars.GameTicks & 7) !== 0) return
  doStepFallingGear(Gear)
  const s = landState
  const x = hwRound(Gear.X)
  // Pascal precedence: (Tag = 1 and tick and x < leftX) or x > rightX or y < topY
  if (
    (Gear.Tag === 1 && (vars.GameTicks & 0xff) === 0 && x < s.leftX) ||
    x > s.rightX ||
    hwRound(Gear.Y) < s.topY
  )
    respawnFaller(Gear)
}

// uGearsHandlersMess.pas:4153
export function doStepWaterUp(Gear: TGear): void {
  const s = landState
  if (Gear.Tag === 0 || s.cWaterLine === 0) {
    DeleteGear(Gear)
    return
  }
  vars.AllInactive = false
  Gear.Timer++
  if (Gear.Timer === 17) Gear.Timer = 0
  else return
  const { Land, LAND_WIDTH, LAND_HEIGHT } = s
  if (s.WorldEdge === TWorldEdge.weSea && s.playWidth > cMinPlayWidth) {
    s.leftX++
    s.rightX--
    s.playWidth -= 2
    for (let i = 0; i < LAND_HEIGHT; i++) {
      Land[i * LAND_WIDTH + s.leftX] = 0
      Land[i * LAND_WIDTH + s.rightX] = 0
    }
  }
  if (s.cWaterLine > 0) {
    s.cWaterLine--
    Land.fill(0, s.cWaterLine * LAND_WIDTH, (s.cWaterLine + 1) * LAND_WIDTH)
    SetAllToActive()
  }
  Gear.Tag--
}
