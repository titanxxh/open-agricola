import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation } from './_helpers/card-regression-session'
import { getOwnOrdinaryFenceReserveCount } from '../../shared/domain/supply-tokens'

const id = 'F088_FenceDealer'

const edges = ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2']

it.each([2, 3, 15])('reserve %i before play', reserve => {
  const session = mixedSession(6, (_, p) => {
    p.occupationHand = [id]
    p.supplyTokensConsumed = { fence: 15 - reserve }
  })
  const p = playOccupation(session, id).state.players[0]!
  expect(p.occupationPlayed.includes(id)).toBe(reserve >= 3)
  expect(session.withCtx(() => getOwnOrdinaryFenceReserveCount(p))).toBe(reserve < 3 ? reserve : reserve - 3)
})

it.each([false, true])('four edges with free fences %s', free => {
  const session = mixedSession(6, (_, p) => {
    p.occupationPlayed = free ? [id, 'A088_HedgeKeeper'] : [id]
    p.resources.wood = free ? 1 : 2
  })
  expect(session.takeAction(0, 'fencing').ok).toBe(true)
  const r = session.commitSelectionChoice(0, { edges, palisadeEdges: [] })
  expect(r.ok, r.error).toBe(true)
  expect(r.state.players[0]!.fenceSegments).toHaveLength(4)
  expect(r.state.players[0]!.resources.wood).toBe(0)
})

it('automatically applies the maximum discount when four wood are available', () => {
  const session = mixedSession(6, (_, p) => {
    p.occupationPlayed = [id]
    p.resources.wood = 4
  })
  expect(session.takeAction(0, 'fencing').ok).toBe(true)
  const r = session.commitSelectionChoice(0, { edges, palisadeEdges: [] })
  expect(r.ok, r.error).toBe(true)
  expect(r.state.players[0]!.resources.wood).toBe(2)
  expect(r.state.players[0]!.fenceSegments).toHaveLength(4)
  expect(r.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})
