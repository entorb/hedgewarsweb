// Port of uLandGenMaze.pas: maze land (cells carved by random walkers, outlines distorted like templates).
import { gfDisableGirders, lfBasic } from "../consts.ts"
import { _0_2 } from "../fixedConsts.ts"
import { GetRandom } from "../random.ts"
import { DivideEdges, setDetail } from "./genTemplated.ts"
import { landState } from "./land.ts"
import { BezierizeEdge, DrawEdge, FillLand, type TPixAr } from "./outline.ts"
import { NTPX } from "./templates.ts"

interface direction /* NOSONAR */ {
  x: number
  y: number
}

// uLandGenMaze.pas:14 (identity matters: dir comparisons are by value in Pascal, by reference here)
const DIR_N: direction = { x: 0, y: -1 }
const DIR_E: direction = { x: 1, y: 0 }
const DIR_S: direction = { x: 0, y: 1 }
const DIR_W: direction = { x: -1, y: 0 }
const clockwise = new Map([
  [DIR_N, DIR_E],
  [DIR_E, DIR_S],
  [DIR_S, DIR_W],
  [DIR_W, DIR_N],
])
const counterClockwise = new Map([
  [DIR_N, DIR_W],
  [DIR_E, DIR_N],
  [DIR_S, DIR_E],
  [DIR_W, DIR_S],
])

// uLandGenMaze.pas:25
const small_cell_size = 128
const medium_cell_size = 192
const large_cell_size = 256
const braidness = 10

const grid = <T>(w: number, h: number, v: T): T[][] =>
  Array.from({ length: Math.max(0, w) }, () => new Array<T>(Math.max(0, h)).fill(v))

// uLandGenMaze.pas:33 unit state
const m = {
  cellsize: 0,
  seen_cells_x: 0,
  seen_cells_y: 0,
  num_edges_x: 0,
  num_edges_y: 0,
  num_cells_x: 0,
  num_cells_y: 0,
  seen_list: [] as number[][],
  xwalls: [] as boolean[][],
  ywalls: [] as boolean[][],
  x_edge_list: [] as boolean[][],
  y_edge_list: [] as boolean[][],
  maze: [] as boolean[][],
  pa: { Count: 0, ar: [] } as TPixAr,
  num_vertices: 0,
  off_y: 0,
  num_steps: 0,
  current_step: 0,
  step_done: [] as boolean[],
  last_cell: [] as { x: number; y: number }[],
  came_from: [] as { x: number; y: number }[][],
  came_from_pos: [] as number[],
  maze_inverted: false,
}

// uLandGenMaze.pas:68
function when_seen(x: number, y: number): number {
  if (x < 0 || x >= m.seen_cells_x || y < 0 || y >= m.seen_cells_y) return m.current_step
  return m.seen_list[x]?.[y] as number
}

// uLandGenMaze.pas:76 shortcut: Pascal bounds use > (reads one past the arrays), treated as no edge
function is_x_edge(x: number, y: number): boolean {
  return m.x_edge_list[x]?.[y] ?? false
}

// uLandGenMaze.pas:84
function is_y_edge(x: number, y: number): boolean {
  return m.y_edge_list[x]?.[y] ?? false
}

const set2 = (a: boolean[][], x: number, y: number, v: boolean): void => {
  const col = a[x]
  if (col && y >= 0 && y < col.length) col[y] = v
}

// uLandGenMaze.pas:113-127 braid: remove the wall towards an already seen cell
function braid(x: number, y: number, dir: direction): void {
  if (dir.x === -1 && x > 0) set2(m.ywalls, x - 1, y, false)
  else if (dir.x === 1 && x < m.seen_cells_x - 1) set2(m.ywalls, x, y, false)
  if (dir.y === -1 && y > 0) set2(m.xwalls, x, y - 1, false)
  else if (dir.y === 1 && y < m.seen_cells_y - 1) set2(m.xwalls, x, y, false)
}

