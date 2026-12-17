// Port of uCommands.pas (ParseCommand, variable registry) and the gameplay/scheme handlers of
// uCommandHandlers.pas. IPC (SendIPC) is the v3 net layer and not ported; local play is never external.

import {
  AddAmmoStore,
  SetAmmoDelay,
  SetAmmoLoadout,
  SetAmmoProbability,
  SetAmmoReinforcement,
} from "./ammos.ts"
import {
  ammoprop_AttackInMove,
  ammoprop_AttackingPut,
  ammoprop_NeedTarget,
  ammoprop_NoTargetAfter,
  ammoprop_NoWrapTarget,
  cMaxSlotIndex,
  gfInfAttack,
  gfPerHogAmmo,
  gfSharedAmmo,
  gmAttack,
  gmDown,
  gmHJump,
  gmLeft,
  gmLJump,
  gmPrecise,
  gmRight,
  gmSlot,
  gmSwitch,
  gmTimer,
  gmUp,
  gmWeapon,
  gstAttacked,
  gstAttacking,
  gstChooseTarget,
  gstHHDriven,
  gstMoving,
  MSGPARAM_INVALID,
  NoPointX,
} from "./consts.ts"
import { PlaySound } from "./events.ts"
import type { TGear, THedgehog, TTeam } from "./gears/gear.ts"
import { HHGetBouncinessMsg, HHGetTimerMsg } from "./gears/hedgehog.ts"
import { processState } from "./gears/process.ts"
import { CalcWorldWrap } from "./gears/utils.ts"
import { landState } from "./land/land.ts"
import { AddRandomness, SetRandomSeed } from "./random.ts"
import { Skipped } from "./stats.ts"
import { AddHH, AddTeam } from "./teams.ts"
import { TAmmoType, type TMapGen, TSound, TWorldEdge } from "./types.ts"
import { vars } from "./variables.ts"
import { AddSpeechBubble } from "./visual/visualGears.ts"

type TCommandHandler = (s: string) => void
interface TVariable {
  Handler: TCommandHandler
  Trusted: boolean
  Rand: boolean
}

const HighAmmo = Math.max(...Object.values(TAmmoType).filter((v) => typeof v === "number"))

const Variables = new Map<string, TVariable>()

// uCommands.pas:25, cleared after config (hwengine.pas:465): seed/theme/addteam/addhh/hat are init-only
let isDeveloperMode = true
export function endDeveloperMode(): void {
  isDeveloperMode = false
}
const devOnly =
  (h: TCommandHandler): TCommandHandler =>
  (s) => {
    if (isDeveloperMode) h(s)
  }

function RegisterVariable(
  Name: string,
  Handler: TCommandHandler,
  Trusted: boolean,
  Rand = false,
): void {
  Variables.set(Name, { Handler, Trusted, Rand })
}

// uUtils.pas:647
export const CheckNoTeamOrHH = (): boolean =>
  vars.CurrentTeam === null || vars.CurrentHedgehog?.Gear == null

// SDLNet_Read32 of the shortstring (length byte + first 3 chars), big-endian
function read32(cmd: string): number {
  const b = [
    cmd.length & 0xff,
    cmd.charCodeAt(0) || 0, // NOSONAR
    cmd.charCodeAt(1) || 0, // NOSONAR
    cmd.charCodeAt(2) || 0, // NOSONAR
  ]
  return (
    ((b[0] as number) * 0x1_00_00_00 +
      ((b[1] as number) << 16) +
      ((b[2] as number) << 8) +
      (b[3] as number)) >>>
    0
  )
}

// uCommands.pas:84
export function ParseCommand(CmdStr: string, TrustedSource = true): void {
  if (CmdStr.length === 0) return
  let cmd = CmdStr.startsWith("/") || CmdStr.startsWith("$") ? CmdStr.slice(1) : CmdStr
  const sp = cmd.indexOf(" ")
  const s = sp < 0 ? "" : cmd.slice(sp + 1)
  cmd = sp < 0 ? cmd : cmd.slice(0, sp)
  const t = Variables.get(cmd)
  if (!(t && (TrustedSource || t.Trusted))) return
  if (t.Rand && !CheckNoTeamOrHH())
    vars.CheckSum = (vars.CheckSum ^ read32(cmd) ^ (s.length & 0xff) ^ vars.GameTicks) >>> 0
  t.Handler(s)
}

