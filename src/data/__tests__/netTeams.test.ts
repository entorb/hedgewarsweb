import { describe, expect, it } from "vitest"
import { engineConfig } from "../gameConfig.ts"
import { md5 } from "../md5.ts"
import { fromCfg } from "../netConfig.ts"
import { netGameSetup, parseTeamAdd, teamInfo } from "../netTeams.ts"
import { newTeam } from "../teams.ts"

describe("md5", () => {
  it("matches RFC 1321 vectors and hashes UTF-8", () => {
    expect(md5("")).toBe("d41d8cd98f00b204e9800998ecf8427e")
    expect(md5("abc")).toBe("900150983cd24fb0d6963f7d28e17f72")
    expect(
      md5("12345678901234567890123456789012345678901234567890123456789012345678901234567890"),
    ).toBe("57edf4a22be3c955ac49da2e2107b67a")
    expect(md5("ä")).toBe("8419b71c87a225a2c70b50486fbee545")
  })
})

const addFields = (name: string, owner: string): string[] => [
  name,
  "Bone",
  "Castle",
  "Default",
  "cm_hurrah",
  owner,
  "2",
  ...Array.from({ length: 8 }, (_, i) => [`h${i}`, i === 0 ? "" : "NoHat"]).flat(),
]

describe("netTeams", () => {
  it("parses the server's ADD_TEAM (owner field, empty hat → NoHat)", () => {
    const t = parseTeamAdd(addFields("Reds", "bob"))
    expect(t?.owner).toBe("bob")
    expect(t?.team).toMatchObject({ name: "Reds", grave: "Bone", fort: "Castle", difficulty: 2 })
    expect(t?.team.hogs[0]).toEqual({ name: "h0", hat: "NoHat" })
    expect(parseTeamAdd(addFields("Reds", "bob").slice(1))).toBeNull()
  })

  it("sends ADD_TEAM fields of our team", () => {
    const info = teamInfo(newTeam("Blue"), 3)
    expect(info).toMatchObject({ name: "Blue", color: 3, voicePack: "Default" })
    expect(info.hedgehogs).toHaveLength(8)
  })

  it("builds the net engine config: TN, owner hash, erdriven only for remote teams", () => {
    const own = { team: newTeam("Mine"), owner: "alice", color: 1, hogCount: 2 }
    const other = parseTeamAdd(addFields("Theirs", "bob"))
    if (!other) {
      throw new Error("parse")
    }
    const setup = netGameSetup(fromCfg(new Map()).setup, [own, other], "alice")
    expect(setup.teams.map((t) => t.remote)).toEqual([false, true])
    const cfg = engineConfig(setup)
    expect(cfg[0]).toBe("TN")
    const at = cfg.indexOf(
      `eaddteam ${md5("bob")} ${cfg.find((l) => l.endsWith(" Theirs"))?.split(" ")[2]} Theirs`,
    )
    expect(cfg.slice(at + 1, at + 2)).toEqual(["erdriven"])
    expect(cfg).toContain("eowner alice")
    expect(cfg.filter((l) => l === "erdriven")).toHaveLength(1)
    expect(cfg.filter((l) => l.startsWith("eaddhh"))).toHaveLength(2 + 4)
  })
})
