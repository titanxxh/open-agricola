import { afterEach, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, endRound } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([true, false])('H105 central forest %s', forest => {
  const s = cardSession({ round: 6 }, (player, state) => {
    player.pastures = []
    for (const participant of state.players) participant.resources.food = 12

    player.occupationPlayed = ['H105_SceneryPainter']
    player.roomTiles = [
      { row: 1, col: 0 },
      { row: 2, col: 0 },
    ]
    if (forest) player.farmTerrain = [{ row: 1, col: 1, kind: 'forest' }]
  })
  const r = endRound(s)
  expect(r.state.players[0]!.resources.food).toBe(forest ? 12 : 13)
})
