import { afterEach, expect, it } from 'vitest'
import { playOccupation } from './_helpers/card-regression-session'
import { cardSession, disposeCardSessions, ok } from './_helpers/single-card-session'

afterEach(disposeCardSessions)

it.each([
  { seat: 0, otherGoods: false },
  { seat: 1, otherGoods: false },
  { seat: 0, otherGoods: true },
  { seat: 1, otherGoods: true },
])('G104 farmland actor $seat, other goods remaining: $otherGoods', ({ seat, otherGoods }) => {
  const id = 'G104_MasterOfNone'
  const farmland = { spaceId: 'farmland', resources: { grain: 1 } }
  const others = otherGoods ? [{ spaceId: 'farm-expansion', resources: { food: 2 } }] : []
  const s = cardSession({ round: 5 }, (player, state) => {
    player.pastures = []

    state.currentPlayerIndex = seat
    player.occupationPlayed = [id]
    player.cardStates = {
      [id]: { extraData: { actionSpaceAttachments: [...others, farmland] } },
    }
  })
  expect(ok(s.takeAction(seat, 'farmland')).state.players[seat]!.resources.grain).toBe(0)
  const r = ok(s.commitSelectionChoice(seat, { tile: { row: 0, col: 3 } }))
  const [owner, opponent] = r.state.players
  expect(owner!.resources).toMatchObject({ grain: seat === 0 ? 1 : 0, food: 0 })
  expect(opponent!.resources.grain).toBe(0)
  expect(owner!.cardStates[id]!.extraData!.actionSpaceAttachments).toEqual(seat === 0 ? others : [...others, farmland])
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