// uLandGenMaze.pas:152-167 walk into an unseen cell
function goTo(x: number, y: number, dir: direction): void {
  const st = m.current_step
  if (dir.y === -1) set2(m.xwalls, x, y - 1, false)
  else if (dir.y === 1) set2(m.xwalls, x, y, false)
  if (dir.x === -1) set2(m.ywalls, x - 1, y, false)
  else if (dir.x === 1) set2(m.ywalls, x, y, false)
  m.last_cell[st] = { x: x + dir.x, y: y + dir.y }
  m.came_from_pos[st] = (m.came_from_pos[st] as number) + 1
  ;(m.came_from[st] as { x: number; y: number }[])[m.came_from_pos[st] as number] = { x, y }
}

// uLandGenMaze.pas:93 see_cell, direction loop: true when a cell was found (or someone else seen)
function tryDirections(st: number, x: number, y: number): boolean {
  let dir = [DIR_N, DIR_E, DIR_S, DIR_W][GetRandom(4)] as direction
  const next = GetRandom(2) === 1 ? clockwise : counterClockwise
  for (let tries = 0; tries < 5; tries++) {
    const seen = when_seen(x + dir.x, y + dir.y)
    if (seen === -1) {
      goTo(x, y, dir)
      return true
    }
    if (seen !== st) {
      // we are seeing someone else, quit
      m.step_done[st] = true
      return true
    }
    // we are seeing ourselves: maybe remove the wall anyway (GetRandom only when not inverted)
    if (!m.maze_inverted && GetRandom(braidness) === 0) braid(x, y, dir)
    dir = next.get(dir) as direction
  }
  return false
}

// uLandGenMaze.pas:93
function see_cell(): void {
  while (true) {
    const st = m.current_step
    const { x, y } = m.last_cell[st] as { x: number; y: number }
    ;(m.seen_list[x] as number[])[y] = st
    if (tryDirections(st, x, y)) return
    // backtrack (Pascal recursion as a loop)
    const pos = m.came_from_pos[st] as number
    m.last_cell[st] = {
      ...((m.came_from[st] as { x: number; y: number }[])[pos] ?? { x: 0, y: 0 }),
    }
    m.came_from_pos[st] = pos - 1
    if (pos - 1 < 0) {
      m.step_done[st] = true
      return
    }
  }
}

// uLandGenMaze.pas:203 non-NTPX branch of add_vertex
function pushVertex(x: number, y: number): void {
  const ar = m.pa.ar
  const cs = m.cellsize
  const tmp_x = m.maze_inverted || x % 2 === 0 ? cs : Math.trunc((cs * 2) / 3)
  const tmp_y = m.maze_inverted || y % 2 === 0 ? cs : Math.trunc((cs * 2) / 3)
  const nx = (x - 1) * cs + tmp_x
  const ny = (y - 1) * cs + tmp_y + m.off_y
  if (m.num_vertices > 2) {
    const a = ar[m.num_vertices - 2] as { x: number; y: number }
    const b = ar[m.num_vertices - 1] as { x: number; y: number }
    if ((a.x === b.x && b.x === nx) || (a.y === b.y && b.y === ny)) m.num_vertices--
  }
  ar[m.num_vertices] = { x: nx, y: ny }
}

// uLandGenMaze.pas:203 vertex in cell grid coordinates, or NTPX to close a loop
function add_vertex(x: number, y: number): void {
  const ar = m.pa.ar
  if (x === NTPX) {
    // drop degenerate loops (Pascal reads ar[num_vertices - 6]; negative index = not NTPX)
    if (ar[m.num_vertices - 6]?.x === NTPX) m.num_vertices -= 6
    else ar[m.num_vertices] = { x: NTPX, y: 0 }
  } else {
    pushVertex(x, y)
  }
  m.num_vertices++
}

// uLandGenMaze.pas:248 follows the outline, turning right first
function add_edge(x0: number, y0: number, dir0: direction): void {
  let x = x0
  let y = y0
  let dir = dir0
  // Pascal recursion (tail calls after break) as a loop
  while (true) {
    dir = counterClockwise.get(dir) as direction
    let moved = false
    for (let i = 0; i <= 3 && !moved; i++) {
      dir = clockwise.get(dir) as direction
      moved = followEdge(x, y, dir)
    }
    if (!moved) return
    x += dir.x
    y += dir.y
  }
}

