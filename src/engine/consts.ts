// Port of uConsts.pas (engine-relevant subset; render, GL, log and color constants omitted).
import { hw, type hwFloat } from "./fixed.ts"

export const cAirPlaneSpeed: hwFloat = hw(false, 0, 3_006_477_107) // 1.4 in Pascal comment, value is 0.7
export const cBombsSpeed: hwFloat = hw(false, 0, 429_496_729)

// land flags
export const lfBasic = 0x80_00
export const lfIndestructible = 0x40_00
export const lfObject = 0x20_00
export const lfDamaged = 0x10_00
export const lfIce = 0x08_00
export const lfBouncy = 0x04_00
export const lfLandMask = 0xff_00
export const lfCurHogCrate = 0x00_80
export const lfNotCurHogCrate = 0xff_7f
export const lfObjMask = 0x00_7f
export const lfNotObjMask = 0xff_80
export const lfHHMask = 0x00_0f
export const lfNotHHObjMask = 0x00_70
export const lfNotHHObjShift = 4
export const lfNotHHObjSize = lfNotHHObjMask >> lfNotHHObjShift
export const lfAllObjMask = 0x00_ff
export const lfAll = 0xff_ff

// uConsts.pas:91 reduced quality flags (cReducedQuality)
export const rqLowRes = 0x01
export const rqBlurryLand = 0x02

export const cMaxPower = 1500
export const cMaxAngle = 2048
export const cPowerDivisor = 1500
export const MAXNAMELEN = 192
export const MAXROPEPOINTS = 3840
export const MAXROPELAYERS = 16

// hedgehog info
export const cMaxTeams = 8
export const cMaxHHIndex = 7
export const cMaxHHs = cMaxTeams * (cMaxHHIndex + 1)
export const cClanColors = 9
export const cMaxEdgePoints = 32_768
export const cBorderWidth = 6
export const cHHRadius = 9
export const cHHStepTicks = 29
export const cMaxHogHealth = 268_435_455
export const ouchDmg = 55
export const cHHZ = 1000
export const cCurrHHZ = cHHZ + 1

// gear constants
export const cBarrelHealth = 60
export const cShotgunRadius = 22
export const cBlowTorchC = 6
export const cakeDmg = 75
// uConsts.pas:174 water opacity above which gears get an underwater contour
export const cGearContourThreshold = 179
// uConsts.pas:49 maximum ScreenFadeValue
export const sfMax = 1000
export const cDefaultBuildMaxDist = 256
export const cResurrectorDist = 100
export const cSeductionDist = 250
export const ExtraTime = 30_000

// game flags
export const gfAny = 0xff_ff_ff_ff
export const gfOneClanMode = 0x00_00_00_01
export const gfMultiWeapon = 0x00_00_00_02
export const gfSolidLand = 0x00_00_00_04
export const gfBorder = 0x00_00_00_08
export const gfDivideTeams = 0x00_00_00_10
export const gfLowGravity = 0x00_00_00_20
export const gfLaserSight = 0x00_00_00_40
export const gfInvulnerable = 0x00_00_00_80
export const gfResetHealth = 0x00_00_01_00
export const gfVampiric = 0x00_00_02_00
export const gfKarma = 0x00_00_04_00
export const gfArtillery = 0x00_00_08_00
export const gfSwitchHog = 0x00_00_10_00
export const gfRandomOrder = 0x00_00_20_00
export const gfKing = 0x00_00_40_00
export const gfPlaceHog = 0x00_00_80_00
export const gfSharedAmmo = 0x00_01_00_00
export const gfDisableGirders = 0x00_02_00_00
export const gfDisableLandObjects = 0x00_04_00_00
export const gfAISurvival = 0x00_08_00_00
export const gfInfAttack = 0x00_10_00_00
export const gfResetWeps = 0x00_20_00_00
export const gfPerHogAmmo = 0x00_40_00_00
export const gfDisableWind = 0x00_80_00_00
export const gfMoreWind = 0x01_00_00_00
export const gfTagTeam = 0x02_00_00_00
export const gfBottomBorder = 0x04_00_00_00
export const gfShoppaBorder = 0x08_00_00_00

// gear states
export const gstDrowning = 0x00_00_00_01
export const gstHHDriven = 0x00_00_00_02
export const gstMoving = 0x00_00_00_04
export const gstAttacked = 0x00_00_00_08
export const gstAttacking = 0x00_00_00_10
export const gstCollision = 0x00_00_00_20
export const gstChooseTarget = 0x00_00_00_40
export const gstHHJumping = 0x00_00_01_00
export const gsttmpFlag = 0x00_00_02_00
export const gstHHThinking = 0x00_00_08_00
export const gstNoDamage = 0x00_00_10_00
export const gstHHHJump = 0x00_00_20_00
export const gstAnimation = 0x00_00_40_00
export const gstHHDeath = 0x00_00_80_00
export const gstWinner = 0x00_01_00_00
export const gstWait = 0x00_02_00_00
export const gstNotKickable = 0x00_04_00_00
export const gstLoser = 0x00_08_00_00
export const gstHHGone = 0x00_10_00_00
export const gstInvisible = 0x00_20_00_00
export const gstSubmersible = 0x00_40_00_00
export const gstFrozen = 0x00_80_00_00
export const gstNoGravity = 0x01_00_00_00
export const gstInBounceEdge = 0x02_00_00_00

