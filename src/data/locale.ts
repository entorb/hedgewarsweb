// Locale/*.txt (uLocale.pas LoadLocale): "NN:MM=text" lines, NN = section (00 ammo names,
// 01 messages, 03 ammo captions, 04 ammo descriptions …), MM = id in that section; "|" = line break.
// Section 02 has several event strings per id: parseLocale keeps the last, parseEventStrings all.
import { lang } from "./i18n.ts"

const key = (section: number, id: number): number => section * 1000 + id

export function parseLocale(text: string): Map<number, string> {
  const out = new Map<number, string>()
  for (const raw of text.split("\n")) {
    const s = raw.endsWith("\r") ? raw.slice(0, -1) : raw
    if (s[2] !== ":" || s[5] !== "=") continue // comments (";") and malformed lines
    const a = Number(s.slice(0, 2))
    const b = Number(s.slice(3, 5))
    if (Number.isInteger(a) && Number.isInteger(b)) out.set(key(a, b), s.slice(6))
  }
  return out
}

// uLocale.pas trevt: section 02 variants per TEventId, in file order
export function parseEventStrings(text: string): string[][] {
  const out: string[][] = []
  for (const raw of text.split("\n")) {
    if (!raw.startsWith("02:") || raw[5] !== "=") continue
    const b = Number(raw.slice(3, 5))
    if (!Number.isInteger(b)) continue
    out[b] ??= []
    out[b].push((raw.endsWith("\r") ? raw.slice(0, -1) : raw).slice(6))
  }
  return out
}

const state = { strings: new Map<number, string>() }

export const setLocale = (strings: Map<number, string>): void => {
  state.strings = strings
}

// "" when missing (uLocale.pas leaves untranslated entries empty)
export const tr = (section: number, id: number): string => state.strings.get(key(section, id)) ?? ""

// hwengine loads en.txt, then the chosen language over it: missing lines stay English, and an
// event id's variants are replaced as a whole once the language has one (uLocale.pas first[])
export function mergeEventStrings(en: readonly string[][], local: readonly string[][]): string[][] {
  return en.map((list, id) => (local[id]?.length ? (local[id] ?? list) : list))
}

// missing (offline, never cached) → "", i.e. English only
// url: fixed path + whitelisted lang (detectLang), no user input
const fetchText = (url: string): Promise<string> =>
  fetch(url) // NOSONAR
    .then((r) => (r.ok ? r.text() : ""))
    .catch(() => "")

let loading: Promise<readonly [string, string]> | undefined

// en.txt + the chosen language, fetched once and applied to tr(); returns both texts (event strings)
export function loadLocale(): Promise<readonly [string, string]> {
  loading ??= Promise.all([
    fetchText("data/Locale/en.txt"),
    lang === "en" ? "" : fetchText(`data/Locale/${lang}.txt`),
  ]).then((texts) => {
    setLocale(new Map([...parseLocale(texts[0]), ...parseLocale(texts[1])]))
    return texts
  })
  return loading
}
