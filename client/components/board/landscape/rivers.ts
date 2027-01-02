import type { Point } from './drawing'
import { expansionBoards, extensionEdge, type MapPlan } from './sites'

export type Pool = { at: Point; reach: number; growth: number }
type River = { course: Point[]; width: number; pool?: Pool }

const extensionCourse: Point[] = [
  [-207, -20],
  [-177, 35],
  [-222, 96],
  [-277, 162],
  [-276, 206],
  [-261, 239],
  [-305, 285],
  [-343, 322],
  [-351, 365],
  [-351, 411],
  [-367, 468],
  [-357, 540],
  [-382, 602],
  [-409, 641],
  [-428, 703],
  [-480, 750],
  [-482, 822],
]
const moorCourse: Point[] = [
  [-42, 303],
  [37, 325],
  [85, 390],
  [42, 486],
  [70, 549],
  [72, 612],
  [61, 670],
  [100, 736],
  [105, 834],
]
const spring: Point[] = [
  [92, 381],
  [100, 412],
]
const meander: Point[] = [
  [88, 440],
  [66, 470],
  [74, 502],
  [112, 522],
]
const ditchside: Point[] = [
  [126, 430],
  [130, 470],
  [128, 516],
  [124, 538],
]
const outflow: Point[] = [
  [129, 548],
  [130, 602],
  [128, 654],
  [108, 700],
  [82, 744],
  [84, 830],
]

const shift = (points: Point[], by: number) => points.map(([x, y]): Point => [x + by, y])

export function moorRiver(map: MapPlan) {
  const boards = expansionBoards(map)
  return map.count === 2 && boards.length === 1 && !boards[0].watered
}

export function westernRivers(map: MapPlan): River[] {
  const rivers: River[] = []
  if (map.count >= 5) rivers.push({ course: shift(extensionCourse, extensionEdge(map)), width: 29 })
  for (const { left, watered } of expansionBoards(map)) {
    if (watered) {
      const open = map.count < 5
      const course = shift([...spring, ...(open ? meander : ditchside), ...outflow], left)
      const pool: Pool | undefined = open ? { at: [left + 74, 470], reach: 46, growth: 1.35 } : undefined
      rivers.push({ course, width: 14, pool })
    } else if (moorRiver(map)) rivers.push({ course: shift(moorCourse, left), width: 51 })
  }
  return rivers
}

export const swell = ({ at, reach, growth }: Pool, x: number, y: number) =>
  1 + growth * Math.exp(-((Math.hypot(x - at[0], y - at[1]) / reach) ** 2))

function distance(course: Point[], x: number, y: number) {
  return Math.min(
    ...course.slice(1).map(([u, v], i) => {
      const [a, b] = course[i]
      const along = ((x - a) * (u - a) + (y - b) * (v - b)) / ((u - a) ** 2 + (v - b) ** 2)
      const k = Math.min(1, Math.max(0, along))
      return Math.hypot(a + k * (u - a) - x, b + k * (v - b) - y)
    }),
  )
}

export const inRiver = (map: MapPlan, x: number, y: number, margin = 0) =>
  westernRivers(map).some(({ course, width, pool }) =>
    distance(course, x, y) < width * 0.76 * (pool ? swell(pool, x, y) : 1) + margin)

export function ashore(map: MapPlan, x: number, y: number, margin: number) {
  for (let step = 0; step <= 90; step += 3) {
    if (!inRiver(map, x - step, y, margin)) return x - step
    if (!inRiver(map, x + step, y, margin)) return x + step
  }
  return x
}
