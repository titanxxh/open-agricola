import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { createPaperKnifeSelection, paperKnifeCandidates } from '../../server/__tests__/_helpers/outcome-rehearsal-fixture'
import { getChoiceOptions } from '../../server/__tests__/_helpers/session-assertions'
import { requireActiveCardRegistry } from '../../shared/cards/active-registry'
import { writePrivateCardData } from '../../shared/cards/helpers/card-state'
import { GameCore } from '../../shared/session/session-core'

// Stage-one spike for #2094. Both commands only have access to the hypothetical Core.
const actor = 0
const candidate = 'D162_ClayFirer'
const payload = { cardIds: [...paperKnifeCandidates] }
const live = createPaperKnifeSelection()
const entry = { state: live.createCommandCheckpoint().state, sessionCursor: live.createSessionPrivateCursor() }
const registry = live.withCtx(() => requireActiveCardRegistry('Outcome Rehearsal benchmark'))
const rejection = live.commitSelectionChoice(actor, payload)
assert.equal(rejection.ok, false)
assert.equal(rejection.error, 'protectedObservationRejected')
const baseline = () => JSON.stringify([live.state, live.createSessionPrivateCursor(), live.cardWarnings])
const rejectedState = baseline()

function startCandidate() {
  const core = new GameCore({ stateOrSeed: entry, cardRegistry: registry.clone() })
  writePrivateCardData(core.state.players[actor]!, 'A003_PaperKnife', 'pick', candidate)
  return { core, id: crypto.randomUUID() }
}

type RehearsalChoice = { type: 'outcomeRehearsalChoice'; rehearsalId: string; actor: number; value: string }

function applyChoice(branch: ReturnType<typeof startCandidate>, command: RehearsalChoice) {
  if (command.rehearsalId !== branch.id || command.actor !== actor) throw new Error('Stale rehearsal choice')
  return branch.core.resolveChoice(actor, command.value)
}

function sample() {
  const start = performance.now()
  const branch = startCandidate()
  const forked = performance.now()
  try {
    const replayed = branch.core.commitSelectionChoice(actor, payload)
    const replayEnd = performance.now()
    assert.equal(replayed.ok, true, replayed.error)
    assert.equal(replayed.state.players[actor]!.cardStates.A003_PaperKnife?.privateData?.pick, candidate)
    assert.equal(replayed.state.players[actor]!.houseType, 'wood')
    const option = getChoiceOptions(replayed).find(option => option.value !== '__skip__')
    assert.ok(option)
    const command: RehearsalChoice = { type: 'outcomeRehearsalChoice', rehearsalId: branch.id, actor, value: option.value }
    const choiceStart = performance.now()
    const result = applyChoice(branch, command)
    const choiceEnd = performance.now()
    assert.equal(result.ok, true, result.error)
    assert.ok(result.state.players[actor]!.occupationPlayed.includes(candidate))
    assert.equal(result.state.players[actor]!.houseType, 'clay')
    assert.equal(result.state.rngTick, entry.state.rngTick)
    return {
      forkMs: forked - start,
      replayMs: replayEnd - forked,
      forkAndReplayMs: replayEnd - start,
      choiceMs: choiceEnd - choiceStart,
    }
  } finally {
    branch.core.dispose()
  }
}

function stats(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  const quantile = (fraction: number) => sorted[Math.ceil(sorted.length * fraction) - 1]!
  return { p50: quantile(0.50), p95: quantile(0.95), mean: values.reduce((a, b) => a + b, 0) / values.length }
}

const warmup = 1000
const count = 1000
const series = 5
console.log(JSON.stringify({ node: process.version, cpuList: readFileSync('/proc/self/status', 'utf8').match(/Cpus_allowed_list:\s*([^\n]+)/)?.[1], warmup, count, series }))
try {
  for (let i = 0; i < warmup; i++) sample()
  for (let run = 1; run <= series; run++) {
    const samples = Array.from({ length: count }, sample)
    console.log(JSON.stringify({
      run,
      forkMs: stats(samples.map(s => s.forkMs)),
      replayMs: stats(samples.map(s => s.replayMs)),
      forkAndReplayMs: stats(samples.map(s => s.forkAndReplayMs)),
      choiceMs: stats(samples.map(s => s.choiceMs)),
    }))
    assert.equal(baseline(), rejectedState)
  }
} finally {
  live.dispose()
}
