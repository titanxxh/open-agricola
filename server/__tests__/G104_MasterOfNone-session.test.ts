import { afterEach, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-regression-session'
import { cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([0, 1])('G104 farmland actor %i', seat => {
  const id = 'G104_MasterOfNone'
  const s = cardSession({ round: 5 }, (player, state) => {
    player.pastures = []

    state.currentPlayerIndex = seat
    player.occupationPlayed = [id]
    player.cardStates = {
      [id]: { extraData: { actionSpaceAttachments: [{ spaceId: 'farmland', resources: { grain: 1 } }] } },
    }
  })
  expect(ok(s.takeAction(seat, 'farmland')).state.players[seat]!.resources.grain).toBe(0)
  const r = ok(s.commitSelectionChoice(seat, { tile: { row: 0, col: 3 } }))
  expect(r.state.players[seat]!.resources.grain).toBe(seat ? 0 : 1)
  expect(r.state.players[0]!.cardStates![id]!.extraData!.actionSpaceAttachments).toHaveLength(seat)
})

it('G104 on play only revealed spaces', () => {
  const id = 'G104_MasterOfNone'
  const s = cardSession({ round: 1 }, (player, state) => {
    player.pastures = []
    player.occupationHand = [id]
    state.roundActionOrder[0] = 'fencing'
  })
  const r = ok(playOccupation(s, id))
  expect(r.state.players[0]!.cardStates![id]!.extraData!.actionSpaceAttachments).toEqual([
    { spaceId: 'farm-expansion', resources: { food: 2 } },
    { spaceId: 'farmland', resources: { grain: 1 } },
    { spaceId: 'fencing', resources: { boar: 1 } },
  ])
})
