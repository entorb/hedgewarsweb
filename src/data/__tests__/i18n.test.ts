import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "vitest"
import { detectLang, type LangStrings, translate } from "../i18n.ts"
import { ui as de } from "../lang/de.ts"
import { tips } from "../tips.ts"

const sources = readdirSync("src", { recursive: true, encoding: "utf8" })
  .filter(
    (f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !f.startsWith(join("data", "lang")),
  )
  .map((f) => readFileSync(join("src", f), "utf8"))
  .join("\n")

it("picks the stored language, else the browser's", () => {
  expect(detectLang("en", ["de-DE"])).toBe("en")
  expect(detectLang("", ["xx-FR", "de-AT", "en"])).toBe("de")
  expect(detectLang("xx", ["xx"])).toBe("en")
  expect(detectLang("", ["pt-PT"])).toBe("pt_PT")
  expect(detectLang("", ["pt"])).toBe("pt_BR")
  expect(detectLang("", ["zh-Hant-HK"])).toBe("zh_TW")
  expect(detectLang("", ["zh-CN", "ko", "ja-JP"])).toBe("ja")
  expect(detectLang("", ["fr-CA"])).toBe("fr")
  expect(detectLang("", ["fil-PH", "en-US"])).toBe("en")
  expect(detectLang("", ["fi-FI"])).toBe("fi")
  expect(detectLang("", ["pt-Latn-PT"])).toBe("pt_PT")
})

it("fills placeholders and falls back to English", () => {
  expect(translate(de, "Next: %1", ["%2"])).toBe("Als Nächstes: %2")
  expect(translate(de, "not translated %1", [3])).toBe("not translated 3")
  expect(translate(de, "constructor", [])).toBe("constructor")
})

it("has a German text for every i18n literal", () => {
  // biome writes single quotes when the text holds double quotes
  const used = [...sources.matchAll(/i18n\(\s*("(?:[^"\\]|\\.)*"|'[^'\\]*')/gu)].map((m) => {
    const lit = m[1] as string
    return lit.startsWith("'") ? lit.slice(1, -1) : (JSON.parse(lit) as string)
  })
  expect(used.filter((k) => !Object.hasOwn(de, k))).toEqual([])
})

it("has no entry whose English text left the sources", () => {
  expect(
    Object.keys(de).filter(
      (k) => !(sources.includes(JSON.stringify(k)) || sources.includes(`'${k}'`)),
    ),
  ).toEqual([])
})

const langs = import.meta.glob<LangStrings>("../lang/*.ts", { eager: true })
const placeholders = (s: string): string =>
  [...s.matchAll(/%\d/gu)]
    .map(String)
    .sort((a, b) => a.localeCompare(b))
    .join()

it("keeps keys, placeholders, tips and team names in every language", () => {
  for (const [file, { ui, tips: t, names }] of Object.entries(langs)) {
    const bad = Object.entries(ui).filter(
      ([k, v]) => !(Object.hasOwn(de, k) && v) || placeholders(k) !== placeholders(v),
    )
    expect(bad, file).toEqual([])
    expect(t, file).toHaveLength(tips.length)
    expect(names.adjectives.length * names.animals.length, file).toBeGreaterThan(100)
  }
})
