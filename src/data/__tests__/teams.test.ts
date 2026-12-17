import { describe, expect, it } from "vitest"
import {
  createNamegen,
  localizedDefaultVoice,
  newTeam,
  rollableVoices,
  voiceLabel,
} from "../teams.ts"

const files: Record<string, string> = {
  "Names/crown.cfg": "royal\n",
  "Names/royal.txt": "King\nQueen\n",
  "Names/generic.txt": "Spiky\n",
  "Names/types.ini": "Royals\n#####\ncrown\n#####\nOthers\n#####\nNoHat\n*****\n",
}
const data = {
  hats: ["NoHat", "crown"],
  graves: ["Statue"],
  forts: ["Plane"],
  flags: ["hedgewars"],
  voices: ["Default"],
  nameCfgs: ["crown"],
  nameDicts: ["royal", "generic"],
}
const read = (p: string): Promise<string> => Promise.resolve(files[p] ?? "")

describe("namegen", () => {
  it("names hogs from their hat's dicts, avoiding duplicates first", async () => {
    const team = newTeam("T")
    for (const h of team.hogs) h.hat = "crown"
    await createNamegen(data, read, () => 0).randomHogNames(team)
    expect(team.hogs.slice(0, 3).map((h) => h.name)).toEqual(["King", "Queen", "King"])
  })

  it("rerolls one hog name, all hats, the team name", async () => {
    const team = newTeam("T")
    team.hogs.forEach((h, i) => {
      if (i === 1) h.hat = "crown"
    })
    const gen = createNamegen(data, read, () => 0)
    await gen.randomHogNameAt(team, 1)
    expect(team.hogs[1]?.name).toBe("King")
    gen.randomTeamHats(team)
    expect(team.hogs.slice(0, 2).map((h) => h.hat)).toEqual(["NoHat", "crown"])
    await gen.randomTeamName(team)
    expect(team.name).toBe("Royals")
  })

  it("falls back to the generic dict without a hat cfg", async () => {
    const team = newTeam("T")
    await createNamegen(data, read, () => 0).randomHogNames(team)
    expect(team.hogs[0]?.name).toBe("Spiky")
  })

  it("random everything: themed hats get the themed team name", async () => {
    const team = newTeam("T")
    // kind 0 (Royals/crown), then hat mode r = 0 (themed)
    await createNamegen(data, read, () => 0).randomEverything(team)
    expect(team.name).toBe("Royals")
    expect(team.hogs.every((h) => h.hat === "crown" && h.name !== "")).toBe(true)
  })
})

it("rolls no translated copies of the default voice", () => {
  expect(rollableVoices(["Default", "Default_es", "Pirate"])).toEqual(["Default", "Pirate"])
})

it("picks the localized default voice when the pack exists", () => {
  const voices = ["Default", "Default_de", "Pirate"]
  expect(localizedDefaultVoice(voices, "de")).toBe("Default_de")
  expect(localizedDefaultVoice(voices, "en")).toBe("Default")
  expect(localizedDefaultVoice(["Default"], "de")).toBe("Default")
})

it("labels voices by language", () => {
  expect(["Default", "Default_de", "Default_es", "Pirate", "Default_xx-!"].map(voiceLabel)).toEqual(
    ["English", "Deutsch", "Español", "Pirate", "Default_xx-!"],
  )
})
