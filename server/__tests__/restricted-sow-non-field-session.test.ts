import { expect, it, onTestFinished } from 'vitest'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { sessionOptions } from './_helpers/card-regression-session'
import { confirmTurns } from './_helpers/classic-fl'
import { revealSpace } from './_helpers/classic-mixed-session'
import { setupMoorAudit } from './_helpers/moor-rules-audit'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const noTill = 'M111_NoTillFarming'
const permaculturist = 'CWM040_Permaculturist'
const forester = 'A115_ChiefForester'
const apiary = 'E023_Apiary'
const labourer = 'C120_AgriculturalLabourer'
const school = 'CWM078_FarmSchool'
const field = { row: 0, col: 0 }
const nonField = { row: 1, col: 3 }

function setup(round: number, source?: string) {
  const session = setupMoorAudit(3, round)
  onTestFinished(() => session.dispose())
  const owner = session.state.players[0]!
  owner.occupationPlayed = source === permaculturist ? [source] : []
  owner.minorPlayed = source === noTill ? [source] : []
  owner.fields = [{ ...field, stacks: [] }, { row: 0, col: 1, stacks: [{ kind: 'vegetable', remaining: 2 }] }]
  owner.resources.grain = 1
  return { session, owner }
}

it.each([
  [forester, noTill], [forester, permaculturist], [apiary, noTill], [apiary, permaculturist],
])('%s sows only the real field, never the non-field from %s', (grant, source) => {
  const { session, owner } = setup(7, source)
  if (grant === forester) {
    owner.occupationPlayed.push(forester)
    session.state.actionSpaces.find(space => space.id === 'forest')!.resources.wood = 3
  } else {
    owner.minorPlayed.push(apiary)
    owner.resources.vegetable = 1
    owner.occupationPlayed.push('A087_Conservator', 'A088_HedgeKeeper', 'B097_Scholar')
    if (source === noTill) owner.occupationPlayed.push('A100_Curator')
    for (const player of session.state.players) markAllWorkersUsed(session.state, player)
  }
  session.loadState(session.state)
  const offer = grant === forester ? session.takeAction(0, 'forest') : session.performRoundEnd()
  const pending = resolveNonSkipChoice(session, offer)
  expect(pending.ok, pending.error).toBe(true)
  if (grant === forester) {
    expect(pending.interaction.stateId === 'wait' && pending.interaction.request.kind).not.toBe('farm-select')
    expect(pending.state.players[0]!.resources.grain).toBe(0)
    expect(pending.state.players[0]!.fields[0]!.stacks[0]).toMatchObject({ kind: 'grain' })
    return
  }
  expect(pending.interaction).toMatchObject({
    stateId: 'wait', request: { kind: 'farm-select', farm: { farmType: 'sow', selectableFields: [{ tile: field, allowedCrops: grant === apiary ? ['grain', 'vegetable'] : ['grain'] }] } },
  })
  const rejected = session.commitSelectionChoice(0, { crops: [{ ...nonField, crop: 'grain' }] })
  expect(rejected.ok).toBe(false)
  expect(rejected.state.players[0]!.resources.grain).toBe(1)
  const sown = session.commitSelectionChoice(0, { crops: [{ ...field, crop: 'grain' }] })
  expect(sown.ok, sown.error).toBe(true)
  expect(sown.state.players[0]!.fields[0]!.stacks[0]).toMatchObject({ kind: 'grain' })
})

it.each([noTill, permaculturist, undefined])('pays Labourer once and counts the harvest with %s', (source) => {
  const { session, owner } = setup(4, source)
  owner.occupationPlayed.push(labourer)
  owner.minorPlayed.push(school)
  owner.occupationHand = ['CWM006_Borrower']
  owner.cardStates[labourer] = { counters: { clay: 8 } }
  owner.resources.clay = 0
  revealSpace(session.state, 'grain-utilization')
  session.loadState(session.state)
  const offer = session.takeAction(0, 'grain-utilization')
  const sow = sessionOptions(offer).find(option => option.value.includes('sow'))
  if (sow) expect(session.resolveChoice(0, sow.value).ok).toBe(true)
  const planted = session.commitSelectionChoice(0, { crops: [{ ...(source ? nonField : field), crop: 'grain' }] })
  expect(planted.ok, planted.error).toBe(true)
  confirmTurns(session, planted)
  for (const player of session.state.players) markAllWorkersUsed(session.state, player)
  const harvest = session.performRoundEnd()
  expect(harvest.ok, harvest.error).toBe(true)
  expect(harvest.state.players[0]!.resources).toMatchObject({ grain: 1, clay: 1 })
  expect(harvest.state.players[0]!.cardStates[labourer]!.counters?.clay).toBe(7)
  expect(harvest.state.harvestReapSummary?.[owner.id]).toMatchObject({
    resources: { grain: 1, vegetable: 1 }, grainFields: source ? 0 : 1, vegetableFields: 1,
  })
  expect(sessionOptions(harvest).some(option => option.sourceCard === school)).toBe(true)
})
