// Ogg Vorbis fallback, needed for old iOS/iPadOS: Safari before 18.4 cannot play .ogg (every original
// sound and music file), so Phaser skips them all and the game is silent. There the bytes are loaded
// as binary and decoded with a WASM Vorbis decoder (loaded only on those devices).
import type { OggVorbisDecodedAudio, OggVorbisDecoder } from "@wasm-audio-decoders/ogg-vorbis"
import type { Scene, Sound } from "phaser"

let decoder: Promise<OggVorbisDecoder> | undefined
let chain: Promise<unknown> = Promise.resolve()
const pending = new Set<string>() // urls loading or decoding: a second request only waits

async function decodeNow(bytes: Uint8Array): Promise<OggVorbisDecodedAudio> {
  decoder ??= import("@wasm-audio-decoders/ogg-vorbis")
    .then(async ({ OggVorbisDecoder: D }) => {
      const d = new D()
      await d.ready
      return d
    })
    .catch((e: unknown) => {
      decoder = undefined // a failed init is retried by the next request
      throw e
    })
  const d = await decoder
  const out = await d.decodeFile(bytes)
  await d.reset()
  return out
}

// one decoder instance decodes one file at a time
export function decodeOgg(bytes: Uint8Array): Promise<OggVorbisDecodedAudio> {
  const p = chain.then(() => decodeNow(bytes))
  chain = p.catch(() => undefined)
  return p
}

function toBuffer(ctx: BaseAudioContext, a: OggVorbisDecodedAudio): AudioBuffer {
  const buf = ctx.createBuffer(a.channelData.length, a.samplesDecoded, a.sampleRate)
  for (const [i, c] of a.channelData.entries()) buf.copyToChannel(c as Float32Array<ArrayBuffer>, i) // never shared memory
  return buf
}

// the cached bytes would make a later load.binary of the same key a no-op that never completes
function settle(scene: Scene, url: string): void {
  pending.delete(url)
  scene.cache.binary.remove(url)
}

// scene.load.audio(url, url) with the fallback: emits the same `filecomplete-audio-<url>` event, a
// missing file the same `loaderror` (binary file with key url)
export function loadAudio(scene: Scene, url: string): void {
  const ctx = (scene.sound as Partial<Sound.WebAudioSoundManager>).context
  if (scene.sys.game.device.audio.ogg || !ctx) {
    scene.load.audio(url, url)
    return
  }
  if (pending.has(url)) return
  pending.add(url)
  // loader shutdown drops its listeners without settling them: the next game loads again
  scene.events.once("shutdown", () => pending.delete(url))
  scene.load.once(
    `filecomplete-binary-${url}`,
    (_key: string, _type: string, data: ArrayBuffer) => {
      decodeOgg(new Uint8Array(data))
        .then((a) => toBuffer(ctx, a))
        .then(
          (buf) => {
            settle(scene, url)
            scene.cache.audio.add(url, buf)
            scene.load.emit(`filecomplete-audio-${url}`, url, "audio", buf)
          },
          // decoder init, decode or buffer allocation failed: same signal as a missing file
          () => {
            settle(scene, url)
            scene.load.emit("loaderror", { key: url })
          },
        )
    },
  )
  const onError = (file: { key: string }): void => {
    if (file.key !== url) return
    pending.delete(url)
    scene.load.off("loaderror", onError)
  }
  scene.load.on("loaderror", onError)
  scene.load.once(`filecomplete-binary-${url}`, () => scene.load.off("loaderror", onError))
  scene.load.binary(url, url)
}
