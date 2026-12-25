import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { goodsOf, use } from './_helpers/single-card-session'

const id = 'G137_Bowyer'

it.each([
  [1, 'sheep-market', { sheep: 3 }, { food: 1, wood: 0, stone: 0 }],
  [1, 'pig-market', { boar: 2 }, { food: 0, wood: 1, stone: 0 }],
  [1, 'cattle-market', { cattle: 1 }, { food: 0, wood: 0, stone: 1 }],
  [1, 'sheep-market', { sheep: 1, boar: 1 }, { food: 1, wood: 1, stone: 0 }],
  [1, 'reed-bank', { reed: 1 }, { food: 0, wood: 0, stone: 0 }],
  [0, 'sheep-market', { sheep: 1 }, { food: 0, wood: 0, stone: 0 }],
] as const)('owner %i, %s with %j', (owner, space, goods, expected) => {
  const session = mixedSession(14, (s, p) => {
    const card = s.players[owner]!
    card.occupationPlayed = [id]
    Object.assign(card.resources, { food: 0, wood: 0, stone: 0 })
    p.pastures = [{ id: 'a', animalType: null, animalCount: 0, tiles: [1, 2].map(col => ({ row: 0, col })) }]
    Object.assign(s.actionSpaces.find(a => a.id === space)!.resources, { sheep: 0, boar: 0, cattle: 0, reed: 0, ...goods })
  }, 3)
  const r = use(session, space)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
  expect(goodsOf(r, owner)).toMatchObject(expected)
})
