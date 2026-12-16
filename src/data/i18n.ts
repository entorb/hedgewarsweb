// UI and engine caption strings: the English text is the key, lang/<code>.ts holds the other
// languages (main.ts loads the active one before the app starts). Changing the language reloads.

export const LANGUAGES = [
  ["cs", "Čeština"],
  ["da", "Dansk"],
  ["de", "Deutsch"],
  ["el", "Ελληνικά"],
  ["en", "English"],
  ["es", "Español"],
  ["fi", "Suomi"],
  ["fr", "Français"],
  ["gd", "Gàidhlig"],
  ["hu", "Magyar"],
  ["it", "Italiano"],
  ["ja", "日本語"],
  ["lt", "Lietuvių"],
  ["nl", "Nederlands"],
  ["pl", "Polski"],
  ["pt_BR", "Português (Brasil)"],
  ["pt_PT", "Português (Portugal)"],
  ["ro", "Română"],
  ["ru", "Русский"],
  ["sk", "Slovenčina"],
  ["sv", "Svenska"],
  ["tr", "Türkçe"],
  ["uk", "Українська"],
  ["zh_TW", "繁體中文"],
] as const
export type Lang = (typeof LANGUAGES)[number][0]

// what lang/<code>.ts exports; English has no module
export interface LangStrings {
  ui: Readonly<Record<string, string>>
  tips: readonly string[] // index-aligned with tips.ts, "" = English
  names: { adjectives: readonly string[]; animals: readonly string[] }
}

const KEY = "hw-lang"
const isLang = (v: string): v is Lang => LANGUAGES.some(([l]) => l === v)

// BCP 47 tag ("pt-BR", "zh-Hant-TW", "de-AT") → supported language; simplified Chinese has
// no usable translation in the original, so it gets English
function matchLang(tag: string): Lang | undefined {
  const t = tag.toLowerCase().replaceAll("-", "_")
  const exact = LANGUAGES.find(([c]) => c.toLowerCase() === t)
  if (exact) return exact[0]
  if (t.startsWith("zh")) return /_(?:tw|hk|mo|hant)/u.test(t) ? "zh_TW" : undefined
  const [base, ...rest] = t.split("_")
  if (base === "pt") return rest.includes("pt") ? "pt_PT" : "pt_BR"
  return LANGUAGES.find(([c]) => c === base)?.[0]
}

// stored choice, else the first supported browser language, else English
export function detectLang(stored: string, preferred: readonly string[]): Lang {
  if (isLang(stored)) return stored
  for (const p of preferred) {
    const l = matchLang(p)
    if (l) return l
  }
  return "en"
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

const EMPTY: LangStrings = { ui: {}, tips: [], names: { adjectives: [], animals: [] } }
export const strings = { current: EMPTY }
export const setStrings = (s: LangStrings): void => {
  strings.current = s
}

// "%1", "%2" … are replaced by args; unknown keys stay English
export const translate = (
  ui: Readonly<Record<string, string>>,
  en: string,
  args: readonly (string | number)[],
): string =>
  ((Object.hasOwn(ui, en) ? ui[en] : "") || en).replace(/%(\d)/gu, (m, n) =>
    String(args[Number(n) - 1] ?? m),
  )

export const i18n = (en: string, ...args: (string | number)[]): string =>
  translate(strings.current.ui, en, args)

// engine Msg (engine/events.ts): key + args, translated at display time
export const formatMsg = (m: { key: string; args: readonly (string | number)[] }): string =>
  i18n(m.key, ...m.args)