// uCommands.pas StopMessages
export function StopMessages(Message: number): void {
  if ((Message & gmLeft) !== 0) ParseCommand("/-left")
  else if ((Message & gmRight) !== 0) ParseCommand("/-right")
  else if ((Message & gmUp) !== 0) ParseCommand("/-up")
  else if ((Message & gmDown) !== 0) ParseCommand("/-down")
  else if ((Message & gmAttack) !== 0) ParseCommand("/-attack")
}

const hogGear = (): TGear => vars.CurrentHedgehog?.Gear as TGear

// uCommandHandlers.pas:181 ff: +left/-left, +right, +up, +down, +precise, ljump, hjump, switch
function msgOn(flag: number, hideFinger = true): TCommandHandler {
  return () => {
    if (CheckNoTeamOrHH()) return
    if (hideFinger) vars.bShowFinger = false
    hogGear().Message |= flag & vars.InputMask
  }
}
function msgOff(flag: number): TCommandHandler {
  return () => {
    if (CheckNoTeamOrHH()) return
    hogGear().Message &= ~(flag & vars.InputMask)
  }
}

// uCommandHandlers.pas:332
function chAttack_p(): void {
  if (CheckNoTeamOrHH()) return
  vars.bShowFinger = false
  const g = hogGear()
  if ((g.State & gstHHDriven) === 0) return
  const cur = vars.CurrentHedgehog
  const inbtwn =
    (landState.GameFlags & gfInfAttack) !== 0 &&
    ((vars.Ammoz[cur?.CurAmmoType ?? 0]?.Ammo.Propz ?? 0) & ammoprop_NeedTarget) !== 0
  if (!inbtwn) vars.FollowGear = g
  g.Message |= gmAttack & vars.InputMask
}

// uCommandHandlers.pas:383 (local play: no desync check)
function chNextTurn(): void {
  if (!vars.AllInactive) throw new Error("/nextturn called when not all gears are inactive")
  vars.CheckSum = (vars.CheckSum ^ vars.GameTicks) >>> 0
  for (let gi = vars.GearsList; gi !== null; gi = gi.NextGear) {
    vars.CheckSum =
      (vars.CheckSum ^
        gi.X.Round ^
        gi.X.Frac ^
        gi.dX.Round ^
        gi.dX.Frac ^
        gi.Y.Round ^
        gi.Y.Frac ^
        gi.dY.Round ^
        gi.dY.Frac) >>>
      0
    AddRandomness(vars.CheckSum)
  }
}

// uCommandHandlers.pas:412
function chTimer(s: string): void {
  if (CheckNoTeamOrHH()) return
  if (!(s.length === 1 && s >= "1" && s <= "5")) throw new Error("Malformed /timer")
  vars.bShowFinger = false
  const g = hogGear()
  g.Message |= gmTimer & vars.InputMask
  g.MsgParam = s.charCodeAt(0) - 48 // NOSONAR
}

// uCommandHandlers.pas:431
function chTimerU(): void {
  if (CheckNoTeamOrHH()) return
  const g = hogGear()
  let t = (g.Message & gmPrecise) === 0 ? HHGetTimerMsg(g) : HHGetBouncinessMsg(g)
  if (t === MSGPARAM_INVALID) return
  t++
  if (t > 5) t = 1
  ParseCommand(`timer ${String.fromCodePoint((t % 255) + 48)}`)
}

// uCommandHandlers.pas:36 chGenCmd 'R': end the Get Ready phase (no IPC to send)
function chGenCmd(s: string): void {
  if (s.startsWith("R") && vars.ReadyTimeLeft > 0) vars.ReadyTimeLeft = 0
}

// uCommandHandlers.pas:456
function chSlot(s: string): void {
  if (s.length !== 1 || CheckNoTeamOrHH()) return
  const slot = (s.charCodeAt(0) - 49) >>> 0 // NOSONAR
  if (slot > cMaxSlotIndex) return
  vars.bShowFinger = false
  const g = hogGear()
  g.Message |= gmSlot & vars.InputMask
  g.MsgParam = slot
}

