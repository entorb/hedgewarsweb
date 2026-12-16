// Loads the active language's strings (one lazy chunk per language). Only main.ts imports this:
// the AI worker bundles i18n.ts too and must not get the dynamic imports.
import { type LangStrings, lang, setStrings } from "./i18n.ts"

const modules = import.meta.glob<LangStrings>("./lang/*.ts")

export async function loadLang(): Promise<void> {
  const load = modules[`./lang/${lang}.ts`]
  if (!load) return // English
  try {
    setStrings(await load())
  } catch {
    // offline and never loaded before: English
  }
}
