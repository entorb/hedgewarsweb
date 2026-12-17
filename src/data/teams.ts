// Team model (QTfrontend/team.cpp HWTeam) and random names (QTfrontend/util/namegen.cpp HWNamegen).

export const HEDGEHOGS_PER_TEAM = 8 // hwconsts.h

export interface Hog {
  name: string
  hat: string
}

export interface Team {
  name: string
  grave: string
  fort: string
  voice: string
  flag: string
  difficulty: number // 0 = human, 1 (strongest) .. 5 (weakest) bot level
  hogs: Hog[] // always HEDGEHOGS_PER_TEAM, the game uses the first hogCount
}

// HWTeam(teamname) defaults
export function newTeam(name: string, difficulty = 0): Team {
  return {
    name,
    grave: "Statue",
    fort: "Plane",
    voice: "Default",
    flag: "hedgewars",
    difficulty,
    hogs: Array.from({ length: HEDGEHOGS_PER_TEAM }, (_, i) => ({
      name: `Hedgehog ${i + 1}`,
      hat: "NoHat",
    })),
  }
}

// 5 = weakest bot, shown as Level 1
export const NEW_BOT_DIFFICULTY = 5

export const sampleTeams = (): Team[] => [
  newTeam("Hedgehogs"),
  newTeam("Hogs of Steel", NEW_BOT_DIFFICULTY),
]

// voices rolled for new teams: not the translated copies of Default
export const rollableVoices = (voices: readonly string[]): string[] =>
  voices.filter((v) => !v.startsWith("Default_"))

// menu label: Default_de → "Deutsch", Default → "English" (the translated copies of Default)
export function voiceLabel(voice: string): string {
  if (voice === "Default") return "English"
  const code = voice.startsWith("Default_") ? voice.slice(8) : ""
  try {
    const name = code && new Intl.DisplayNames([code], { type: "language" }).of(code)
    return name ? name.charAt(0).toLocaleUpperCase(code) + name.slice(1) : voice
  } catch {
    return voice // not a language code
  }
}

export const voiceOptions = (voices: readonly string[]): [string, string][] =>
  voices.map((v) => [v, voiceLabel(v)])

// namegen.cpp getLocalizedDefaultVoice
export const localizedDefaultVoice = (voices: readonly string[], lang: string): string =>
  voices.includes(`Default_${lang}`) ? `Default_${lang}` : "Default"

export interface NameData {
  hats: readonly string[]
  graves: readonly string[]
  forts: readonly string[]
  flags: readonly string[]
  voices: readonly string[]
  nameCfgs: readonly string[]
  nameDicts: readonly string[]
}

interface NameType {
  teams: string[]
  hats: string[]
}

// Names/types.ini: alternating blocks of team names and hats separated by "#####", ended by "*****"
function parseTypes(lines: readonly string[]): NameType[] {
  const end = lines.findIndex((l) => l === "*****" || l === "*END*")
  const blocks = [[] as string[]]
  for (const line of end < 0 ? lines : lines.slice(0, end)) {
    if (line === "#####") blocks.push([])
    else blocks.at(-1)?.push(line)
  }
  const types: NameType[] = []
  for (let i = 0; i < blocks.length; i += 2)
    types.push({ teams: blocks[i] ?? [], hats: blocks[i + 1] ?? [] })
  return types
}

