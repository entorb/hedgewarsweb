// Port of the game-state globals of uVariables.pas used by gears/teams (land globals live in
// land/landState). Pascal unit globals become fields of `vars`, reset by initVariables().
import { AmmozInit, type TAmmozRec } from "./ammoz.ts"
import { cDefaultBuildMaxDist } from "./consts.ts"
import { hw, type hwFloat, hwMulI } from "./fixed.ts"
import { _0, _0_9, _1 } from "./fixedConsts.ts"
import type { TClan, TGear, THedgehog, TTeam } from "./gears/gear.ts"
import { TGameState, TGameType, type TScreenFade } from "./types.ts"

const cMaxWindSpeedInit = hw(false, 0, 1_073_742) // 0.00025

// uVariables.pas:2869 initModule defaults
const defaults = () => ({
  GameTicks: 0,
  GameState: TGameState.gsLandGen as TGameState,
  GameType: TGameType.gmtLocal as TGameType,
  InputMask: 0xff_ff_ff_ff,
  CheckSum: 0,
  OuchTauntTimer: 0,
  LeftImpactTimer: 0,
  RightImpactTimer: 0,
  TurnTimeLeft: 0,
  TurnClockActive: true,
  TagTurnTimeLeft: 0,
  ReadyTimeLeft: 0,
  IsGetAwayTime: false,
  GameOver: false,
  cSuddenDTurns: 15,
  LastSuddenDWarn: -2,
  cInitHealth: 100,
  cDamagePercent: 100,
  cMineDudPercent: 0,
  cRopePercent: 100,
  cGetAwayTime: 100,
  cHedgehogTurnTime: 45_000,
  cMinesTime: 3000,
  cHealthCaseProb: 35,
  cHealthCaseAmount: 25,
  cWaterRise: 47,
  cHealthDecrease: 5,
  cCaseFactor: 5,
  cMaxCaseDrops: 5,
  cLandMines: 4,
  cAirMines: 0,
  cExplosives: 2,
  cReadyDelay: 5000,
  cInactDelay: 100,
  cSeed: "",
  Theme: "",
  bShowFinger: false,
  cWaveHeight: 32,
  cDrownSpeed: hw(false, 0, 257_698_038), // 0.06
  cMaxWindSpeed: cMaxWindSpeedInit,
  cWindSpeed: _0 as hwFloat,
  cWindSpeedf: 0,
  cElastic: _0_9,
  cGravity: hwMulI(cMaxWindSpeedInit, 2),
  cGravityf: 0.000_25 * 2, // NOSONAR
  cLowGravity: false,
  cBuildMaxDist: cDefaultBuildMaxDist,
  cDamageModifier: _1 as hwFloat,
  cLaserSighting: false,
  cLaserSightingSniper: false,
  cVampiric: false,
  bBetweenTurns: false,
  bWaterRising: false,
  bDuringWaterRise: false,
  isCursorVisible: false,
  isInMultiShoot: false,
  BTPrevAngle: 0,
  BTSteps: 0,
  isPaused: false,
  CursorMovementX: 0,
  CursorMovementY: 0,
  // uVariables.pas:2537 runtime state
  CurAmmoGear: null as TGear | null,
  lastGearByUID: null as TGear | null,
  GearsList: null as TGear | null,
  AllInactive: false,
  PrvInactive: false,
  KilledHHs: 0,
  SuddenDeath: false,
  // uVariables.pas InCinematicMode: cake party / RC plane Valkyries, view draws cinematic bars
  InCinematicMode: false,
  // uVariables.pas:2555 speech bubble for the next attack (hogsay types 4..6)
  SpeechType: 1,
  SpeechText: "",
  SuddenDeathActive: false,
  SuddenDeathDmg: false,
  // uVariables.pas:244 screen fade overlay, advanced by the view (Hud) in real time
  ScreenFade: 0 as TScreenFade,
  ScreenFadeValue: 0,
  ScreenFadeSpeed: 0,
  PlacingHogs: false,
  PlacingKings: false,
  StepSoundTimer: 0,
  CurrentTeam: null as TTeam | null,
  PreviousTeam: null as TTeam | null,
  CurrentHedgehog: null as THedgehog | null,
  TeamsArray: [] as TTeam[],
  TeamsCount: 0,
  ClansArray: [] as TClan[],
  SpawnClansArray: [] as TClan[],
  ClansCount: 0,
  CurMinAngle: 0,
  CurMaxAngle: 0,
  FollowGear: null as TGear | null,
  bShowAmmoMenu: false,
  AttackBar: 0,
  vobFrameTicks: 0,
  vobFramesCount: 4,
  vobVelocity: 10,
  CrosshairX: 0,
  CrosshairY: 0,
  CrosshairGear: null as TGear | null,
  TargetPoint: { X: -2_147_483_648, Y: 0 },
  // uVariables.pas:894 Ammoz (copied from AmmozInit in initModule)
  Ammoz: [] as TAmmozRec[],
})

export const vars = defaults()

// uVariables.pas:2733 initModule (+ Ammoz copy, uVariables.pas:3059)
export function initVariables(): void {
  Object.assign(vars, defaults())
  vars.Ammoz = AmmozInit.map((a) => ({ ...a, Ammo: { ...a.Ammo } }))
}

initVariables()
