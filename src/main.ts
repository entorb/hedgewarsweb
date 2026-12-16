// Entry: the language's strings must be in place before any module builds its tables.
import { loadLang } from "./data/langLoad.ts"

await loadLang()
await import("./app.ts")
