import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { ok, goodsOf } from './_helpers/single-card-session'

const id = 'H057_LoveLetters'

it('records the round when played', () => {
  const session = mixedSession(6, (_, p) => {
    p.minorHand = [id]
    p.minorPlayed = ['a', 'b']
  })
  expect(playMinor(session, id).state.players[0]!.cardStates[id]?.extraData?.played).toBe(6)
})

it.each([[0, 0], [1, 2], [2, 3], [3, 5], [4, 0], [-1, 0]])('two growths at offset %i give only %i food', (offset, food) => {
  const sourceCard = 'H004_BuildingMaterial'
  const session = mixedSession(10, (_, p) => {
    p.minorPlayed = [id]
    p.minorHand = [sourceCard]
    p.cardStates[id] = { extraData: { played: 10 - Math.abs(offset), paid: 9 } }
  })
  loadTestCardImpls(session, { [sourceCard]: { effect: { id: sourceCard, onBuy: () => ({
    type: 'seq', children: [1, 2].map(() => ({
      type: 'leaf', actionId: 'family-growth', sourceCard, actionContext: { trueAction: offset >= 0, skipRoomCheck: true },
    })),
  }) } } })
  const r = ok(playMinor(session, sourceCard))
  expect(r.state.players[0]!.workers.filter(w => w.isActive)).toHaveLength(4)
  expect(goodsOf(r).food).toBe(10 + food)
})