// gear messages
export const gmLeft = 0x00_00_00_01
export const gmRight = 0x00_00_00_02
export const gmUp = 0x00_00_00_04
export const gmDown = 0x00_00_00_08
export const gmSwitch = 0x00_00_00_10
export const gmAttack = 0x00_00_00_20
export const gmLJump = 0x00_00_00_40
export const gmHJump = 0x00_00_00_80
export const gmDestroy = 0x00_00_01_00
export const gmSlot = 0x00_00_02_00
export const gmWeapon = 0x00_00_04_00
export const gmTimer = 0x00_00_08_00
export const gmAnimate = 0x00_00_10_00
export const gmPrecise = 0x00_00_20_00
export const gmRemoveFromList = 0x00_00_40_00
export const gmAddToList = 0x00_00_80_00
export const gmDelete = 0x00_01_00_00
export const gmAllStoppable = gmLeft | gmRight | gmUp | gmDown | gmAttack | gmPrecise

// ammo slots
export const cMaxSlotIndex = 10
export const cHiddenSlotIndex = 10 // = cMaxSlotIndex (a plain alias is a knip duplicate export)
export const cMaxSlotAmmoIndex = 5

// AI hints
export const aihUsualProcessing = 0x00_00_00_00
export const aihDoesntMatter = 0x00_00_00_01
export const aihAmmosChanged = 0x00_00_00_02

// ammo properties
export const ammoprop_Timerable = 0x00_00_00_01
export const ammoprop_Power = 0x00_00_00_02
export const ammoprop_NeedTarget = 0x00_00_00_04
export const ammoprop_ForwMsgs = 0x00_00_00_08
export const ammoprop_AttackInMove = 0x00_00_00_10
export const ammoprop_DoesntStopTimerWhileAttacking = 0x00_00_00_20
export const ammoprop_NoCrosshair = 0x00_00_00_40
export const ammoprop_AttackingPut = 0x00_00_00_80
export const ammoprop_DontHold = 0x00_00_01_00
export const ammoprop_AltAttack = 0x00_00_02_00
export const ammoprop_AltUse = 0x00_00_04_00
export const ammoprop_NotBorder = 0x00_00_08_00
export const ammoprop_Utility = 0x00_00_10_00
export const ammoprop_Effect = 0x00_00_20_00
export const ammoprop_SetBounce = 0x00_00_40_00
export const ammoprop_NeedUpDown = 0x00_00_80_00
export const ammoprop_OscAim = 0x00_01_00_00
export const ammoprop_NoMoveAfter = 0x00_02_00_00
export const ammoprop_Track = 0x00_04_00_00
export const ammoprop_DoesntStopTimerInMultiShoot = 0x00_08_00_00
export const ammoprop_DoesntStopTimerWhileAttackingInInfAttackMode = 0x00_10_00_00
export const ammoprop_ForceTurnEnd = 0x00_20_00_00
export const ammoprop_NoTargetAfter = 0x00_40_00_00
export const ammoprop_NoWrapTarget = 0x00_80_00_00
export const ammoprop_ShowSelIcon = 0x01_00_00_00
export const ammoprop_NoRoundEnd = 0x10_00_00_00
export const AMMO_INFINITE = 100
export const AMMO_FINITE_MAX = 99
export const JETPACK_FUEL_INFINITE = -2_147_483_648
export const BIRDY_ENERGY_INFINITE = -2_147_483_648
export const MSGPARAM_INVALID = 0xff_ff_ff_ff

// crate drop probabilities, bounciness levels
export const probabilityLevels: readonly number[] = [0, 20, 30, 60, 100, 200, 400, 600, 800]
export const defaultBounciness = 1000
export const bouncinessLevels: readonly number[] = [350, 700, defaultBounciness, 2000, 4000]

// explosion flags
export const EXPLAutoSound = 0x00_00_00_02
export const EXPLNoDamage = 0x00_00_00_04
export const EXPLDoNotTouchHH = 0x00_00_00_08
export const EXPLDontDraw = 0x00_00_00_10
export const EXPLNoGfx = 0x00_00_00_20
export const EXPLPoisoned = 0x00_00_00_40
export const EXPLDoNotTouchAny = 0x00_00_00_80
export const EXPLForceDraw = 0x00_00_01_00

// gtCase Pos flags
export const posCaseAmmo = 0x00_00_00_01
export const posCaseHealth = 0x00_00_00_02
export const posCaseUtility = 0x00_00_00_04
export const posCaseDummy = 0x00_00_00_08
export const posCaseExplode = 0x00_00_00_10
export const posCasePoison = 0x00_00_00_20
export const cCaseHealthRadius = 14

// hog tag mask
export const htTeamName = 0x01
export const htName = 0x02
export const htHealth = 0x04
export const htTransparent = 0x08

export const NoPointX = -2_147_483_648
export const cMinPlayWidth = 200
export const cWorldEdgeDist = 200
export const cMaxLaserSightWraps = 1
export const cMaxTurnTime = 2_147_483_646
