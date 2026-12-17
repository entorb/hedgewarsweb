// End-of-game statistics (QTfrontend/ui/page/pagegamestats.cpp): result, ranking, health graph, awards.
import { formatMsg, i18n } from "../../data/i18n.ts"
import type { GameStats } from "../../engine/stats.ts"
import { button, el, show } from "../core/dom.ts"

export type HealthSample = { team: string; color: number; health: number }[]

const css = (rgb: number): string => `#${(rgb & 0xff_ff_ff).toString(16).padStart(6, "0")}`

const W = 400
const H = 160
const NS = "http://www.w3.org/2000/svg"

type HealthLine = { team: string; color: number; points: string }

// siClanHealth: one line per team, x = turn, y = team health; null when there is nothing to draw
export function healthLines(samples: HealthSample[]): HealthLine[] | null {
  if (samples.length < 2) return null
  const max = Math.max(1, ...samples.flatMap((s) => s.map((t) => t.health)))
  const xs = (i: number): number => (i / (samples.length - 1)) * W
  return (samples.at(-1) ?? []).map((last, ti) => ({
    team: last.team,
    color: last.color,
    points: samples
      .map((s, i) => `${xs(i).toFixed(1)},${(H - ((s[ti]?.health ?? 0) / max) * H).toFixed(1)}`)
      .join(" "),
  }))
}

function healthGraph(samples: HealthSample[]): SVGElement | null {
  const lines = healthLines(samples)
  if (!lines) return null
  const svg = document.createElementNS(NS, "svg")
  svg.setAttribute("viewBox", `-2 -2 ${W + 4} ${H + 4}`)
  svg.setAttribute("class", "health-graph")
  svg.setAttribute("role", "img")
  svg.setAttribute("aria-label", i18n("Team health per turn"))
  for (const l of lines) {
    const line = document.createElementNS(NS, "polyline")
    line.setAttribute("fill", "none")
    line.setAttribute("stroke", css(l.color))
    line.setAttribute("stroke-width", "2")
    line.setAttribute("points", l.points)
    const title = document.createElementNS(NS, "title")
    title.textContent = l.team
    line.append(title)
    svg.append(line)
  }
  return svg
}

export function showStats(o: {
  stats: GameStats
  health: HealthSample[]
  onDone: () => void
  /** absent in online games (the room master starts the next one) */
  onAgain?: () => void
}): void {
  const { stats } = o
  const graph = healthGraph(o.health)
  show(
    el(
      "section",
      { class: "menu wide", "aria-label": i18n("Game statistics") },
      el("h1", {}, formatMsg(stats.result)),
      el("h2", {}, i18n("Ranking")),
      el(
        "ol",
        { class: "ranking" },
        ...stats.ranks.map((r) =>
          el(
            "li",
            { style: `color: ${css(r.color)}` },
            `${r.rank}. ${r.team} (${i18n(r.kills === 1 ? "%1 kill" : "%1 kills", r.kills)})`,
          ),
        ),
      ),
      graph && el("h2", {}, i18n("Health")),
      graph,
      stats.awards.length > 0 && el("h2", {}, i18n("Details")),
      ...stats.awards.map((a) => el("p", {}, formatMsg(a))),
      o.onAgain && button(i18n("Play again"), o.onAgain),
      button(o.onAgain ? i18n("Back to menu") : i18n("Back to room"), o.onDone),
    ),
  )
}
