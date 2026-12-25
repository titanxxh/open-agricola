import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { playOccupation, bonusScore } from './_helpers/card-play-lifecycle'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { ok, goodsOf } from './_helpers/single-card-session'
import { getFarmyardTilePositions } from '../../shared/domain/farm'
import { registerAdHocAction } from '../../shared/actions/helpers/ad-hoc-action-registry'
import { commitFarmOperation } from '../../shared/domain/farm-operations'
import type { PlayerState } from '../../shared/contract/types'

const id = 'F135_HeadOfTheRevolution'

const fill = (p: PlayerState, gaps: number) => {
  p.fields = getFarmyardTilePositions(p).filter(t => t.col > 0 || !t.row)
    .slice(gaps).map(t => ({ ...t, stacks: [] }))
}

const both = 'card_fixture_fill-both'
registerAdHocAction({
  id: both, nameKey: 'actions.plow.name', descriptionKey: 'actions.plow.description', roundAvailable: 1,
  gainPerRound: {}, canBeExecutedByPlayer: () => true,
  execute: ({ state, eventSink }) => {
    const position = { row: 0, col: 0 }
    const farmOperations = state.players.slice(0, 2).map(p => commitFarmOperation(p, { kind: 'plow', position,
      preparedPlayer: { ...p, fields: [...p.fields, { ...position, stacks: [] }] } }, eventSink))
    return { type: 'ok', farmOperations }
  },
})

it.each([[5, 4], [8, 3], [11, 2], [13, 1], [14, 0]])('round %i gets %i wood and excludes a full farm', (round, wood) => {
  const session = mixedSession(round, (_, p, q) => {
    p.occupationHand = [id]
    fill(q, 0)
  }, 3)
  const r = playOccupation(session, id)
  expect(goodsOf(r).wood).toBe(wood)
  expect(r.state.players[0]!.cardStates[id]!.extraData!.eligible).toEqual([r.state.players[0]!.id, r.state.players[2]!.id])
})

it.each(['tied', 'one', 'already won'])('resolves first finishers together %s', mode => {
  const session = mixedSession(8, (s, p, q) => {
    const owner = s.players[2]!
    owner.occupationPlayed = [id]
    owner.cardStates[id] = { extraData: { eligible: [p.id, q.id, owner.id], winners: mode === 'already won' ? [owner.id] : undefined } }
    p.occupationPlayed = ['fixture']
    fill(p, 1)
    fill(q, mode === 'one' ? 2 : 1)
  }, 3)
  loadTestCardImpls(session, { fixture: { listeners: [{
    id: 'fixture', cardIds: ['fixture'], actionSpaces: ['grain-seeds'], phases: ['after'],
    handler: () => ({ flow: { type: 'leaf', actionId: both, sourceCard: 'fixture' } }),
  }] } })
  const r = ok(session.takeAction(0, 'grain-seeds'))
  expect([0, 1, 2].map(i => bonusScore(r, id, i))).toEqual(mode === 'already won' ? [0, 0, 3] : mode === 'one' ? [3, 0, 0] : [3, 3, 0])
})
