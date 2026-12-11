// UI and engine caption strings: the English text is the key, de.ts holds the German text (captions
// copied once from the original's Locale/de.txt, then edited freely). Changing the language reloads.
import { de } from "./de.ts"

export const LANGUAGES = [
  ["en", "English"],
  ["de", "Deutsch"],
] as const
export type Lang = (typeof LANGUAGES)[number][0]

const KEY = "hw-lang"
const isLang = (v: string): v is Lang => LANGUAGES.some(([l]) => l === v)

// stored choice, else the first supported browser language, else English
export function detectLang(stored: string, preferred: readonly string[]): Lang {
  if (isLang(stored)) return stored
  return preferred.map((p) => p.slice(0, 2).toLowerCase()).find(isLang) ?? "en"
}

// localStorage, not IndexedDB: needed synchronously, before module-level tables are built
function storedLang(): string {
  try {
    return globalThis.document ? (localStorage.getItem(KEY) ?? "") : ""
  } catch {
    return "" // storage blocked: follow the browser
  }
}

// no document (tests, worker): English, whatever the machine's locale is
export const lang = detectLang(storedLang(), globalThis.document ? navigator.languages : [])

// false when storage is blocked: a reload would lose the choice
export function setLang(value: string): boolean {
  try {
    globalThis.localStorage.setItem(KEY, value)
  } catch {
    return false
  }
  globalThis.location.reload()
  return true
}

// "%1", "%2" … are replaced by args; unknown keys stay English
export const translate = (to: Lang, en: string, args: readonly (string | number)[]): string =>
  ((to === "de" && Object.hasOwn(de, en) ? de[en] : "") || en).replace(/%(\d)/gu, (m, n) =>
    String(args[Number(n) - 1] ?? m),
  )

export const i18n = (en: string, ...args: (string | number)[]): string => translate(lang, en, args)
