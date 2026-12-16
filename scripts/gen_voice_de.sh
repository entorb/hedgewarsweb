#!/usr/bin/env bash
# Generates the German voice pack assets/Data/Sounds/voices/Default_de with Piper TTS
# (Thorsten emotional voice, CC0): one emotion per line, pitched up with vibrato for a comic hog.
# Grunts (Ooff, Ow, Jump, Laugh, Firepunch, Hmm, Poison*) are left out: the game falls back to Default.
# Setup once:
#   uv venv tmp/piper/venv && VIRTUAL_ENV=tmp/piper/venv uv pip install piper-tts
#   V=https://huggingface.co/rhasspy/piper-voices/resolve/main/de/de_DE/thorsten_emotional/medium
#   curl -L -o tmp/piper/de_DE-thorsten_emotional-medium.onnx $V/de_DE-thorsten_emotional-medium.onnx
#   curl -L -o tmp/piper/de_DE-thorsten_emotional-medium.onnx.json $V/de_DE-thorsten_emotional-medium.onnx.json
# Usage: scripts/gen_voice_de.sh [File ...]   env PITCH (default 1.55), LUFS (default -12), JOBS (default nproc)
# Takes are cached in tmp/voice_de/<File>-<hash>.wav: delete one to re-roll that line.
set -euo pipefail
cd "$(dirname "$0")/.."

PIPER=tmp/piper/venv/bin/piper
MODEL=tmp/piper/de_DE-thorsten_emotional-medium.onnx
OUT=assets/Data/Sounds/voices/Default_de
PITCH=${PITCH:-1.55}
LUFS=${LUFS:--12}
JOBS=${JOBS:-$(nproc)}
# speaker_id_map of the model
declare -A SPEAKER=([amused]=0 [angry]=1 [disgusted]=2 [drunk]=3 [neutral]=4 [sleepy]=5 [surprised]=6 [whisper]=7)

VOICE_LINES='
Amazing|amused|Wahnsinn!
Boring|sleepy|Laaangweilig!
Brilliant|amused|Genial!
Bugger|angry|Kackmist!
Bungee|amused|Bungeee!
Byebye|amused|Tschüssiii!
Comeonthen|angry|Na komm doch!
Coward|disgusted|Feigling!
Cutitout|angry|Hör auf damit!
Drat|angry|Verflixt!
Enemydown|amused|Erledigt!
Excellent|amused|Ausgezeichnet!
Fire|angry|Feuer frei!
Firstblood|amused|Erster Treffer!
Flawless|amused|Ich liebe es wenn ein Plan funktioniert!
Flyaway|amused|Huuuiiiii!
Gonnagetyou|angry|Ich krieg dich!
Grenade|surprised|Granate!
Hello|amused|Hallöchen!
Hurry|surprised|Schneller, schneller!
Illgetyou|angry|Dich krieg ich!
Incoming|surprised|Achtung, Kopf runter!
Justyouwait|angry|Na warte!
Kamikaze|amused|Kamikaaaze!
Leavemealone|angry|Lass mich in Ruhe!
Melon|amused|Melone!
Missed|amused|Daneben, daneben!
Nooo|surprised|Neeein!
Nutter|drunk|Du Spinner!
Ohdear|surprised|Oh je, oh je!
Oops|surprised|Hoppla!
Ouch|angry|Autschi!
Perfect|amused|Perfekt!
Reinforcements|amused|Verstärkung!
Revenge|angry|Rache ist süss!
Runaway|surprised|Nix wie weg!
Sameteam|disgusted|Hey, gleiches Team!
Solong|amused|Bis dann!
Stupid|disgusted|Trottel!
Takecover|surprised|In Deckung!
Thisoneismine|amused|Der gehört mir!
Traitor|angry|Verräter!
Uh-oh|surprised|Oh-oh!
Victory|amused|Ein verdienter Sieg!
Watchit|angry|Pass doch auf!
Watchthis|amused|Sieh zu und lerne!
Whatthe|surprised|Was zum Geier?!
Whoopsee|surprised|Uppsii!
Yessir|amused|Jawoll!
Youllregretthat|angry|Das wirst du bereuen!
'

mkdir -p "$OUT" tmp/voice_de
# trims both ends only: stop_periods would cut at the first pause inside a line;
# start_silence keeps 60 ms before the onset so soft consonants (H, F, S) are not clipped
TRIM="silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06"
PIPER_ARGS="--length-scale 0.85 --noise-scale 0.9 --noise-w 1.2"
gen() {
  local file=$1 mood=$2 text=$3 pitch tempo raw
  # fixed per-line pitch offset in -0.05..+0.05 so lines don't all sound alike (stable across reruns)
  pitch=$(awk -v h="$(printf %s "$file" | cksum | cut -d' ' -f1)" "BEGIN { printf \"%.3f\", $PITCH + (h % 11 - 5) / 100 }")
  # pitch-up shortens the clip: stretch back a bit so lines stay snappy but understandable
  tempo=$(awk "BEGIN { printf \"%.3f\", 1.15 / $pitch }")
  # piper's noise is unseeded: cache the take per input so reruns give identical files (delete it to re-roll)
  raw="tmp/voice_de/$file-$(printf '%s|%s|%s' "$mood" "$text" "$PIPER_ARGS" | cksum | cut -d' ' -f1).wav"
  if [[ ! -f $raw ]]; then
    # shellcheck disable=SC2086 # word splitting of PIPER_ARGS is intended
    echo "$text" | "$PIPER" -m "$MODEL" -s "${SPEAKER[$mood]}" $PIPER_ARGS -f "$raw" 2>/dev/null
  fi
  # bitexact: fixed Ogg stream serial and no encoder version tag
  ffmpeg -nostdin -v error -y -fflags +bitexact -i "$raw" \
    -af "asetrate=22050*$pitch,aresample=44100,atempo=$tempo,$TRIM,areverse,$TRIM,areverse,vibrato=f=6:d=0.15,loudnorm=I=$LUFS:TP=-1" \
    -ar 44100 -c:a libvorbis -q:a 4 -fflags +bitexact "$OUT/$file.ogg"
  echo "$file ($mood, $pitch): $text"
}
while IFS="|" read -r file mood text <&3; do
  if [[ -z $file ]]; then
    continue
  fi
  if [[ -z $mood || -z ${SPEAKER[$mood]+x} ]]; then
    echo "bad line: $file|$mood|$text" >&2
    exit 1
  fi
  if [[ $# -gt 0 && " $* " != *" $file "* ]]; then
    continue
  fi
  while (($(jobs -rp | wc -l) >= JOBS)); do
    wait -n # a failed job's status trips set -e
  done
  gen "$file" "$mood" "$text" &
done 3<<<"$VOICE_LINES"
while (($(jobs -rp | wc -l) > 0)); do
  wait -n
done
