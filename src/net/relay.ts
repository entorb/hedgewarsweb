// Engine ↔ server message relay (game.cpp HWGame::ParseMessage + flushNetBuffer, newnetclient.cpp
// SendNet / EM): engine messages are framed latin1 strings `[len][letter…][BE16 ticks]`.

/** HWGame::ParseMessage: letters the frontend handles itself (default branch = relayed) */
const frontendOnly = new Set("?CEiQqmHsbVvW~")

/** one frame's engine output → one EM payload (base64 of the concatenated buffer, as Qt), null = nothing */
export function emPayload(msgs: readonly string[]): string | null {
  const buf = msgs.filter((m) => !frontendOnly.has(m[1] ?? "")).join("")
  return buf ? btoa(buf) : null
}

/** game.cpp 'q': the engine finished the round (HWForm gsFinished → ROUNDFINISHED) */
export const hasFinished = (msgs: readonly string[]): boolean => msgs.some((m) => m[1] === "q")

/** EM fields → engine bytes (latin1); a broken field is dropped like QByteArray::fromBase64 garbage */
export function emDecode(fields: readonly string[]): string {
  let out = ""
  for (const f of fields) {
    try {
      out += atob(f)
    } catch {
      // ignore: the engine's IPC parser cannot use a partial field either
    }
  }
  return out
}