// uCommandHandlers.pas:575 toggles the (view-only) ammo menu
function chAmmoMenu(): void {
  if (CheckNoTeamOrHH()) {
    vars.bShowAmmoMenu = !vars.bShowAmmoMenu
    return
  }
  const g = hogGear()
  if (vars.bShowAmmoMenu) vars.bShowAmmoMenu = false
  else if (
    vars.CurrentTeam?.ExtDriven ||
    ((g.State & (gstAttacking | gstAttacked)) === 0 && (g.State & gstHHDriven) !== 0)
  )
    vars.bShowAmmoMenu = true
}

// uCommandHandlers.pas:480 ("~" stands for amNothing)
function chSetWeapon(s: string): void {
  if (CheckNoTeamOrHH()) return
  const code = s === "~" ? 0 : s.charCodeAt(0) // NOSONAR
  if (s.length !== 1 || code > HighAmmo) throw new Error("Malformed /setweap")
  const g = hogGear()
  g.Message |= gmWeapon & vars.InputMask
  g.MsgParam = code
}

// uIO.pas:501 doPut + uCommandHandlers.pas chPut. The view converts the mouse position to world
// coordinates (Pascal: CursorPoint - WorldDx/Dy), so `put x y` carries them (IPC 'p' in Pascal).
export function doPut(putX: number, putY: number): void {
  const cur = vars.CurrentHedgehog
  const g = cur?.Gear
  vars.bShowFinger = false
  const ext = cur?.Team.ExtDriven === true
  if (!(cur && g) || (!ext && vars.bShowAmmoMenu) || (g.State & gstChooseTarget) === 0) return
  const propz = vars.Ammoz[cur.CurAmmoType]?.Ammo.Propz ?? 0
  const putNow = (propz & ammoprop_AttackInMove) !== 0 || (g.State & gstMoving) === 0
  if (!putNow && (propz & ammoprop_AttackingPut) !== 0) {
    PlaySound(TSound.sndDenied)
    return
  }
  if ((propz & ammoprop_NoTargetAfter) !== 0) vars.isCursorVisible = false
  // remote (ExtDriven) puts arrive wrapped: Pascal overwrites its CalcWorldWrap result with putX
  const wrap =
    !ext && landState.WorldEdge !== TWorldEdge.weBounce && (propz & ammoprop_NoWrapTarget) === 0
  vars.TargetPoint.X = wrap ? CalcWorldWrap(putX, 0) : putX
  vars.TargetPoint.Y = putY
  g.State &= ~gstChooseTarget
  if ((propz & ammoprop_AttackingPut) !== 0) g.Message |= gmAttack & vars.InputMask
  g.Message &= ~(gmHJump | gmLJump | gmLeft | gmRight | gmUp | gmDown)
}

function chPut(s: string): void {
  const [x, y] = s.split(" ").filter(Boolean).map(int)
  doPut(x ?? NoPointX, y ?? 0)
}

// uGears.pas chHogSay team-bubble target: current hog of that team, else the i-th (0 = first) placed hog
function sayTarget(team: TTeam, i: number): THedgehog | null {
  const cur = vars.CurrentHedgehog
  if (i === 0 && cur?.Team === team && !cur.Unplaced) return cur
  let c = 0
  for (const hh of team.Hedgehogs) {
    if (hh.Gear === null || hh.Unplaced) continue
    c++
    if (i === 0 || i === c) return hh
  }
  return null
}

// uGears.pas:1319 chHogSay: s[0] = type (1-3 bubble now, 4-6 on next attack), s[1] team, s[2] optional hog digit.
// shortcut: AddChatString (sidChatHog) skipped, no chat log yet
function chHogSay(s: string): void {
  const x = s.codePointAt(0) ?? 0
  const h = x < 4 ? (s.codePointAt(2) ?? 0) : 0
  const i = h > 48 && h < 57 ? h - 48 : 0
  const skip = i === 0 ? 2 : 3
  const text = s.slice(x < 4 ? skip : 1) || "..."
  const team = x < 4 ? vars.TeamsArray[s.codePointAt(1) ?? 0] : undefined
  if (team) {
    const hh = sayTarget(team, i)
    if (hh) AddSpeechBubble(hh, text, x)
  } else if (x >= 4) {
    vars.SpeechType = x - 3
    vars.SpeechText = text
  }
}

