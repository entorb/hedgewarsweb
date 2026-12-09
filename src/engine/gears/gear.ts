// Port of the gear/team records of uTypes.pas (TGear, THedgehog, TTeam, TClan).
// Render-only fields (textures, voicepack chunks) are kept as plain data or omitted.

import type { TAmmo } from "../ammoz.ts"
import { cMaxHHIndex, cMaxTeams, NoPointX } from "../consts.ts"
import type { hwFloat } from "../fixed.ts"
import { _0, _1 } from "../fixedConsts.ts"
import { type TAmmoType, TGearType, THogEffect, TSound } from "../types.ts"
import type { TVisualGear } from "../visual/visualGears.ts"

export type TGearStepProcedure = (Gear: TGear) => void

// uTypes.pas:253
export class TGear {
  NextGear: TGear | null = null
  PrevGear: TGear | null = null
  Z = 0
  Active = false
  Kind: TGearType = TGearType.gtFlame
  doStep: TGearStepProcedure | null = null
  AmmoType: TAmmoType = 0
  RenderTimer = false
  RenderHealth = false
  Target = { X: NoPointX, Y: 0 }
  AIHints = 0
  LastDamage: THedgehog | null = null
  CollisionIndex = -1
  Message = 0
  uid = 0
  Hedgehog: THedgehog | null = null
  X: hwFloat = _0
  Y: hwFloat = _0
  dX: hwFloat = _0
  dY: hwFloat = _0
  State = 0
  PortalCounter = 0
  Radius = 0
  CollisionMask = 0
  AdvBounce = 0
  Sticky = false
  Elasticity: hwFloat = _0
  Friction: hwFloat = _0
  Density: hwFloat = _1
  ImpactSound: TSound = TSound.sndNone
  nImpactSounds = 0
  Health = 0
  Damage = 0
  Karma = 0
  DirAngle = 0 // Pascal real, render-only
  Boom = 0
  Pos = 0
  Angle = 0
  Power = 0
  Timer = 0
  WDTimer = 0
  Tag = 0
  FlightTime = 0
  MsgParam = 0
  Tint = 0
  LinkedGear: TGear | null = null
  SoundChannel = -1
  Data: unknown = null
}

// uTypes.pas:339
export const newStatistics = () => ({
  DamageRecv: 0,
  DamageGiven: 0,
  StepDamageRecvInRow: 0,
  StepDamageRecv: 0,
  StepDamageGiven: 0,
  StepKills: 0,
  StepPoisoned: false,
  StepDied: false,
  Sacrificed: false,
  GotRevenge: false,
  StepRevenge: false,
  MaxStepDamageRecv: 0,
  MaxStepDamageGiven: 0,
  MaxStepKills: 0,
  FinishedTurns: 0,
})
export type TStatistics = ReturnType<typeof newStatistics>

// uTypes.pas:400
export class THedgehog {
  Name = ""
  Gear: TGear | null = null
  GearHidden: TGear | null = null
  Ammo: TAmmo[][] | null = null
  CurAmmoType: TAmmoType = 0
  PickUpType = 0
  PickUpDelay = 0
  AmmoStore = 0
  Team: TTeam
  MultiShootAttacks = 0
  visStepPos = 0
  BotLevel = 0
  HatVisibility = 0
  stats: TStatistics = newStatistics()
  Hat = "NoHat"
  InitialHealth = 0
  King = false
  Unplaced = false
  SpeechGear: TVisualGear | null = null
  UnplacedKing = false
  Timer = 0
  HealthBarHealth = 0
  Effects: Record<THogEffect, number> = {
    [THogEffect.heInvulnerable]: 0,
    [THogEffect.heResurrectable]: 0,
    [THogEffect.hePoisoned]: 0,
    [THogEffect.heResurrected]: 0,
    [THogEffect.heFrozen]: 0,
    [THogEffect.heArtillery]: 0,
  }
  RevengeHog: THedgehog | null = null
  FlownOffMap = false

  constructor(team: TTeam) {
    this.Team = team
  }
}

// uTypes.pas:431
export class TTeam {
  Clan: TClan | null = null
  TeamName = ""
  ExtDriven = false
  Binds: string[] = []
  Hedgehogs: THedgehog[]
  CurrHedgehog = 0
  Flag = "hedgewars"
  GraveName = "Statue"
  FortName = "Plane"
  Owner = ""
  TeamHealth = 0
  TeamHealthBarHealth = 0
  DrawHealthY = 0
  AttackBar = 0
  HedgehogsNumber = 0
  voicepack = "Default"
  PlayerHash = ""
  stats = { Kills: 0, Suicides: 0, AIKills: 0, TeamKills: 0, TurnSkips: 0, TeamDamage: 0 }
  Passive = false
  hasKing = false
  hasGone = false
  skippedTurns = 0
  isGoneFlagPendingToBeSet = false
  isGoneFlagPendingToBeUnset = false

  constructor() {
    this.Hedgehogs = Array.from({ length: cMaxHHIndex + 1 }, () => new THedgehog(this))
  }
}

// uTypes.pas:466
export class TClan {
  Color = 0
  Teams: (TTeam | null)[] = new Array<TTeam | null>(cMaxTeams).fill(null)
  TeamsNumber = 0
  TagTeamIndex = 0
  CurrTeam = 0
  ClanHealth = 0
  ClanIndex = 0
  TurnNumber = 0
  DeathLogged = false
  StatsHandled = false
  Flawless = false
  Passive = false
  LocalOrAlly = false
}
