export const DEFAULT_SERVER = "wss://entorb.net/be/hedgewars"

/** `?server=<url>` overrides the default game server (tests, private servers) */
export function serverUrl(search: string): string {
  const v = new URLSearchParams(search).get("server")
  return v && /^wss?:\/\//u.test(v) ? v : DEFAULT_SERVER
}