// uLandGenMaze.pas:273-308 one step of add_edge in direction dir; true if an edge was taken
function followEdge(x: number, y: number, dir: direction): boolean {
  if (dir === DIR_N && is_x_edge(x, y)) {
    set2(m.x_edge_list, x, y, false)
    add_vertex(x + 1, y)
    return true
  }
  if (dir === DIR_E && is_y_edge(x + 1, y)) {
    set2(m.y_edge_list, x + 1, y, false)
    add_vertex(x + 2, y + 1)
    return true
  }
  if (dir === DIR_S && is_x_edge(x, y + 1)) {
    set2(m.x_edge_list, x, y + 1, false)
    add_vertex(x + 1, y + 2)
    return true
  }
  if (dir === DIR_W && is_y_edge(x, y)) {
    set2(m.y_edge_list, x, y, false)
    add_vertex(x, y + 1)
    return true
  }
  return false
}

// uLandGenMaze.pas:316 cell size, inversion and detail per filter
function selectMazeType(): void {
  const fs = landState.cFeatureSize
  const types: [number, boolean, number, number][] = [
    [small_cell_size, false, Math.max(fs * 8, 32), 150],
    [medium_cell_size, false, Math.max(fs * 6, 20), 100],
    [large_cell_size, false, Math.max(fs * 5, 12), 90],
    [small_cell_size, true, Math.max(fs * 8, 32), 130],
    [medium_cell_size, true, Math.max(fs * 6, 20), 100],
    [large_cell_size, true, Math.max(fs * 5, 12), 85],
  ]
  const t = types[landState.cTemplateFilter]
  // Pascal keeps the previous values for other filters
  if (!t) return
  m.cellsize = t[0]
  m.maze_inverted = t[1]
  setDetail(t[2], t[3])
}

// uLandGenMaze.pas:351-405 sizes and arrays
function initMaze(): void {
  const s = landState
  m.num_cells_x = Math.trunc(s.LAND_WIDTH / m.cellsize)
  if (m.num_cells_x % 2 === 0) m.num_cells_x--
  m.num_cells_y = Math.trunc(s.LAND_HEIGHT / m.cellsize)
  if (m.num_cells_y % 2 === 0) m.num_cells_y--
  m.num_edges_x = m.num_cells_x - 1
  m.num_edges_y = m.num_cells_y - 1
  m.seen_cells_x = Math.trunc(m.num_cells_x / 2)
  m.seen_cells_y = Math.trunc(m.num_cells_y / 2)
  m.num_steps = m.maze_inverted ? 3 : 1
  m.step_done = new Array<boolean>(m.num_steps).fill(false)
  m.last_cell = Array.from({ length: m.num_steps }, () => ({ x: 0, y: 0 }))
  m.came_from_pos = new Array<number>(m.num_steps).fill(0)
  m.came_from = Array.from({ length: m.num_steps }, () =>
    Array.from({ length: m.num_cells_x * m.num_cells_y }, () => ({ x: 0, y: 0 })),
  )
  m.seen_list = grid(m.seen_cells_x, m.seen_cells_y, -1)
  m.xwalls = grid(m.seen_cells_x, m.seen_cells_y - 1, true)
  m.ywalls = grid(m.seen_cells_x - 1, m.seen_cells_y, true)
  m.x_edge_list = grid(m.num_edges_x, m.num_cells_y, false)
  m.y_edge_list = grid(m.num_cells_x, m.num_edges_y, false)
  m.maze = grid(m.num_cells_x, m.num_cells_y, false)
  m.num_vertices = 0
  m.pa = { Count: 0, ar: [] }
}

// uLandGenMaze.pas:383-391 sky above the maze, solid below
function clearLand(playWidth: number): void {
  const { Land, LAND_WIDTH, LAND_HEIGHT } = landState
  for (let y = 0; y < LAND_HEIGHT; y++) {
    const v = y < m.off_y ? 0 : lfBasic
    Land.fill(v, y * LAND_WIDTH, y * LAND_WIDTH + playWidth + 1)
  }
}

// uLandGenMaze.pas:417-432 random walkers until every step is done
function walk(): void {
  for (let st = 0; st < m.num_steps; st++) {
    const x = Math.trunc(GetRandom(m.seen_cells_x - 1) / m.num_steps)
    m.last_cell[st] = {
      x: x + Math.trunc((st * m.seen_cells_x) / m.num_steps),
      y: GetRandom(m.seen_cells_y),
    }
  }
  let done = false
  while (!done) {
    done = true
    for (m.current_step = 0; m.current_step < m.num_steps; m.current_step++) {
      if (!m.step_done[m.current_step]) {
        see_cell()
        done = false
      }
    }
  }
}

