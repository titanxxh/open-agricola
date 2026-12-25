import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { goodsOf, stock, use } from './_helpers/single-card-session'
import type { Resource } from '../../shared/contract/types'

const id = 'F146_SculptorsSon'
const run = (space: string, stored: Partial<Resource>, cards: string[], seat = 0) => {
  const session = mixedSession(5, (s, p) => {
    p.occupationPlayed = [id]
    p.improvements = cards.filter(card => card.startsWith('Major_'))
    p.minorPlayed = cards.filter(card => !card.startsWith('Major_'))
    s.availableMajorImprovements = s.availableMajorImprovements.filter(card => !cards.includes(card))
    s.currentPlayerIndex = seat
    Object.assign(s.actionSpaces.find(a => a.id === space)!.resources, { wood: 0, clay: 0, reed: 0, stone: 0, food: 0 })
    stock(s, space, stored)
  }, 4)
  return goodsOf(use(session, space, seat), seat)
}

it.each([
  ['forest', { wood: 3 }, ['Major_Joinery'], { wood: 5 }],
  ['clay-pit', { clay: 1 }, ['Major_Pottery'], { clay: 3 }],
  ['reed-bank', { reed: 1 }, ['Major_Basket'], { reed: 2 }],
  ['reed-bank', { reed: 2 }, ['Major_Basket2'], { reed: 3 }],
  ['clay-pit', { clay: 1 }, ['D060_LargePottery'], { clay: 3 }],
  ['forest', { wood: 3 }, ['Major_Pottery', 'Major_Basket'], { wood: 3 }],
  ['forest', { wood: 3 }, [], { wood: 3 }],
  ['forest', { wood: 3, reed: 1 }, ['Major_Joinery', 'Major_Basket'], { wood: 3, reed: 1 }],
  ['resource-market-4', {}, ['Major_Basket'], { reed: 1, stone: 1 }],
] as const)('%s with %j and %j gives %j', (space, stored, cards, expected) => {
  expect(run(space, stored, [...cards])).toMatchObject(expected)
})

it('gives nothing when another player takes the goods', () => {
  expect(run('forest', { wood: 3 }, ['Major_Joinery'], 1).wood).toBe(3)
})
