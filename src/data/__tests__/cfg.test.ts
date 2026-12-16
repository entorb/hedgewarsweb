import { readdirSync, readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { parseCfg } from "../cfg.ts"

describe("parseCfg", () => {
  it("parses repeated keys, comments, CRLF and empty values", () => {
    const text = "Sky = 1, 2,3\r\n; note\n\nobject = a, 1\nobject = b\nmusic =\nnoequals\n"
    expect(parseCfg(text)).toEqual([
      ["sky", ["1", "2", "3"]],
      ["object", ["a", "1"]],
      ["object", ["b"]],
      ["music", []],
    ])
  })

  it("reads every bundled theme.cfg with a sky entry", () => {
    const dir = "original/share/hedgewars/Data/Themes"
    for (const theme of readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory())) {
      const cfg = parseCfg(readFileSync(`${dir}/${theme.name}/theme.cfg`, "utf8"))
      expect(
        cfg.some(([k]) => k === "sky"),
        theme.name,
      ).toBe(true)
    }
  })
})
