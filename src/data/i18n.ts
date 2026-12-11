// Menu and web-only strings: the English text is the key. Engine strings the original localizes
// come from Locale/<lang>.txt (locale.ts). Changing the language reloads the page.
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

export function setLang(value: string): void {
  try {
    globalThis.localStorage.setItem(KEY, value)
  } catch {
    return // storage blocked: a reload would lose the choice
  }
  globalThis.location.reload()
}

// "%1", "%2" … are replaced by args; unknown keys stay English
export const translate = (to: Lang, en: string, args: readonly (string | number)[]): string =>
  ((to === "de" ? de[en] : undefined) ?? en).replace(/%(\d)/gu, (m, n) =>
    String(args[Number(n) - 1] ?? m),
  )

export const i18n = (en: string, ...args: (string | number)[]): string => translate(lang, en, args)
