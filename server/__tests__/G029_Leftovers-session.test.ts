import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { bonusScore } from './_helpers/card-play-lifecycle'
import { endRound, goodsOf } from './_helpers/single-card-session'

const id = 'G029_Leftovers'
const token = (spaceKey: string) => ({ spaceKey, sourceCardId: id, kind: 'farmyard-goods-token' as const, resources: { food: 1 } })
const run = ({ round = 4, food = 10, pastures = 2, placed = [] as string[], pick = '' }) => {
  const session = mixedSession(round, (_, p) => {
    p.occupationPlayed = []
    p.minorPlayed = [id]
    p.resources.food = food
    p.pastures = [[{ row: 0, col: 1 }, { row: 0, col: 2 }], [{ row: 0, col: 4 }]].slice(0, pastures)
      .map((tiles, i) => ({ id: `pasture-${i}`, tiles, animalType: null, animalCount: 0 }))
    p.farmyardSpaceStates = placed.map(token)
  })
  const asked: string[][] = []
  const r = endRound(session, ({ playerIndex, request }) => {
    if (request.kind === 'selection') {
      asked.push(request.selection!.selectablePositions!.map(({ row, col }) => `${row}-${col}`))
      expect(session.commitSelectionChoice(playerIndex, { positions: [{ row: 2, col: 2 }] }).ok).toBe(false)
      const [row, col] = pick.split('-').map(Number)
      return session.commitSelectionChoice(playerIndex, { positions: [{ row: row!, col: col! }] })
    }
    return session.resolveChoice(playerIndex, pick ? request.options!.find(option => option.value !== '__skip__')!.value : '__skip__')
  })
  return { r, asked, food: goodsOf(r).food, score: bonusScore(r, id) }
}

it('puts one food from the supply into a pasture without food', () => {
  const { asked, food, score } = run({ pick: '0-2' })
  expect(asked).toEqual([['0-1', '0-2', '0-4']])
  expect([food, score]).toEqual([5, 1])
})

it('keeps the food in play and offers only the other pasture in the next harvest', () => {
  const { asked, score } = run({ round: 7, placed: ['0-2'], pick: '0-4' })
  expect(asked).toEqual([['0-4']])
  expect(score).toBe(2)
})

it.each([
  ['declined', {}, 6, 0], ['no food left', { food: 4 }, 0, 0], ['no pasture', { pastures: 0 }, 6, 0],
  ['every pasture has food', { placed: ['0-1', '0-4'] }, 6, 2], ['no harvest', { round: 5 }, 10, 0],
])('places nothing: %s', (_, setup, left, points) => {
  const { asked, food, score } = run(setup)
  expect(asked).toEqual([])
  expect([food, score]).toEqual([left, points])
})
