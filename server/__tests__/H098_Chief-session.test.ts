import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { bonusScore, playOccupation } from './_helpers/card-play-lifecycle'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'H098_Chief'

it.each([[0, 2], [1, 3], [1, 5]])('after %i occupations pays two food on top of the lessons cost with %i food', (played, food) => {
  const session = mixedSession(6, (_, p) => {
    p.occupationHand = [id]
    p.occupationPlayed = ['A116_WoodCutter'].slice(0, played)
    p.resources.food = food
  })
  const r = ok(playOccupation(session, id))
  expect(r.state.players[0]!.occupationPlayed).toContain(id)
  expect(goodsOf(r).food).toBe(food - 2 - played)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})

it.each([[0, 1], [1, 2]])('after %i occupations cannot be played with %i food', (played, food) => {
  const session = mixedSession(6, (_, p) => {
    p.occupationHand = [id]
    p.occupationPlayed = ['A116_WoodCutter'].slice(0, played)
    p.resources.food = food
  })
  expect(session.takeAction(0, 'lessons').ok).toBe(false)
})

it.each([['stone', [], 4, 0], ['clay', [], 0, 0], ['stone', ['C030_HalfTimberedHouse'], 0, 4], ['stone', ['H030_Mansion'], 0, 8]] as const)(
  'a four-room %s house next to %j scores %i', (houseType, minors, score, rival) => {
    const session = mixedSession(6, (_, p) => {
      p.occupationPlayed = [id]
      p.minorPlayed = [...minors]
      p.houseType = houseType
      p.rooms = 4
      p.roomTiles = [0, 1, 2, 3].map(col => ({ row: 0, col }))
    })
    const r = ok(session.takeAction(0, 'day-laborer'))
    expect(bonusScore(r, id)).toBe(score)
    if (minors[0]) expect(bonusScore(r, minors[0])).toBe(rival)
  })
