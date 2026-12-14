import { expect, it, onTestFinished } from 'vitest'
import { createWorkSession } from './_helpers/session-fixtures'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const COUNTRYMAN = 'D175_Countryman'
const PLAN = 'D002_DwellingPlan'
const HOUSE = 'house-redevelopment'
const GREENHOUSE = 'B171_GreenhouseBuilder'
const SPIRIT = 'D023_PioneeringSpirit'

function setup(space: string, playerCount = 2) {
  const session = createWorkSession({
    options: { playerCount },
    configure(state) {
      state.round = space === SPIRIT ? 4 : 6
      state.roundActionOrder = state.roundActionOrder.map((_, i) => i === 5 ? HOUSE : null)
      const owner = state.players[0]!
      owner.occupationPlayed = space === GREENHOUSE ? [COUNTRYMAN, GREENHOUSE] : [COUNTRYMAN]
      if (space === SPIRIT) owner.minorPlayed = [SPIRIT]
      owner.minorHand = [PLAN]
      owner.fields = [{ row: 0, col: 1, stacks: [] }, { row: 0, col: 2, stacks: [] }]
      Object.assign(owner.resources, { food: 5, grain: 2, clay: 2, reed: 2, stone: 2 })
    },
  })
  onTestFinished(() => session.dispose())
  return session
}

it.each([HOUSE, GREENHOUSE])('D175 offers one sow on %s and none for the subsequent Dwelling Plan', space => {
  const session = setup(space, 5)
  const offer = session.takeAction(0, space)
  expect(offer.interaction).toMatchObject({ sourceCard: COUNTRYMAN })
  expect(resolveNonSkipChoice(session, offer).interaction).toMatchObject({ request: { farm: { farmType: 'sow' } } })
  const improved = session.commitSelectionChoice(0, { crops: [{ row: 0, col: 1, crop: 'grain' }] })
  const plan = resolveNonSkipChoice(session, improved)
  expect(plan.interaction).toMatchObject({ sourceCard: PLAN })
  const result = resolveNonSkipChoice(session, plan)
  expect(result.ok, result.error).toBe(true)
  expect(result.state.players[0]).toMatchObject({
    houseType: 'stone', resources: { grain: 1 },
    fields: [{ stacks: [{ kind: 'grain', remaining: 3 }] }, { stacks: [] }],
  })
  expect(result.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
})

it.each([
  { space: SPIRIT, sow: true },
  { space: 'meeting-place', sow: false },
])('D175 checks whether $space itself provided the renovation', ({ space, sow }) => {
  const session = setup(space)
  let result = session.takeAction(0, space)
  if (space === 'meeting-place') {
    const plan = resolveNonSkipChoice(session, result)
    expect(plan.interaction).toMatchObject({ sourceCard: PLAN })
    result = resolveNonSkipChoice(session, plan)
  }
  expect(result.ok, result.error).toBe(true)
  expect(result.state.players[0]!.houseType).toBe('clay')
  expect(result.interaction).toMatchObject(sow
    ? { sourceCard: COUNTRYMAN, request: { kind: 'choice' } }
    : { request: { kind: 'confirm-next-player' } })
})
