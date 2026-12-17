#!/usr/bin/env bash
# Build + run the Free Pascal golden harness (tmp/golden/golden.pas) against original 1.0.3 units.
# Writes tmp/golden/golden.json, landgolden.json, collgolden.json, objgolden.json; copy them to src/engine/__tests__/fixtures/ when they change.
# FPC 3.2.2 user-local in tmp/fpc/inst (from fpc-3.2.2.<arch>-linux.tar: base + units-rtl*).
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
fpc=$root/tmp/fpc/inst/lib/fpc/3.2.2
arch=$(uname -m)
[[ "$arch" = arm64 ]] && arch=aarch64
ppc=$fpc/ppca64
[[ "$arch" = x86_64 ]] && ppc=$fpc/ppcx64
g=$root/tmp/golden

# Reference engine (replay oracle): `scripts/golden_build.sh hwengine` builds original 1.0.3 hwengine headless
# (--stats-only: no SDL video/GL/TTF calls) from a copy in tmp/hwengine/src + patches tmp/hwengine/*.patch.
# Libs in tmp/hwengine/lib: system libSDL2/libGL/libpng symlinks; physfs 3.2.0, SDL2_image 2.8.2 (stb PNG) and
# SDL2 2.32.10 headers downloaded to tmp/hwengine/ext; lua 5.1 + physlayer from original/misc; TTF/mixer/net = return-0 stubs.
# Run a demo: see tmp/hwengine/README.txt scripts/golden_build.sh hwengine-run <demo.hwd>.
if [[ "${1:-}" = hwengine-run ]]; then # <demo.hwd>: DIGEST lines only
  H=$root/tmp/hwengine
  mkdir -p "$H/user"
  LD_LIBRARY_PATH="$H/lib" "$H/out/hwengine" --prefix "$root/original/share/hedgewars/Data" --user-prefix "$H/user" \
    --stats-only "$2" 2>/dev/null | grep '^DIGEST'
  exit