// uLandGenMaze.pas:434-461 cells/walls → maze → edge lists
function buildEdges(): void {
  markMaze()
  const at = (x: number, y: number): boolean => m.maze[x]?.[y] as boolean
  for (let x = 0; x < m.num_edges_x; x++)
    for (let y = 0; y < m.num_cells_y; y++) set2(m.x_edge_list, x, y, at(x, y) !== at(x + 1, y))
  for (let x = 0; x < m.num_cells_x; x++)
    for (let y = 0; y < m.num_edges_y; y++) set2(m.y_edge_list, x, y, at(x, y) !== at(x, y + 1))
}

// uLandGenMaze.pas:434-449 seen cells and removed walls → maze cells
function markMaze(): void {
  const { maze } = m
  // marks maze[mx(x), my(y)] for every x < nx, y < ny where open(x, y)
  const mark = (
    [nx, ny]: readonly [number, number],
    open: (x: number, y: number) => boolean,
    at: (x: number, y: number) => readonly [number, number],
  ): void => {
    for (let x = 0; x < nx; x++) {
      for (let y = 0; y < ny; y++) {
        if (!open(x, y)) continue
        const [mx, my] = at(x, y)
        ;(maze[mx] as boolean[])[my] = true
      }
    }
  }
  const sx = m.seen_cells_x
  const sy = m.seen_cells_y
  mark(
    [sx, sy],
    (x, y) => (m.seen_list[x]?.[y] as number) > -1,
    (x, y) => [(x + 1) * 2 - 1, (y + 1) * 2 - 1],
  )
  mark(
    [sx, sy - 1],
    (x, y) => !m.xwalls[x]?.[y],
    (x, y) => [x * 2 + 1, y * 2 + 2],
  )
  mark(
    [sx - 1, sy],
    (x, y) => !m.ywalls[x]?.[y],
    (x, y) => [x * 2 + 2, y * 2 + 1],
  )
}

// uLandGenMaze.pas:313
// uLandGenMaze.pas GenMaze: one closed outline per remaining x edge
function traceOutlines(): void {
  for (let x = 0; x < m.num_edges_x; x++) {
    for (let y = 0; y < m.num_cells_y; y++) {
      if (!m.x_edge_list[x]?.[y]) continue
      set2(m.x_edge_list, x, y, false)
      add_vertex(x + 1, y + 1)
      add_vertex(x + 1, y)
      add_edge(x, y - 1, DIR_N)
      add_vertex(NTPX, 0)
    }
  }
}

export function GenMaze(): void {
  const s = landState
  selectMazeType()
  initMaze()

  const playWidth = m.num_cells_x * m.cellsize
  s.playHeight = m.num_cells_y * m.cellsize
  s.playWidth = playWidth
  m.off_y = s.LAND_HEIGHT - s.playHeight
  clearLand(playWidth)

  walk()
  buildEdges()
  traceOutlines()

  const pa = m.pa
  pa.Count = m.num_vertices
  s.leftX = 0
  s.rightX = playWidth
  s.topY = m.off_y

  // fill point
  pa.ar[pa.Count] = { x: 1, y: 1 + m.off_y }

  // divide while it divides
  let i: number
  do {
    i = pa.Count
    DivideEdges(1, pa)
  } while (i !== pa.Count)

  BezierizeEdge(pa, _0_2)
  DrawEdge(pa, 0)
  fillMaze()

  s.MaxHedgehogs = 32
  s.hasGirders = (s.GameFlags & gfDisableGirders) === 0
  s.hasBorder = false
}

// uLandGenMaze.pas:525-535
function fillMaze(): void {
  if (m.maze_inverted) {
    FillLand(1, 1 + m.off_y, 0, 0)
    return
  }
  const { Land, LAND_WIDTH } = landState
  const y = Math.trunc(m.cellsize / 2) + m.cellsize + m.off_y
  let x = 0
  while (Land[y * LAND_WIDTH + x] === lfBasic) x++
  while (Land[y * LAND_WIDTH + x] === 0) x++
  FillLand(x + 1, y, 0, 0)
}
