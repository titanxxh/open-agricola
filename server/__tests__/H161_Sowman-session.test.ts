import { expect, it } from 'vitest'
import { mixedSession } from './_helpers/classic-mixed-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'
import { confirmPlayerSwitch } from './_helpers/pending-confirms'
import { readCardExtraData } from '../../shared/cards/helpers/card-state'
import { goodsOf, ok } from './_helpers/single-card-session'

const id = 'H161_Sowman'

it.each(['non-field', 'two slots', 'two fields', 'no seed'])('opponent meeting place with %s', mode => {
  const dual = 'G071_DualField'
  const session = mixedSession(4, (_, p, q) => {
    p.minorHand = ['H004_BuildingMaterial']
    q.occupationPlayed = [id]
    q.minorPlayed = [mode === 'non-field' ? 'M111_NoTillFarming' : dual]
    if (mode === 'two fields') q.fields = [{ row: 0, col: 2, stacks: [] }]
    q.resources.grain = q.resources.vegetable = Number(mode !== 'no seed')
  })
  let r = session.takeAction(0, 'meeting-place')
  if (r.interaction.stateId === 'wait' && r.interaction.request.kind === 'confirm-player-switch') r = confirmPlayerSwitch(session)
  ok(r)
  if (!mode.startsWith('two')) {
    expect(r.interaction.playerIndex).toBe(0)
    expect(goodsOf(r, 1).grain).toBe(Number(mode !== 'no seed'))
    return
  }
  expect(r.interaction.playerIndex).toBe(1)
  r = resolveNonSkipChoice(session, r)
  expect(r.interaction).toMatchObject({ playerIndex: 1, request: { kind: 'farm-select' } })
  const first = { row: -1, col: 7071, crop: 'grain' as const }
  if (mode === 'two fields') expect(session.commitSelectionChoice(1, { crops: [first, { row: 0, col: 2, crop: 'vegetable' }] }).ok).toBe(false)
  r = session.commitSelectionChoice(1, { crops: mode === 'two fields' ? [first] : [first, { row: -1, col: 7072, crop: 'vegetable' }] })
  ok(r)
  expect(readCardExtraData(r.state.players[1]!, dual, 'cardFieldStacks')).toContainEqual({ crop: 'grain', remaining: 3 })
  expect(goodsOf(r, 1).vegetable).toBe(mode === 'two fields' ? 1 : 0)
})