fi
if [[ "${1:-}" = hwengine ]]; then
  H=$root/tmp/hwengine E=$root/tmp/hwengine/ext
  # FPC opengl package (GL unit): tar xzf units-opengl.<arch>-linux.tar.gz (inside binary.<arch>-linux.tar) -C tmp/fpc/inst
  mkdir -p "$H/lib" "$H/out" "$H/obj"
  rm -rf "$H/src"
  cp -r "$root/original/hedgewars" "$H/src"
  for p in "$H"/*.patch; do [[ -e "$p" ]] && patch -s -d "$H/src" -p1 <"$p"; done
  # shellcheck disable=SC2016 # literal ${...} placeholders of config.inc.in
  sed -e 's/${HEDGEWARS_PROTO_VER}/59/;s/${HEDGEWARS_VERSION}/1.0.3/;s/${HEDGEWARS_REVISION}//;s/${HEDGEWARS_HASH}//' \
    -e "s|\${HEDGEWARS_FULL_DATADIR}/Data|$root/original/share/hedgewars/Data|;s/\${FONTS_DIRS_ARRAY}/array of PChar = ();/" \
    "$H/src/config.inc.in" >"$H/src/config.inc"
  sys=/usr/lib/$arch-linux-gnu
  ln -sf "$sys/libSDL2-2.0.so.0" "$H/lib/libSDL2.so"
  ln -sf "$sys/libGL.so.1" "$H/lib/libGL.so"
  ln -sf "$sys/libpng16.so.16" "$H/lib/libpng.so"
  SI="-I$E/SDL/include"
  [[ -f "$H/lib/libphysfs.so" ]] || gcc -shared -fPIC -O1 -w -o "$H/lib/libphysfs.so" "$E"/physfs/src/physfs*.c -lpthread
  lua=()
  for f in "$root"/original/misc/liblua/*.c; do [[ $f == */lua.c || $f == */luac.c ]] || lua+=("$f"); done
  [[ -f "$H/lib/liblua.so" ]] || gcc -shared -fPIC -O1 -w -DLUA_USE_POSIX -o "$H/lib/liblua.so" "${lua[@]}" -lm
  [[ -f "$H/lib/libphyslayer.so" ]] || gcc -shared -fPIC -O1 -w "$SI" -I"$E/physfs/src" -I"$root/original/misc/liblua" \
    -o "$H/lib/libphyslayer.so" "$root"/original/misc/libphyslayer/*.c -L"$H/lib" -lphysfs -lSDL2 -llua
  [[ -f "$H/lib/libSDL2_image.so" ]] || gcc -shared -fPIC -O1 -w "$SI" -include stdlib.h -DLOAD_PNG -DUSE_STBIMAGE -DLOAD_BMP -I"$E/SDL_image/include" -I"$E/SDL_image/include/SDL2" \
    -o "$H/lib/libSDL2_image.so" "$E"/SDL_image/src/IMG*.c -L"$H/lib" -lSDL2 -lm
  # TTF/mixer/net: every SDLh external of that lib as a C function returning 0 (stats-only still calls e.g. TTF_SizeUTF8)
  for lib in TTF Mixer Net; do
    awk -v L="SDL_${lib}LibName" 'index($0, L) && match($0, /(function|procedure) +[A-Za-z0-9_]+/) {
      split(substr($0, RSTART, RLENGTH), w, / +/); print "long " w[2] "(void) { return 0; }" }' "$H/src/SDLh.pas" |
      sort -u >"$H/obj/stub$lib.c"
  done
  gcc -shared -fPIC -o "$H/lib/libSDL2_ttf.so" "$H/obj/stubTTF.c"
  gcc -shared -fPIC -o "$H/lib/libSDL2_mixer.so" "$H/obj/stubMixer.c"
  # FPC 3.2.2 crt passes __libc_csu_init/fini, gone since glibc 2.34 (which runs init arrays itself)
  echo 'void __libc_csu_init(void) {} void __libc_csu_fini(void) {}' >>"$H/obj/stubNet.c"
  gcc -shared -fPIC -o "$H/lib/libSDL2_net.so" "$H/obj/stubNet.c"
  "$ppc" -n -O1 -gl -Sg -Fu"$fpc/units/$arch-linux/*" -Fl"$H/lib" -Fu"$H/src" -Fi"$H/src" -FU"$H/obj" -FE"$H/out" \
    "$H/src/hwengine.pas" | grep -v "^Note\|Hint\|Warning" | tail -8
  exit
fi
mkdir -p "$g/src" "$g/out"
for u in uFloat uSinTable uRandom; do cp "$root/original/hedgewars/$u.pas" "$g/src/"; done
cp "$root/original/hedgewars/options.inc" "$g/src/"
"$ppc" -n -O1 -Fu"$fpc/units/$arch-linux/rtl" -Fu"$fpc/units/$arch-linux/rtl-objpas" \
  -Fu"$g/src" -Fi"$g/src" -FU"$g/out" -FE"$g/out" "$g/golden.pas" | tail -5
"$g/out/golden" >"$g/golden.json"
node -e "JSON.parse(require('fs').readFileSync('$g/golden.json','utf8'))"
echo "ok: $g/golden.json"

# Land harness (tmp/golden/land/landgolden.pas): real land-gen units + stubs (uDebug, uPhysFSLayer,
# uLandGraphics = DrawLine only) in tmp/golden/land/stub; links empty stub .so files.
L=$g/land
mkdir -p "$L/src" "$L/out" "$L/lib"
for u in uFloat uSinTable uRandom uConsts uTypes uVariables uUtils SDLh uLandTemplates \
  uLandOutline uLandGenTemplateBased uLandGenMaze uLandGenPerlin uLandUtils uCollisions uLandObjects; do
  cp "$root/original/hedgewars/$u.pas" "$L/src/"
done
cp "$root/original/hedgewars/"*.inc "$L/src/"
# empty .so per external lib SDLh/GL name: the land code calls none of them, ld only needs the -l targets
as -o "$L/lib/empty.o" /dev/null
# uCollisions.CheckGearsUnderSprite (not called) references SDL surface locks: no-op symbols in libSDL2
printf '.text\n.globl SDL_LockSurface\nSDL_LockSurface: ret\n.globl SDL_UnlockSurface\nSDL_UnlockSurface: ret\n.globl SDL_FreeSurface\nSDL_FreeSurface: ret\n' | as -o "$L/lib/sdl.o" -
ld -shared -o "$L/lib/libSDL2.so" "$L/lib/sdl.o"
for lib in SDL2_ttf SDL2_mixer SDL2_image SDL2_net GL; do
  ld -shared -o "$L/lib/lib$lib.so" "$L/lib/empty.o"
done
"$ppc" -n -O1 -Fu"$fpc/units/$arch-linux/*" -Fl"$L/lib" \
  -Fu"$L/stub" -Fi"$L/stub" -Fu"$L/src" -Fi"$L/src" -FU"$L/out" -FE"$L/out" "$L/landgolden.pas" | tail -8
LD_LIBRARY_PATH="$L/lib" "$L/out/landgolden" >"$g/landgolden.json"
node -e "JSON.parse(require('fs').readFileSync('$g/landgolden.json','utf8'))"
echo "ok: $g/landgolden.json"

# Collision harness (tmp/golden/land/collgolden.pas): same units + uCollisions, stub uLandTexture,
# ChangeRoundInLand path in stub uLandGraphics.
"$ppc" -n -O1 -Fu"$fpc/units/$arch-linux/*" -Fl"$L/lib" \
  -Fu"$L/stub" -Fi"$L/stub" -Fu"$L/src" -Fi"$L/src" -FU"$L/out" -FE"$L/out" "$L/collgolden.pas" | tail -8
LD_LIBRARY_PATH="$L/lib" "$L/out/collgolden" >"$g/collgolden.json"
node -e "JSON.parse(require('fs').readFileSync('$g/collgolden.json','utf8'))"
echo "ok: $g/collgolden.json"

# Objects harness (tmp/golden/land/objgolden.pas): real uLandObjects + stubs uStore (LoadDataImage reads raw RGBA
# from png2rgba.ts), uPhysFSLayer (real theme.cfg reads), uRenderUtils (copyToXY), uConsole, uSound.
# One process per game: ReadThemeInfo never resets anchor/overlay counts, placement decrements Maxcnt in place.
node "$L/png2rgba.ts" Nature Beach Cave
"$ppc" -n -O1 -Fu"$fpc/units/$arch-linux/*" -Fl"$L/lib" \
  -Fu"$L/stub" -Fi"$L/stub" -Fu"$L/src" -Fi"$L/src" -FU"$L/out" -FE"$L/out" "$L/objgolden.pas" | tail -8
{
  echo '['
  for t in Nature Beach Cave; do for gi in 0 1 2; do for si in 0 1; do
    LD_LIBRARY_PATH="$L/lib" "$L/out/objgolden" "$root/original/share/hedgewars/Data" "$L/img" $t $gi $si
  done; done; done | paste -sd, -
  echo ']'
} >"$g/objgolden.json"
node -e "JSON.parse(require('fs').readFileSync('$g/objgolden.json','utf8'))"
echo "ok: $g/objgolden.json"
