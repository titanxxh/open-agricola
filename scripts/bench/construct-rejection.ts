import assert from 'node:assert/strict'
import { mock } from 'node:test'
import { performance } from 'node:perf_hooks'
import { createWorkSession } from '../../server/__tests__/_helpers/session-fixtures'
import { getChoiceOptions } from '../../server/__tests__/_helpers/session-assertions'
import { confirmPlayerSwitch } from '../../server/__tests__/_helpers/pending-confirms'
import { PaymentSolver } from '../../shared/actions/payment'

const helper = '__TEST_construct_helper__'
const adjacent = [{ row: 0, col: 0 }, { row: 1, col: 1 }, { row: 2, col: 1 }]

function prepare(discounted: boolean) {
  const session = createWorkSession({
    seed: 7,
    configure(state) {
      state.round = 6
      const actor = state.players[0]!
      actor.houseType = 'clay'
      actor.minorPlayed.push('D014_HammerCrusher')
      actor.resources.stone = discounted ? 4 : 3
      if (discounted) {
        actor.resources.wood = 2
        actor.minorPlayed.push('D015_ClaySupports', 'A014_CarpentersHammer')
      }
      state.players[1]!.occupationPlayed.push(helper)
    },
    cardImpls: {
      [helper]: { listeners: [{
        id: helper, cardIds: [helper], actions: ['construct'], scope: 'opponent', phases: ['isDoable'],
        handler: ctx => ctx.actionContext?.skipBeforeTriggers === true ? undefined : { doable: true },
      }, {
        id: helper + '_before', cardIds: [helper], actions: ['construct'], scope: 'opponent', phases: ['before'],
        handler: ctx => ({
          sourceCard: helper,
          flow: {
            type: 'leaf', actionId: 'gain', optional: true, sourceCard: helper,
            params: { clay: discounted ? 1 : 3, reed: discounted ? 0 : 1, recipientPlayerId: ctx.triggerPlayer!.id },
          },
        }),
      }] },
    },
  })
  let response = session.takeAction(0, 'house-redevelopment')
  for (const seat of [0, 1]) {
    const accept = getChoiceOptions(response).find(option => option.value !== '__skip__')
    assert.ok(accept, response.error)
    response = session.resolveChoice(seat, accept.value)
    while (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'confirm-player-switch') {
      response = confirmPlayerSwitch(session)
    }
  }
  const { interaction } = response
  assert.ok(interaction.stateId === 'wait' && interaction.request.kind === 'farm-select')
  assert.equal(interaction.request.farm.farmType, 'room')
  assert.ok(!interaction.allowedCommands.includes('undoStep') && !interaction.allowedCommands.includes('undoAction'))
  return session
}

function trial(discounted: boolean, probes = () => 0) {
  const session = prepare(discounted)
  function measure<T>(run: () => T, count = 1) {
    const before = probes()
    const start = performance.now()
    let result = run()
    for (let i = 1; i < count; i++) result = run()
    return { us: (performance.now() - start) * 1000 / count, checks: (probes() - before) / count, result }
  }

  const initial = measure(() => session.getInteraction(), 30)
  const submit = (i: number) => measure(() => session.commitSelectionChoice(0, { rooms: [adjacent[i]!] }))
  const first = submit(0)
  assert.equal(first.result.error, 'commandRejected')
  const rejected = measure(() => session.getInteraction(), 30)
  const second = submit(1)
  assert.equal(second.result.error, 'commandRejected')
  const last = submit(2)
  if (discounted) {
    assert.equal(last.result.error, 'commandRejected')
    const pair = session.commitSelectionChoice(0, { rooms: [adjacent[0]!, { row: 0, col: 1 }] })
    assert.ok(pair.ok, pair.error)
  } else {
    assert.ok(last.result.ok, last.result.error)
  }
  assert.equal(session.state.players[0]!.houseType, 'stone')
  assert.equal(session.state.players[0]!.rooms, discounted ? 4 : 2)
  session.dispose()
  const three = { us: first.us + second.us + last.us, checks: first.checks + second.checks + last.checks }
  return { initial, rejected, first, last, three }
}

for (const discounted of [false, true]) {
  const spy = mock.method(PaymentSolver, 'canAffordRooms')
  const counts = trial(discounted, () => spy.mock.calls.filter(call => call.arguments[2] === 2).length)
  spy.mock.restore()
  const samples = new Map<string, number[]>()
  for (let i = -25; i < 100; i++) {
    const run = trial(discounted)
    if (i < 0) continue
    for (const [query, { us }] of Object.entries(run)) {
      const times = samples.get(query) ?? []
      times.push(us)
      samples.set(query, times)
    }
  }
  for (const [query, times] of samples) {
    times.sort((a, b) => a - b)
    const checks = counts[query as keyof typeof counts].checks
    console.log(JSON.stringify({ discounted, query, checks, samples: times.length, medianUs: times[Math.floor(times.length / 2)]! }))
  }
}
