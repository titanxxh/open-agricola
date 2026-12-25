import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { loadTestCardImpls } from './_helpers/session-fixtures'
import { createLinkedSpaceUseLeaf } from '../../shared/cards/helpers/linked-space-use'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { ok } from './_helpers/single-card-session'

const id = 'F025_SlapdashRenovation'

it.each(['normal', 'linked', 'newborn', 'unrelated'])('recall %s', mode => {
  const session = mixedSession(14, (_, p) => {
    p.minorPlayed = [id, 'fixture']
    Object.assign(p.resources, { clay: 2, reed: 1 })
  })
  loadTestCardImpls(session, { fixture: { listeners: [{
    id: 'link', cardIds: ['fixture'], actionSpaces: ['grain-seeds'], phases: ['after'],
    handler: ctx => mode === 'linked' ? { sourceCard: 'fixture', flow: createLinkedSpaceUseLeaf({
      sourceCard: 'fixture', targetSpaceId: 'house-redevelopment', personUse: ctx.actionSpaceUse!.personUse!,
    }) } : undefined,
  }, {
    id: 'newborn', cardIds: ['fixture'], actions: ['renovate-house'], phases: ['after'],
    handler: () => mode === 'newborn' ? { sourceCard: 'fixture', flow: {
      type: 'leaf', actionId: 'family-growth', sourceCard: 'fixture', actionContext: { skipRoomCheck: true },
    } } : undefined,
  }] } })
  let r = session.takeAction(0, mode === 'linked' || mode === 'unrelated' ? 'grain-seeds' : 'house-redevelopment')
  for (let i = 0; i < 5 && r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice'; i++) r = resolveNonSkipChoice(session, r)
  ok(r)
  expect(r.state.players[0]!.houseType).toBe(mode === 'unrelated' ? 'wood' : 'clay')
  expect(r.state.actionSpaces.find(a => a.id === 'house-redevelopment')!.takenBy.map(w => w.workerId)).toEqual(mode === 'newborn' ? ['3'] : [])
  expect(r.state.actionSpaces.find(a => a.id === 'grain-seeds')!.takenBy.length).toBe(Number(mode === 'unrelated'))
})
