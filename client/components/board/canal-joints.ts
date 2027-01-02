import { edgeEnds } from '../../../shared/domain/farmyard-geometry'

const NORTH = 1
const EAST = 2
const SOUTH = 4
const WEST = 8

export type CanalJoint = { open: number; bank?: 'left' | 'right' }

const atRiver = (sides: number): CanalJoint[] => [
  ...(sides & WEST ? [{ open: EAST | WEST, bank: 'left' as const }] : []),
  ...(sides & EAST ? [{ open: EAST | WEST, bank: 'right' as const }] : []),
]

export const canalJoints = (canals: readonly string[], river: readonly string[]): Map<string, CanalJoint[]> => {
  const openSides = new Map<string, number>()
  const open = (post: string, side: number) => openSides.set(post, (openSides.get(post) ?? 0) | side)
  for (const edge of canals) {
    const [start, end] = edgeEnds(edge)
    if (!start || !end) continue
    const across = edge.startsWith('H')
    open(start, across ? EAST : SOUTH)
    open(end, across ? WEST : NORTH)
  }
  const riverPosts = new Set(river.flatMap(edgeEnds))
  return new Map([...openSides].map(([post, sides]) => [post, riverPosts.has(post) ? atRiver(sides) : [{ open: sides }]]))
}
