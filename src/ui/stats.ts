// End-of-game statistics (QTfrontend/ui/page/pagegamestats.cpp): result, ranking, awards.
// shortcut: no health graph (siClanHealth) and no "play again", add with the frontend stats work
import type { GameStats } from "../engine/stats.ts"
import { button, el, show } from "./dom.ts"

const css = (rgb: number): string => `#${(rgb & 0xff_ff_ff).toString(16).padStart(6, "0")}`

export function showStats(stats: GameStats, onDone: () => void): void {
  show(
    el(
      "section",
      { class: "menu wide", "aria-label": "Game statistics" },
      el("h1", {}, stats.result),
      el("h2", {}, "Ranking"),
      el(
        "ol",
        { class: "ranking" },
        ...stats.ranks.map((r) =>
          el(
            "li",
            { style: `color: ${css(r.color)}` },
            `${r.rank}. ${r.team} (${r.kills} ${r.kills === 1 ? "kill" : "kills"})`,
          ),
        ),
      ),
      stats.awards.length > 0 && el("h2", {}, "Details"),
      ...stats.awards.map((a) => el("p", {}, a)),
      button("Back to menu", onDone),
    ),
  )
}