// uGears.pas chSkip
function chSkip(): void {
  Skipped()
  processState.skipFlag = true
}

// Pascal StrToInt: decimal or $hex, anything else is an error
const int = (s: string): number => {
  const hex = s.startsWith("$")
  const digits = hex ? s.slice(1) : s.replace(/^[+-]/u, "")
  if (!(hex ? /^[\da-f]+$/iu : /^\d+$/u).test(digits)) throw new Error(`Invalid integer "${s}"`)
  return (hex ? Number.parseInt(digits, 16) : Number(s)) | 0 // NOSONAR LongInt wrap
}

// uCommandHandlers.pas:864
function chGameFlags(s: string): void {
  landState.GameFlags = int(s) >>> 0
  if ((landState.GameFlags & gfSharedAmmo) !== 0) landState.GameFlags &= ~gfPerHogAmmo
}

// uCommandHandlers.pas:565 (cSeed is re-applied at game start, uGame gsStart)
function chSetSeed(s: string): void {
  SetRandomSeed(s, true)
  vars.cSeed = s
}

const firstWord = (s: string): [string, string] => {
  const i = s.indexOf(" ")
  return i < 0 ? [s, ""] : [s.slice(0, i), s.slice(i + 1)]
}

// uTeams.pas:844 "addteam <hash> <color> <name>"
function chAddTeam(s: string): void {
  const [hash, rest] = firstWord(s)
  const [color, name] = firstWord(rest)
  const team = AddTeam((int(color) | 0xff_00_00_00) >>> 0)
  team.TeamName = name
  team.PlayerHash = hash
}

// uTeams.pas:736 "addhh <botlevel> <health> <name>"
function chAddHH(s: string): void {
  const [bot, rest] = firstWord(s)
  const [health, name] = firstWord(rest)
  AddHH(int(bot), int(health), name)
}

// uTeams.pas:1022 hat/grave/fort/flag and uSound voicepack: cosmetic team/hog settings
function registerCosmetics(): void {
  RegisterVariable(
    "hat",
    devOnly((s) => {
      if (vars.CurrentHedgehog) vars.CurrentHedgehog.Hat = s
    }),
    false,
  )
  // uTeams.pas:1037 chGrave/chFort/chFlag, uSound chVoicepack: not dev-only, strip one leading and trailing quote
  const teamField = (f: "GraveName" | "FortName" | "Flag" | "voicepack") => (s: string) => {
    const t = s.startsWith('"') ? s.slice(1) : s
    if (vars.CurrentTeam) vars.CurrentTeam[f] = t.endsWith('"') ? t.slice(0, -1) : t
  }
  RegisterVariable("grave", teamField("GraveName"), false)
  RegisterVariable("fort", teamField("FortName"), false)
  RegisterVariable("flag", teamField("Flag"), false)
  RegisterVariable("voicepack", teamField("voicepack"), false)
  RegisterVariable(
    "theme",
    devOnly((s) => {
      vars.Theme = s
    }),
    false,
  )
  // uCommandHandlers.pas:541 chSetMap: map files reach GenMap from the host, cMapName only feeds Lua/video
  RegisterVariable("map", () => undefined, false)
  RegisterVariable("scriptparam", () => undefined, false)
  RegisterVariable("hogsay", chHogSay, true)
}

