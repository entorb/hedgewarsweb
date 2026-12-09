// Generic `key = v1, v2, …` config reader (theme.cfg style): `;` starts a comment line,
// keys may repeat (e.g. several `object =` lines), so entries keep file order.
export type CfgEntry = readonly [key: string, values: string[]]

export function parseCfg(text: string): CfgEntry[] {
  const out: CfgEntry[] = []
  for (const raw of text.split("\n")) {
    const line = raw.trim()
    const eq = line.indexOf("=")
    if (line === "" || line.startsWith(";") || eq < 0) continue
    const value = line.slice(eq + 1).trim()
    out.push([
      line.slice(0, eq).trim().toLowerCase(),
      value === "" ? [] : value.split(",").map((v) => v.trim()),
    ])
  }
  return out
}
