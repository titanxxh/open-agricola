import { afterEach, expect, it } from 'vitest'
import {
  cardSession,
  disposeCardSessions,
  endRound,
  playMinor,
  offers,
  pick,
  skip,
} from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([0, 1, 3])('H051 two sheep plus %i card sheep', count => {
  const s = cardSession({ round: 4 }, (player, state) => {
    for (const participant of state.players) participant.resources.food = 12

    player.minorPlayed = ['H051_Spindle', 'B012_Stockyard']
    player.cardStates = { B012_Stockyard: { extraData: { animalCounts: { sheep: count } } } }
    player.pastures = [
      {
        id: 'pasture-1',
        tiles: [
          { row: 0, col: 1 },
          { row: 0, col: 2 },
        ],
        animalType: 'sheep',
        animalCount: 2,
      },
    ]
    player.resources.sheep = 2 + count
  })
  expect(endRound(s).state.players[0]!.resources.food).toBe(count === 0 ? 8 : count === 1 ? 9 : 10)
})

it.each([0, 1, 2])('H051 optional purchase with %i food', food => {
  const id = 'H051_Spindle'
  const session = cardSession({}, player => {
    player.minorHand = [id]
    Object.assign(player.resources, { wood: 1, food })
  })
  let response = playMinor(session, id)
  expect(response.state.players[0]!.minorPlayed).toContain(id)
  expect(offers(response).some(option => option.value === '__skip__')).toBe(food > 0)
  if (food === 1) response = pick(session, response, { gained: { sheep: 1 } })
  if (food === 2) response = skip(session, response)
  expect(response.state.players[0]!.resources).toMatchObject({ food: food === 1 ? 0 : food, sheep: Number(food === 1) })
})