// uCommandHandlers.pas:933 initModule (gameplay + scheme subset) + uAmmos/uTeams config commands
export function initCommands(): void {
  Variables.clear()
  isDeveloperMode = true
  RegisterVariable("+right", msgOn(gmRight), false, true)
  RegisterVariable("-right", msgOff(gmRight), false, true)
  RegisterVariable("+up", msgOn(gmUp), false, true)
  RegisterVariable("-up", msgOff(gmUp), false, true)
  RegisterVariable("+left", msgOn(gmLeft), false, true)
  RegisterVariable("-left", msgOff(gmLeft), false, true)
  RegisterVariable("+attack", chAttack_p, false)
  RegisterVariable("+down", msgOn(gmDown), false, true)
  RegisterVariable("-down", msgOff(gmDown), false, true)
  RegisterVariable("hjump", msgOn(gmHJump), false, true)
  RegisterVariable("ljump", msgOn(gmLJump), false, true)
  RegisterVariable("nextturn", chNextTurn, false)
  RegisterVariable("-attack", msgOff(gmAttack), false)
  RegisterVariable("gencmd", chGenCmd, false)
  RegisterVariable("slot", chSlot, false)
  RegisterVariable("setweap", chSetWeapon, false, true)
  RegisterVariable("+precise", msgOn(gmPrecise), false, true)
  RegisterVariable("-precise", msgOff(gmPrecise), false, true)
  RegisterVariable("switch", msgOn(gmSwitch), false)
  RegisterVariable("timer", chTimer, false, true)
  RegisterVariable("timer_u", chTimerU, true)
  RegisterVariable("skip", chSkip, false)
  RegisterVariable("put", chPut, false)
  RegisterVariable("ammomenu", chAmmoMenu, true)
  const setters: [string, (v: number) => void][] = [
    [
      "template_filter",
      (v) => {
        landState.cTemplateFilter = v
      },
    ],
    [
      "maze_size",
      (v) => {
        landState.cTemplateFilter = v
      },
    ],
    [
      "mapgen",
      (v) => {
        landState.cMapGen = v as TMapGen
      },
    ],
    [
      "feature_size",
      (v) => {
        landState.cFeatureSize = v
      },
    ],
    [
      "delay",
      (v) => {
        vars.cInactDelay = v
      },
    ],
    [
      "ready",
      (v) => {
        vars.cReadyDelay = v
      },
    ],
    [
      "casefreq",
      (v) => {
        vars.cCaseFactor = v
      },
    ],
    [
      "healthprob",
      (v) => {
        vars.cHealthCaseProb = v
      },
    ],
    [
      "hcaseamount",
      (v) => {
        vars.cHealthCaseAmount = v
      },
    ],
    [
      "sd_turns",
      (v) => {
        vars.cSuddenDTurns = v
      },
    ],
    [
      "waterrise",
      (v) => {
        vars.cWaterRise = v
      },
    ],
    [
      "healthdec",
      (v) => {
        vars.cHealthDecrease = v
      },
    ],
    [
      "inithealth",
      (v) => {
        vars.cInitHealth = v
      },
    ],
    [
      "damagepct",
      (v) => {
        vars.cDamagePercent = v
      },
    ],
    [
      "ropepct",
      (v) => {
        vars.cRopePercent = v
      },
    ],
    [
      "getawaytime",
      (v) => {
        vars.cGetAwayTime = v
      },
    ],
    [
      "minedudpct",
      (v) => {
        vars.cMineDudPercent = v
      },
    ],
    [
      "minesnum",
      (v) => {
        vars.cLandMines = v
      },
    ],
    [
      "airmines",
      (v) => {
        vars.cAirMines = v
      },
    ],
    [
      "explosives",
      (v) => {
        vars.cExplosives = v
      },
    ],
    [
      "turntime",
      (v) => {
        vars.cHedgehogTurnTime = v
      },
    ],
    [
      "minestime",
      (v) => {
        vars.cMinesTime = v
      },
    ],
    [
      "worldedge",
      (v) => {
        landState.WorldEdge = v as TWorldEdge
      },
    ],
  ]
  for (const [name, set] of setters) RegisterVariable(name, (s) => set(int(s)), false)
  RegisterVariable("gmflags", chGameFlags, false)
  RegisterVariable("seed", devOnly(chSetSeed), false)
  RegisterVariable("addteam", devOnly(chAddTeam), false)
  RegisterVariable("addhh", devOnly(chAddHH), false)
  RegisterVariable("ammloadt", SetAmmoLoadout, false)
  RegisterVariable("ammdelay", SetAmmoDelay, false)
  RegisterVariable("ammprob", SetAmmoProbability, false)
  RegisterVariable("ammreinf", SetAmmoReinforcement, false)
  RegisterVariable("ammstore", () => AddAmmoStore(), false)
  registerCosmetics()
}

initCommands()
