import { describe, expect, it } from "vitest"
import { createNamegen, newTeam } from "./teams.ts"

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
