import type { Point } from './drawing'
import { expansionBoards, extensionEdge, type MapPlan } from './sites'

type River = { course: Point[]; width: number }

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

export function moorRiver(map: MapPlan) {
  const boards = expansionBoards(map)
  return map.count === 2 && boards.length === 1 && !boards[0].watered
}

export function westernRivers(map: MapPlan): River[] {
  const rivers: River[] = []
  const edge = extensionEdge(map)
  if (map.count >= 5) rivers.push({ course: extensionCourse.map(([x, y]) => [x + edge, y]), width: 29 })
  if (moorRiver(map)) rivers.push({ course: moorCourse, width: 51 })
  return rivers
}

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
  westernRivers(map).some(({ course, width }) => distance(course, x, y) < width * 0.76 + margin)

export function ashore(map: MapPlan, x: number, y: number, margin: number) {
  for (let step = 0; step <= 90; step += 3) {
    if (!inRiver(map, x - step, y, margin)) return x - step
    if (!inRiver(map, x + step, y, margin)) return x + step
  }
  return x
}
