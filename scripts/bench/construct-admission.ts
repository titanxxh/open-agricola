import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { createWorkSession } from '../../server/__tests__/_helpers/session-fixtures'
import { getChoiceOptions } from '../../server/__tests__/_helpers/session-assertions'
import { canAffordMultipleRooms, constructAction, constructFarmSelection } from '../../shared/actions/effects/construct'
import { PaymentSolver } from '../../shared/actions/payment'
import { emptyResources } from '../../shared/contract/state-constants'
import type { Resource } from '../../shared/contract/types'

const scenarios = {
  poor: { wood: 4, reed: 2 },
  ordinary: { wood: 10, reed: 4 },
  batch: { reed: 2 },
  alternatives: { clay: 6, reed: 4, wood: 2 },
}
type Scenario = keyof typeof scenarios
const rooms = [{ row: 1, col: 1 }, { row: 2, col: 1 }]

function prepare(name: Scenario) {
  return createWorkSession({
    seed: 1636,
    options: { playerCount: 2 },
    configure(state) {
      state.round = 7
      const player = state.players[0]!
      player.resources = { ...emptyResources, ...scenarios[name] }
      player.minorPlayed = name === 'batch' ? ['A014_CarpentersHammer'] : []
      player.occupationPlayed = name === 'batch' ? ['B126_Carpenter', 'C122_Bricklayer']
        : name === 'alternatives' ? ['B126_Carpenter', 'A123_FrameBuilder'] : []
      player.houseType = player.occupationPlayed.length ? 'clay' : 'wood'
    },
  })
}

function report(name: Scenario, query: string, samples: number[], calls: number) {
  samples.sort((a, b) => a - b)
  const medianUs = samples[Math.floor(samples.length / 2)]! * 1000
  console.log(JSON.stringify({ name, query, calls, medianUs }))
}

function probes(name: Scenario) {
  const session = prepare(name)
  session.withCtx(() => {
    const state = session.state
    const player = state.players[0]!
    const space = state.actionSpaces.find(s => s.id === 'farm-expansion')!
    const ctx = { state, player, space, actionHooks: session.actionHooks }
    const { maxSelections } = constructFarmSelection(ctx)
    assert.equal(maxSelections, 13)
    for (const [query, run] of [
      ['start', () => constructAction.costPreview!.canExecute!(ctx)],
      ['multiple', () => canAffordMultipleRooms(ctx, maxSelections)],
    ] as const) {
      for (const cold of [true, false]) {
        const samples: number[] = []
        const calls = cold ? 60 : 200
        for (let batch = -30; batch < 25; batch++) {
          let accepted = 0
          const start = performance.now()
          for (let i = 0; i < calls; i++) {
            if (cold) PaymentSolver.clearCache()
            if (run()) accepted++
          }
          const elapsed = performance.now() - start
          assert.equal(accepted, name === 'poor' ? 0 : calls)
          if (batch >= 0) samples.push(elapsed / calls)
        }
        report(name, query + (cold ? '-cold' : '-warm'), samples, samples.length * calls)
      }
    }
  })
  session.dispose()
}

function construction(name: Scenario) {
  const samples: number[] = []
  for (let i = -20; i < 80; i++) {
    const session = prepare(name)
    PaymentSolver.clearCache()
    const start = performance.now()
    const available = session.getActionAvailability(0)['farm-expansion']
    let result = session.takeAction(0, 'farm-expansion')
    assert.ok(result.ok, result.error)
    const branch = getChoiceOptions(result).find(o => o.labelKey === 'actions.construct.name')
    if (branch) result = session.resolveChoice(0, branch.value)
    assert.ok(result.ok && result.interaction.stateId === 'wait' && result.interaction.request.kind === 'farm-select')
    result = session.commitSelectionChoice(0, { rooms })
    const payment = getChoiceOptions(result).find(o => o.value.startsWith('pay:room:'))
    if (name === 'alternatives') assert.ok(payment)
    if (payment) result = session.resolveChoice(0, payment.value)
    const elapsed = performance.now() - start
    assert.ok(available && result.ok, result.error)
    const player = result.state.players[0]!
    assert.equal(player.rooms, 4)
    const remaining: Resource = { ...emptyResources }
    if (name === 'alternatives') remaining.clay = 4
    assert.deepEqual(player.resources, remaining)
    if (i >= 0) samples.push(elapsed)
    session.dispose()
  }
  report(name, 'session', samples, samples.length)
}

for (const name of Object.keys(scenarios) as Scenario[]) {
  probes(name)
  if (name !== 'poor') construction(name)
}
