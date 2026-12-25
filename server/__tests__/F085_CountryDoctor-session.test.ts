import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playMinor } from './_helpers/card-regression-session'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const id = 'F085_CountryDoctor'

it.each(['ordinary', 'four', 'blocked', 'independent', 'short', 'used', 'already free'])('waive room %s', mode => {
  const sourceCard = 'H004_BuildingMaterial'
  const session = mixedSession(mode === 'blocked' ? 9 : 14, (_, p) => {
    p.occupationPlayed = mode === 'blocked' ? [id, 'E155_Visionary'] : [id]
    p.minorHand = mode === 'independent' || mode === 'already free' ? [sourceCard] : ['__test_placeholder__']
    p.fields = (mode === 'four' ? [1, 2, 3, 4] : [1, 2, 3]).map(col => ({ row: 0, col, stacks: col === 3 && mode === 'short' ? [] : [{ kind: 'grain', remaining: 1 }] }))
    if (mode === 'used') p.cardStates[id] = { flagged: true }
  })
  loadTestCardImpls(session, { [sourceCard]: { effect: { id: sourceCard, onBuy: () => ({
    type: 'leaf', sourceCard, actionId: 'family-growth', actionContext: { trueAction: true, skipRoomCheck: mode === 'already free' },
  }) } } })
  let r = session.state.players[0]!.minorHand.includes(sourceCard) ? playMinor(session, sourceCard) : session.takeAction(0, 'wish-children')
  if (mode === 'short' || mode === 'used' || mode === 'blocked') { expect(r.ok).toBe(false); return }
  if (r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice') r = resolveNonSkipChoice(session, r)
  expect(r.state.players[0]!.workers.filter(w => w.isActive)).toHaveLength(3)
  expect(!!r.state.players[0]!.cardStates[id]?.flagged).toBe(mode !== 'already free')
})
