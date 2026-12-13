import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "vitest"
import { de } from "./de.ts"
import { detectLang, translate } from "./i18n.ts"

const sources = readdirSync("src", { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && f !== join("data", "de.ts"))
  .map((f) => readFileSync(join("src", f), "utf8"))
  .join("\n")

it("picks the stored language, else the browser's", () => {
  expect(detectLang("en", ["de-DE"])).toBe("en")
  expect(detectLang("", ["fr-FR", "de-AT", "en"])).toBe("de")
  expect(detectLang("xx", ["fr"])).toBe("en")
})

it("fills placeholders and falls back to English", () => {
  expect(translate("de", "Next: %1", ["%2"])).toBe("Als Nächstes: %2")
  expect(translate("de", "not translated %1", [3])).toBe("not translated 3")
  expect(translate("de", "constructor", [])).toBe("constructor")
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
