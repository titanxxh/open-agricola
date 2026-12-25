import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { bonusScore, playImprovement } from './_helpers/card-play-lifecycle'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'H030_Mansion'
const rivals = ['C030_HalfTimberedHouse', 'D034_LuxuriousHostel', 'H098_Chief']
const start = (houseType: 'wood' | 'clay' | 'stone', rooms: number, cards: string[] = []) => mixedSession(6, (_, p) => {
  p.minorPlayed = [id, ...cards.filter(card => card !== 'H098_Chief')]
  p.occupationPlayed = cards.filter(card => card === 'H098_Chief')
  p.houseType = houseType
  p.rooms = rooms
  p.roomTiles = Array.from({ length: rooms }, (_, col) => ({ row: 0, col }))
})

it('is played for its printed cost', () => {
  const session = mixedSession(6, (_, p) => {
    p.minorHand = [id]
    Object.assign(p.resources, { wood: 3, clay: 3, stone: 3, reed: 2 })
  })
  const r = ok(playImprovement(session, id))
  expect(r.state.players[0]!.minorPlayed).toContain(id)
  expect(goodsOf(r)).toMatchObject({ wood: 0, clay: 0, stone: 0, reed: 0 })
})

it.each([['stone', 3, 6], ['stone', 5, 10], ['clay', 5, 0], ['wood', 5, 0]] as const)('a %s house with %i rooms scores %i', (house, rooms, score) => {
  expect(bonusScore(ok(start(house, rooms).takeAction(0, 'day-laborer')), id)).toBe(score)
})

it('counts one stone house card, the best one', () => {
  const r = ok(start('stone', 3, rivals).takeAction(0, 'day-laborer'))
  expect([id, ...rivals].map(card => bonusScore(r, card))).toEqual([6, 0, 0, 0])
})
