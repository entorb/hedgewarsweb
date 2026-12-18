import { cpSync, createReadStream, existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import type { IncomingMessage, ServerResponse } from "node:http"
import { extname, join, normalize, relative, resolve } from "node:path"
import process from "node:process"
import { defineConfig, type Plugin } from "vite"
import { VitePWA } from "vite-plugin-pwa"

// Original assets are never committed: served from original/ in dev, copied into dist/data on build.
const DATA_DIR = "original/share/hedgewars/Data"
// Own additions (e.g. voice Default_de), same layout as DATA_DIR, committed; wins over DATA_DIR.
const EXTRA_DIR = "assets/Data"
const DATA_DIRS = [EXTRA_DIR, DATA_DIR]
// Qt frontend images (QTfrontend/res) in use, served and copied as data/Frontend/<path>
const FRONTEND_DIR = "original/QTfrontend/res"
const FRONTEND_USED =
  /^(?:(?:botlevels|chat)(?:[\\/]|$)|(?:Flake|kick|hh25x25|btn\w+|icon\w+)\.png$)/u
const frontendUsed = (rel: string): boolean => FRONTEND_USED.test(rel)
// Not needed yet: Lua (Phase 11) and its translations, GL shaders, CJK font (system fonts used).
// Locale keeps the engine txt files only, without the hardly translated bg, gl, ko, zh_CN.
const DATA_EXCLUDE = [
  /^(Missions|Scripts|Shaders)([\\/]|$)/u,
  /^Locale[\\/](?![a-z]{2}(?:_[A-Z]{2})?\.txt$)/u,
  /^Locale[\\/](?:bg|gl|ko|zh_CN)\.txt$/u,
  /(wqy-zenhei\.ttc|CMakeLists\.txt)$/u,
]
const dataExcluded = (rel: string): boolean => DATA_EXCLUDE.some((r) => r.test(rel))
const MIME: Record<string, string> = {
  ".png": "image/png",
  ".ogg": "audio/ogg",
  ".ttf": "font/ttf",
  ".json": "application/json",
}

// Browsers cannot list directories: the setup UI gets its choices from this build-time index.
const DATA_INDEX = "virtual:hw-data"
const listDir = (dir: string, suffix = ""): string[] =>
  DATA_DIRS.flatMap((root) =>
    existsSync(join(root, dir)) ? readdirSync(join(root, dir), { withFileTypes: true }) : [],
  )
    .filter((e) => (suffix ? e.isFile() && e.name.endsWith(suffix) : e.isDirectory()))
    .map((e) => e.name.slice(0, e.name.length - suffix.length))
    .filter((n, i, all) => !n.endsWith("@2x") && all.indexOf(n) === i)
    .sort((a, b) => a.localeCompare(b))

// MapModel.cpp: static maps have a map.cfg (line 1 = theme) and no map.lua (missions)
function staticMaps(): { name: string; theme: string; hogs: number }[] {
  return listDir("Maps").flatMap((name) => {
    const dir = join(DATA_DIR, "Maps", name)
    if (existsSync(join(dir, "map.lua")) || !existsSync(join(dir, "map.cfg"))) return []
    const [theme = "", hogs = ""] = readFileSync(join(dir, "map.cfg"), "utf8").split("\n")
    return [{ name, theme: theme.trim(), hogs: Number.parseInt(hogs, 10) || 18 }]
  })
}

function dataIndex(): Record<string, unknown> {
  return {
    maps: staticMaps(),
    hats: listDir("Graphics/Hats", ".png"),
    graves: listDir("Graphics/Graves", ".png"),
    // QTfrontend/model: forts by their left image, bot flags "cpu*" hidden, hidden themes skipped
    forts: listDir("Forts", "L.png"),
    flags: listDir("Graphics/Flags", ".png").filter((f) => !f.startsWith("cpu")),
    voices: listDir("Sounds/voices"),
    themes: listDir("Themes").filter((t) => {
      const cfg = join(DATA_DIR, "Themes", t, "theme.cfg")
      const lines = existsSync(cfg) ? readFileSync(cfg, "utf8").split("\n") : ["hidden=true"]
      return !lines.some((l) => l.replaceAll(" ", "").trim() === "hidden=true")
    }),
    nameCfgs: listDir("Names", ".cfg"),
    nameDicts: listDir("Names", ".txt"),
  }
}

// Serves /data/* from the first of `roots` holding the file; missing files get a 404 (not the SPA fallback index.html) so
// the loader's AltPath retry fires like on the static production host.
const dataMiddleware =
  (...roots: string[]) =>
  (req: IncomingMessage, res: ServerResponse, next: () => void): void => {
    const rel = normalize(decodeURIComponent((req.url ?? "/").split("?")[0] ?? "/"))
    if (rel.startsWith("..") || dataExcluded(rel.slice(1))) {
      next()
      return
    }
    const inRoot = (f: string, i: number): boolean => !relative(roots[i] ?? "", f).startsWith("..")
    const file = roots
      .map((root) => join(root, rel))
      .find((f, i) => inRoot(f, i) && existsSync(f) && statSync(f).isFile())
    if (!file) {
      res.statusCode = 404
      res.end()
      return
    }
    res.setHeader("Content-Type", MIME[extname(file)] ?? "text/plain; charset=utf-8")
    createReadStream(file).pipe(res)
  }

function originalData(): Plugin {
  return {
    name: "original-data",
    resolveId(id) {
      return id === DATA_INDEX ? `\0${DATA_INDEX}` : undefined
    },
    load(id) {
      return id === `\0${DATA_INDEX}` ? `export default ${JSON.stringify(dataIndex())}` : undefined
    },
    buildStart() {
      if (!existsSync(DATA_DIR)) {
        this.error(`Missing ${DATA_DIR}: put the Hedgewars 1.0.3 source in original/ (see README)`)
      }
    },
    configureServer(server) {
      server.middlewares.use("/data/Frontend", (req, res, next) =>
        frontendUsed(decodeURIComponent((req.url ?? "/").split("?")[0] ?? "/").slice(1))
          ? dataMiddleware(FRONTEND_DIR)(req, res, next)
          : next(),
      )
      server.middlewares.use("/data", dataMiddleware(...DATA_DIRS))
    },
    // preview's SPA fallback would answer missing files with index.html (200) too
    configurePreviewServer(server) {
      const { root, build } = server.config
      server.middlewares.use("/data", dataMiddleware(resolve(root, build.outDir, "data")))
    },
    // writeBundle runs before vite-plugin-pwa generates the service worker (closeBundle)
    writeBundle(options) {
      const out = join(options.dir ?? "dist", "data")
      cpSync(DATA_DIR, out, {
        recursive: true,
        filter: (src) => !dataExcluded(relative(DATA_DIR, src)),
      })
      cpSync(FRONTEND_DIR, join(out, "Frontend"), {
        recursive: true,
        filter: (src) => src === FRONTEND_DIR || frontendUsed(relative(FRONTEND_DIR, src)),
      })
      if (existsSync(EXTRA_DIR)) {
        cpSync(EXTRA_DIR, out, { recursive: true })
      }
      process.stdout.write(`copied ${DATA_DIR}, ${EXTRA_DIR} -> ${out}\n`)
    },
  }
}

const gameModule = /src[\\/](engine|render|scenes)[\\/]/u
const menuEngine = /src[\\/]engine[\\/](types|consts|fixed|sinTable|land[\\/]land)\.ts$/u

export default defineConfig({
  base: "./",
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          // game modules import menu/ui modules: keep those in the startup chunk, not pulled into "game"
          includeDependenciesRecursively: false,
          groups: [
            { name: "phaser", test: /node_modules[\\/]phaser/u },
            // one lazy game chunk (scenes/gameChunk.ts); the menu's few small engine imports stay out
            { name: "game", test: (id) => gameModule.test(id) && !menuEngine.test(id) },
          ],
        },
        // own folder: the service worker precaches only German, the rest on first use
        chunkFileNames: (c) =>
          c.facadeModuleId?.includes("/src/data/lang/")
            ? "assets/lang/[name]-[hash].js"
            : "assets/[name]-[hash].js",
      },
    },
  },
  server: { host: true, port: 5173 },
  plugins: [
    originalData(),
    VitePWA({
      // new version waits until the player accepts it in the main menu (ui/core/pwa.ts checkForUpdate)
      registerType: "prompt",
      injectRegister: "auto",
      manifest: {
        name: "Hedgewars Web",
        short_name: "Hedgewars",
        description: "Unofficial web port of Hedgewars, a turn-based artillery game.",
        display: "fullscreen",
        orientation: "landscape",
        background_color: "#13124f",
        theme_color: "#13124f",
        categories: ["games"],
        icons: [
          { src: "icons/pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/pwa-512x512.png", sizes: "512x512", type: "image/png" },
          {
            src: "icons/maskable-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      includeManifestIcons: false,
      workbox: {
        // App shell + core sprites + default theme precached; everything else cached on first use.
        globPatterns: [
          "*.{html,webmanifest}",
          "assets/*.{js,css}",
          "icons/favicon.png",
          "icons/pwa-192x192.png",
          "data/Graphics/*.png",
          "data/Graphics/{Hedgehog,AmmoMenu}/*.png",
          "data/Themes/Nature/*.{png,cfg}",
          "data/Fonts/DejaVuSans-Bold.ttf",
          "data/map_templates.yaml",
          "data/Locale/{en,de}.txt", // Boot needs it, also offline after a language switch
          "assets/lang/de-*.js",
        ],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: /\/data\/Music\//u,
            handler: "CacheFirst",
            options: {
              cacheName: "music",
              expiration: { maxEntries: 20 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: /\/assets\/lang\//u,
            handler: "CacheFirst",
            options: { cacheName: "lang", cacheableResponse: { statuses: [200] } },
          },
          {
            urlPattern: /\/data\//u,
            handler: "CacheFirst",
            options: { cacheName: "data", cacheableResponse: { statuses: [200] } },
          },
        ],
        navigateFallback: "index.html",
        cleanupOutdatedCaches: true,
      },
      devOptions: { enabled: false },
    }),
  ],
})