// readText(path below Data/) → file content; rand(n) → integer in [0, n)
export function createNamegen(
  data: NameData,
  readText: (path: string) => Promise<string>,
  rand: (n: number) => number = (n) => Math.floor(Math.random() * n),
) {
  const pick = <T>(list: readonly T[]): T => list[rand(list.length)] as T
  const lines = async (path: string): Promise<string[]> =>
    (await readText(path)).split(/\r?\n/u).filter((l) => l !== "")

  // namegen.cpp dictsForHat: Names/<hat>.cfg lists dicts, "generic" by default
  const dictsForHat = async (hat: string): Promise<string[]> => {
    const list = data.nameCfgs.includes(hat) ? await lines(`Names/${hat}.cfg`) : []
    return list.length > 0 ? list : ["generic"]
  }
  // namegen.cpp dictContents: Names/<dict>.txt, the dict name itself when missing
  const dictContents = async (dict: string): Promise<string[]> => {
    const list = data.nameDicts.includes(dict) ? await lines(`Names/${dict}.txt`) : []
    return list.length > 0 ? list : [dict]
  }

  // namegen.cpp teamRandomHogName: prefer names no other hog of the team has
  const randomHogName = (team: Team, i: number, dict: readonly string[]): void => {
    const used = new Set(team.hogs.map((h) => h.name))
    const fresh = dict.filter((n) => !used.has(n))
    ;(team.hogs[i] as Hog).name = pick(fresh.length > 0 ? fresh : dict)
  }

  // namegen.cpp teamRandomHogNames: one dict per run of equal hats
  const randomHogNames = async (team: Team): Promise<void> => {
    let dict: string[] = []
    for (let i = 0; i < team.hogs.length; i++) {
      const hat = team.hogs[i]?.hat ?? ""
      if (i === 0 || hat !== team.hogs[i - 1]?.hat)
        dict = await dictContents(pick(await dictsForHat(hat))) // NOSONAR
      randomHogName(team, i, dict)
    }
  }

  const loadTypes = async (): Promise<NameType[]> => parseTypes(await lines("Names/types.ini"))

  // n different picks; a short list starts over once used up
  const distinct = (list: readonly string[], n: number): string[] => {
    let pool: string[] = []
    return Array.from({ length: n }, () => {
      if (pool.length === 0) pool = [...list]
      return pool.splice(rand(pool.length), 1)[0] as string
    })
  }

  // namegen.cpp: 50% themed hats, 40% one hat for all, 10% random; the web port always gives
  // every hog a different hat (themed half the time)
  const randomHats = (types: { hats: string[] }[], kind: number) => {
    const themed = types[kind]?.hats ?? []
    const useThemed = rand(2) === 0 && themed.length > 0
    return { hats: distinct(useThemed ? themed : data.hats, HEDGEHOGS_PER_TEAM), themed: useThemed }
  }

  // namegen.cpp teamRandomEverything
  const randomEverything = async (team: Team): Promise<void> => {
    const types = await loadTypes()
    const kind = rand(types.length)
    team.grave = pick(data.graves)
    team.fort = pick(data.forts)
    team.flag = pick(data.flags)
    team.voice = pick(rollableVoices(data.voices))
    const { hats, themed } = randomHats(types, kind)
    team.hogs.forEach((h, i) => {
      h.hat = hats[i] as string
    })
    await randomHogNames(team)
    // themed hats get a themed team name, otherwise a generic one from the first block
    const names = types[themed ? kind : 0]?.teams ?? []
    if (names.length > 0) team.name = pick(names)
  }

  // namegen.cpp teamRandomHogName(team, i): one hog, dict of its hat
  const randomHogNameAt = async (team: Team, i: number): Promise<void> => {
    const dict = await dictContents(pick(await dictsForHat(team.hogs[i]?.hat ?? "")))
    randomHogName(team, i, dict)
  }

  // namegen.cpp teamRandomHats gives 50% one hat for all; the web port rolls a different hat each
  const randomTeamHats = (team: Team): void => {
    const hats = distinct(data.hats, team.hogs.length)
    team.hogs.forEach((h, i) => {
      h.hat = hats[i] as string
    })
  }

  // namegen.cpp getRandomTeamName(kind): a random themed block
  const randomTeamName = async (team: Team): Promise<void> => {
    const types = await loadTypes()
    const names = types[rand(types.length)]?.teams ?? []
    if (names.length > 0) team.name = pick(names)
  }

  return {
    randomHogNames,
    randomEverything,
    randomHogNameAt,
    randomTeamHats,
    randomTeamName,
    pick,
  }
}
