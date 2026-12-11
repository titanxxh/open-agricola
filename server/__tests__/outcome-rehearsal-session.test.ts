import assert from 'node:assert/strict'
import { describe, expect, it, onTestFinished } from 'vitest'
import type { ActionFlow } from '../../shared/contract/types'
import { rollAndCacheCardPick } from '../../shared/cards/helpers/card-random'
import type { CardImpl } from '../../shared/cards/registry'
import { gainLeaf } from '../../shared/cards/helpers/pay-gain-node'
import { serializeSessionSnapshot } from '../../shared/session/serialization'
import { GameSession } from '../game/authoritative-session'
import { createPaperKnifeSelection, paperKnifeCandidates } from './_helpers/outcome-rehearsal-fixture'
import { getChoiceOptions } from './_helpers/session-assertions'
import { loadTestCardImpls } from './_helpers/session-fixtures'

type Result = ReturnType<GameSession['applyOutcomeRehearsalCommand']>
type Active = Extract<Result, { status: 'active' }>
type Command = Parameters<GameSession['applyOutcomeRehearsalCommand']>[1]['command']

function command(session: GameSession, id: string, command: Command, playerIndex = 0) {
  return session.applyOutcomeRehearsalCommand(playerIndex, { type: 'outcomeRehearsal', rehearsalId: id, command })
}

function active(result: Result, position: number): Active {
  expect(result).toMatchObject({ status: 'active', candidate: paperKnifeCandidates[position - 1], position, total: 3 })
  assert.ok(result.status === 'active')
  return result
}

function confirmPassed(session: GameSession, result: Result) {
  assert.ok(result.status === 'passed')
  return command(session, result.id, { type: 'nextCandidate' })
}

function choices(branch: Active) {
  const interaction = branch.response.interaction
  assert.ok(interaction.stateId === 'wait' && interaction.request.kind === 'choice')
  return interaction.request.options
}

function playOccupation(session: GameSession, branch: Active) {
  const play = choices(branch).find(o => o.sourceCard === 'A003_PaperKnife' && o.value !== '__skip__')
  assert.ok(play)
  return command(session, branch.id, { type: 'choice', value: play.value })
}

function rejectSelection(session: GameSession, cardIds = paperKnifeCandidates) {
  expect(session.commitSelectionChoice(0, { cardIds: [...cardIds] })).toMatchObject({
    ok: false, error: 'protectedObservationRejected',
  })
  const offer = session.getOutcomeRehearsalOffer(0)
  assert.ok(offer)
  return offer
}

function liveSnapshot(session: GameSession) {
  const response = session.getState()
  return JSON.stringify({
    snapshot: serializeSessionSnapshot(session.state, session),
    interaction: response.interaction,
    scores: response.scores,
    warnings: session.cardWarnings,
  })
}

function allCandidatesGiveClay(session: GameSession) {
  loadTestCardImpls(session, {
    E105_Pioneer: { effect: { id: 'E105_Pioneer', onBuy: () => gainLeaf('E105_Pioneer', { clay: 2 }) } },
  })
}

describe('Outcome Rehearsal', () => {
  it('replays only the winning A003_PaperKnife occupation and completes the mandatory renovation', () => {
    const session = createPaperKnifeSelection()
    onTestFinished(() => session.dispose())
    allCandidatesGiveClay(session)
    const offer = rejectSelection(session)
    const baseline = liveSnapshot(session)
    const tick = session.state.rngTick ?? 0
    const eventCount = session.state.events.length
    let result: Result = session.startOutcomeRehearsal(0, offer.id)
    const ids = new Set<string>()
    for (const index of paperKnifeCandidates.keys()) {
      const branch = active(result, index + 1)
      ids.add(branch.id)
      expect(liveSnapshot(session)).toBe(baseline)
      expect(command(session, branch.id, { type: 'nextCandidate' }).status).toBe('rejected')
      result = playOccupation(session, branch)
      expect(result).toMatchObject({ status: 'passed', candidate: branch.candidate, position: index + 1 })
      expect(liveSnapshot(session)).toBe(baseline)
      expect(command(session, branch.id, { type: 'undoStep' }).status).toBe('rejected')
      expect(command(session, branch.id, { type: 'nextCandidate' }, 1).status).toBe('rejected')
      result = confirmPassed(session, result)
      expect(command(session, branch.id, { type: 'nextCandidate' }).status).toBe('rejected')
    }
    expect(ids.size).toBe(3)
    assert.ok(result.status === 'completed')
    const { state, interaction, scores } = result.response
    expect(state.rngTick).toBe(tick + 1)
    expect(state.players[0]).toMatchObject({
      houseType: 'clay', resources: { wood: 0, clay: 0, reed: 0 },
      cardStates: { A003_PaperKnife: { privateData: { pick: 'D162_ClayFirer' } } },
    })
    const realEvents = state.events.slice(eventCount)
    expect(realEvents.filter(e => e.type === 'card.played').map(e => e.cardId)).toEqual(['D162_ClayFirer'])
    expect(realEvents).toContainEqual(expect.objectContaining({ type: 'resource.paid', resources: { wood: 1, clay: 2 } }))
    expect(realEvents.filter(e => e.type === 'farm.renovated')).toHaveLength(1)
    expect(interaction).toMatchObject({ stateId: 'wait', request: { kind: 'confirm-next-player' } })
    expect(scores?.[0]?.categories.find(c => c.key === 'clayRooms')?.total).toBe(2)
    expect(session.cardWarnings).toEqual([])
  })

  it('preloads the rehearsed A003_PaperKnife pick over a pick left by an earlier play', () => {
    const session = createPaperKnifeSelection()
    onTestFinished(() => session.dispose())
    allCandidatesGiveClay(session)
    session.state.players[0]!.cardStates.A003_PaperKnife = { privateData: { pick: 'A096_TaskArtisan' } }
    const tick = session.state.rngTick ?? 0
    let result: Result = session.startOutcomeRehearsal(0, rejectSelection(session).id)
    for (const index of paperKnifeCandidates.keys()) {
      const branch = active(result, index + 1)
      expect(branch.response.state.players[0]!.cardStates.A003_PaperKnife?.privateData?.pick).toBe(branch.candidate)
      result = confirmPassed(session, playOccupation(session, branch))
    }
    assert.ok(result.status === 'completed')
    expect(result.response.state.rngTick).toBe(tick + 1)
    expect(result.response.state.players[0]!.occupationPlayed).toContain('D162_ClayFirer')
    expect(result.response.state.players[0]!.cardStates.A003_PaperKnife?.privateData?.pick).toBe('D162_ClayFirer')
    expect(session.cardWarnings).toEqual([])
  })

  it('opens each candidate sealed by its preloaded pick, as the real draw seals the live session', () => {
    const session = createPaperKnifeSelection()
    onTestFinished(() => session.dispose())
    allCandidatesGiveClay(session)
    const offer = rejectSelection(session)
    expect(session.state.pendingUndoBoundary).not.toBe(true)
    let result: Result = session.startOutcomeRehearsal(0, offer.id)
    for (const index of paperKnifeCandidates.keys()) {
      const branch = active(result, index + 1)
      expect(branch.response.state.pendingUndoBoundary).toBe(true)
      expect(branch.response.interaction.allowedCommands).toEqual(['resolveChoice', 'takeAnytimeAction'])
      expect(branch.response).toMatchObject({ historyLength: 0, hasActionStartSnapshot: false })
      expect(command(session, branch.id, { type: 'undoStep' }).status).toBe('rejected')
      expect(session.state.pendingUndoBoundary).not.toBe(true)
      result = confirmPassed(session, playOccupation(session, branch))
    }
    assert.ok(result.status === 'completed')
    const back = session.undoStep()
    expect(back.ok, back.error).toBe(true)
    expect(back.interaction).toMatchObject({ stateId: 'wait', sourceCard: 'A003_PaperKnife' })
    expect(back.state.pendingUndoBoundary).toBe(true)
    expect(back.state.players[0]!.cardStates.A003_PaperKnife?.privateData?.pick).toBe('D162_ClayFirer')
    expect(session.undoStep()).toMatchObject({ ok: false, error: 'cannot undo past boundary' })
  })

  it('finishes the winning path when the opponent renames themselves between candidates', () => {
    const session = createPaperKnifeSelection()
    onTestFinished(() => session.dispose())
    allCandidatesGiveClay(session)
    const offer = rejectSelection(session)
    const first = active(session.startOutcomeRehearsal(0, offer.id), 1)
    const second = active(confirmPassed(session, playOccupation(session, first)), 2)
    session.updatePlayerName(1, 'New name')
    const third = active(confirmPassed(session, playOccupation(session, second)), 3)
    const result = confirmPassed(session, playOccupation(session, third))
    assert.ok(result.status === 'completed')
    expect(result.response.state.players[0]!.houseType).toBe('clay')
    expect(result.response.state.players[0]!.occupationPlayed).toContain('D162_ClayFirer')
    expect(result.response.state.players[1]!.name).toBe('New name')
    expect(session.cardWarnings).toEqual([])
  })

  it('continues the active candidate when the opponent repeats the same saved seat preferences', () => {
    const session = createPaperKnifeSelection()
    onTestFinished(() => session.dispose())
    const preferences = { autoResolveIndependentReactions: false }
    expect(session.setPlayerPreferences(1, preferences).ok).toBe(true)
    const offer = rejectSelection(session)
    const first = active(session.startOutcomeRehearsal(0, offer.id), 1)
    const before = liveSnapshot(session)
    expect(session.setPlayerPreferences(1, { ...preferences }).ok).toBe(true)
    expect(liveSnapshot(session)).toBe(before)
    active(confirmPassed(session, playOccupation(session, first)), 2)
  })

  it('names E105_Pioneer when its single clay cannot fund renovation and restores the prior pending', () => {
    const session = createPaperKnifeSelection()
    onTestFinished(() => session.dispose())
    const offer = rejectSelection(session)
    const baseline = liveSnapshot(session)
    const first = active(session.startOutcomeRehearsal(0, offer.id), 1)
    const second = active(confirmPassed(session, playOccupation(session, first)), 2)
    const third = active(confirmPassed(session, playOccupation(session, second)), 3)
    const resources = active(playOccupation(session, third), 3)
    const gainClay = choices(resources).find(o =>
      o.effectPreview?.kind === 'resourceExchange' && o.effectPreview.resourcesGained?.clay === 1)
    assert.ok(gainClay)
    expect(command(session, resources.id, { type: 'choice', value: gainClay.value })).toMatchObject({
      status: 'failed', candidate: 'E105_Pioneer',
    })
    expect(liveSnapshot(session)).toBe(baseline)
    expect(session.startOutcomeRehearsal(0, offer.id).status).toBe('rejected')
    const retry = session.getOutcomeRehearsalOffer(0)
    assert.ok(retry)
    active(session.startOutcomeRehearsal(0, retry.id), 1)
  })

  it('keeps the rejected command and candidate choices private across wrong seats, stale ids, recovery and abandonment', () => {
    const session = createPaperKnifeSelection()
    onTestFinished(() => session.dispose())
    const offer = rejectSelection(session)
    const baseline = liveSnapshot(session)
    const viewerPayloads = () => [[], [session.state.players[1]!.id]].map(ids =>
      JSON.stringify(session.buildSyncPayload(session.getState(), ids)))
    const before = viewerPayloads()
    expect(session.getOutcomeRehearsalOffer(1)).toBeUndefined()
    expect(session.startOutcomeRehearsal(1, offer.id).status).toBe('rejected')
    expect(session.startOutcomeRehearsal(0, 'unknown-offer').status).toBe('rejected')
    const first = active(session.startOutcomeRehearsal(0, offer.id), 1)
    expect(first.response.state).not.toHaveProperty('gameSeed')
    expect(first.response.state.players[1]!.occupationHand).not.toContain('__test_placeholder__')
    expect(first.response.state.players[0]!.cardStates.A003_PaperKnife?.privateData?.pick).toBe('D162_ClayFirer')
    const play = choices(first).find(o => o.value !== '__skip__')!
    const choice = { type: 'choice', value: play.value } as const
    expect(command(session, 'forged', choice).status).toBe('rejected')
    expect(command(session, first.id, choice, 1).status).toBe('rejected')
    const second = active(confirmPassed(session, command(session, first.id, choice)), 2)
    expect(command(session, first.id, choice).status).toBe('rejected')
    expect(viewerPayloads()).toEqual(before)
    expect(liveSnapshot(session)).toBe(baseline)
    const restored = new GameSession({ state: session.createCommandCheckpoint().state, sessionCursor: session.createSessionPrivateCursor() })
    onTestFinished(() => restored.dispose())
    expect(restored.getOutcomeRehearsalOffer(0)).toBeUndefined()
    expect(command(restored, second.id, choice).status).toBe('rejected')
    expect(restored.getState().interaction).toEqual(session.getState().interaction)
    expect(command(session, second.id, { type: 'abandon' }).status).toBe('abandoned')
    expect(command(session, second.id, choice).status).toBe('rejected')
    expect(liveSnapshot(session)).toBe(baseline)
    expect(session.startOutcomeRehearsal(0, offer.id).status).toBe('rejected')
    const retry = session.getOutcomeRehearsalOffer(0)
    assert.ok(retry)
    active(session.startOutcomeRehearsal(0, retry.id), 1)
  })

  it('drops the candidate on actor disconnect without changing the live session', () => {
    const session = createPaperKnifeSelection()
    onTestFinished(() => session.dispose())
    const offer = rejectSelection(session)
    const baseline = liveSnapshot(session)
    const first = active(session.startOutcomeRehearsal(0, offer.id), 1)
    session.resetOutcomeRehearsal(1)
    const second = active(confirmPassed(session, playOccupation(session, first)), 2)
    session.resetOutcomeRehearsal(0)
    expect(command(session, second.id, { type: 'choice', value: 'confirm' }).status).toBe('rejected')
    expect(session.getOutcomeRehearsalOffer(0)).toBeUndefined()
    expect(liveSnapshot(session)).toBe(baseline)
  })

  it('invalidates the offer once the actor leaves the restored selection', () => {
    const session = createPaperKnifeSelection()
    onTestFinished(() => session.dispose())
    const offer = rejectSelection(session)
    const payment = session.undoStep()
    expect(payment).toMatchObject({ ok: true, interaction: { promptKey: 'prompt.selectPayment' } })
    expect(session.startOutcomeRehearsal(0, offer.id).status).toBe('rejected')
    expect(session.getOutcomeRehearsalOffer(0)).toBeUndefined()
  })

  it.each(['undoStep', 'undoAction'] as const)('limits %s to the current candidate', (type) => {
    const session = createPaperKnifeSelection()
    onTestFinished(() => session.dispose())
    const offer = rejectSelection(session)
    const first = active(session.startOutcomeRehearsal(0, offer.id), 1)
    const second = active(confirmPassed(session, playOccupation(session, first)), 2)
    const third = active(confirmPassed(session, playOccupation(session, second)), 3)
    const undo = { type }
    const resources = active(playOccupation(session, third), 3)
    expect(third.response.state.log).toEqual([])
    expect(resources.response.state.log.map(entry => entry.key)).toContain('log.playOccupation')
    const initial = active(command(session, resources.id, undo), 3)
    expect(initial.response.state.log).toEqual(third.response.state.log)
    expect(choices(initial)).toEqual(choices(third))
    const atBoundary = command(session, initial.id, undo)
    if (atBoundary.status === 'active') {
      expect(choices(atBoundary)).toEqual(choices(third))
    } else {
      expect(atBoundary.status).toBe('rejected')
    }
    expect(choices(active(playOccupation(session, initial), 3))).toEqual(choices(resources))
  })

  it('records an anytime purchase and automatically uses it when that candidate is drawn', () => {
    const session = createPaperKnifeSelection()
    onTestFinished(() => session.dispose())
    loadTestCardImpls(session, { D122_ClayCarrier: { effect: { id: 'D122_ClayCarrier', onBuy: () => undefined } } })
    allCandidatesGiveClay(session)
    const cardIds = ['D122_ClayCarrier', 'D162_ClayFirer', 'E105_Pioneer']
    const offer = rejectSelection(session, cardIds)
    const first = session.startOutcomeRehearsal(0, offer.id)
    assert.ok(first.status === 'active' && first.candidate === 'D122_ClayCarrier')
    const trade = playOccupation(session, first)
    assert.ok(trade.status === 'active' && trade.candidate === 'D122_ClayCarrier')
    expect(first.response.state.log).toEqual([])
    expect(trade.response.state.log.map(entry => entry.key)).toContain('log.playOccupation')
    const purchase = trade.response.interaction.anytimeActions.find(action => action.sourceCard === 'D122_ClayCarrier')
    assert.ok(purchase)
    const passed = command(session, trade.id, { type: 'anytime', actionId: purchase.id })
    expect(passed).toMatchObject({ status: 'passed', position: 1, candidate: 'D122_ClayCarrier' })
    assert.ok(passed.status === 'passed')
    expect(passed.response.state.log.map(entry => entry.key)).toEqual(expect.arrayContaining([
      'log.playOccupation', 'log.cardEffectPay', 'log.cardEffectGain',
    ]))
    const second = confirmPassed(session, passed)
    assert.ok(second.status === 'active' && second.candidate === 'D162_ClayFirer')
    const third = active(confirmPassed(session, playOccupation(session, second)), 3)
    const result = confirmPassed(session, playOccupation(session, third))
    assert.ok(result.status === 'completed')
    const { state } = result.response
    expect(state.players[0]!.occupationPlayed).toContain('D122_ClayCarrier')
    expect(state.players[0]!.resources.food).toBe(1)
    if (state.players[0]!.houseType === 'wood') {
      expect(session.resolveChoice(0, 'continue').state.players[0]!.houseType).toBe('clay')
    }
    expect(session.cardWarnings).toEqual([])
  })

  const draw: ActionFlow = {
    type: 'leaf', actionId: 'draw-ordinary-cards', sourceCard: 'D162_ClayFirer',
    params: { cardType: 'minor', count: 1 }, actionContext: { cardType: 'minor', count: 1 },
  }
  const handoff: ActionFlow = {
    type: 'leaf', actionId: 'emit-choice', sourceCard: 'D162_ClayFirer', targetPlayerId: 'p2',
    params: { requiresExplicitChoice: true, options: [
      { value: 'one', labelKey: 'actions.gain.name' }, { value: 'two', labelKey: 'actions.pay.name' },
    ] },
  }

  it.each([{ kind: 'an opponent decision', flow: handoff }, { kind: 'a fresh deck draw', flow: draw }])(
    'fails privately on $kind', ({ flow }) => {
      const session = createPaperKnifeSelection()
      onTestFinished(() => session.dispose())
      loadTestCardImpls(session, { D162_ClayFirer: { effect: { id: 'D162_ClayFirer', onBuy: () => flow } } })
      const offer = rejectSelection(session)
      const baseline = liveSnapshot(session)
      const first = active(session.startOutcomeRehearsal(0, offer.id), 1)
      expect(playOccupation(session, first)).toEqual({ status: 'failed', candidate: 'D162_ClayFirer' })
      expect(liveSnapshot(session)).toBe(baseline)
    },
  )

  function replaceBeforePayment(session: GameSession) {
    const payments = session.undoStep()
    const food = getChoiceOptions(payments).find(o => o.effectPreview?.kind === 'payment' && o.effectPreview.resourcesPaid?.food === 1)
    assert.ok(food)
    return food.value
  }

  it('does not offer Outcome Rehearsal for a rejected ordinary deck draw', () => {
    const session = createPaperKnifeSelection()
    onTestFinished(() => session.dispose())
    const payment = replaceBeforePayment(session)
    expect(session.state.ordinaryCardDecks.minor.length).toBeGreaterThan(0)
    loadTestCardImpls(session, { A003_PaperKnife: { effect: { id: 'A003_PaperKnife', onBuy: () => draw } } })
    const deckBefore = [...session.state.ordinaryCardDecks.minor]
    expect(session.resolveChoice(0, payment)).toMatchObject({ ok: false, error: 'protectedObservationRejected' })
    expect(session.state.ordinaryCardDecks.minor).toEqual(deckBefore)
    expect(session.getOutcomeRehearsalOffer(0)).toBeUndefined()
  })

  it.each([{ seed: 4233, extraRoll: false }, { seed: 4236, extraRoll: true }])(
    'keeps the same first draw offer when the original command conditionally draws again (seed $seed)', ({ seed, extraRoll }) => {
      const session = createPaperKnifeSelection(seed)
      onTestFinished(() => session.dispose())
      const payment = replaceBeforePayment(session)
      const candidates = ['D162_ClayFirer', 'D122_ClayCarrier']
      const actual: string[] = []
      loadTestCardImpls(session, { A003_PaperKnife: { effect: {
        id: 'A003_PaperKnife',
        onBuy: () => ({
          type: 'leaf', sourceCard: 'A003_PaperKnife', actionId: 'emit-choice',
          params: { requiresExplicitChoice: true, options: [{ value: 'attempt', labelKey: 'actions.lessons.name' }] },
        }),
        resolveChoice: (state, player, choice, ctx) => {
          if (choice !== 'attempt') return
          const pick = rollAndCacheCardPick(state, player, 'A003_PaperKnife', 'first', candidates,
            ctx.reportProtectedObservation, 'player-private')
          actual.push(pick)
          if (pick === 'D122_ClayCarrier') {
            rollAndCacheCardPick(state, player, 'A003_PaperKnife', 'second', ['wood', 'stone'],
              ctx.reportProtectedObservation, 'player-private')
            actual.push('second')
          }
          state.pendingUndoBoundary = true
          return { type: 'leaf', actionId: 'occupation', optional: true, sourceCard: 'A003_PaperKnife',
            params: { exactCost: {}, allowedCards: [pick] } }
        },
      } } })
      const prompt = session.resolveChoice(0, payment)
      expect(getChoiceOptions(prompt).map(option => option.value)).toContain('attempt')
      expect(session.resolveChoice(0, 'attempt')).toMatchObject({ ok: false, error: 'protectedObservationRejected' })
      expect(actual.includes('second')).toBe(extraRoll)
      const baseline = liveSnapshot(session)
      const offer = session.getOutcomeRehearsalOffer(0)
      assert.ok(offer)
      expect(offer.requiredActionNameKey).toBe('actions.renovate-house.name')
      const first = session.startOutcomeRehearsal(0, offer.id)
      expect(first).toMatchObject({ status: 'active', total: 2, position: 1, candidate: 'D162_ClayFirer' })
      assert.ok(first.status === 'active')
      expect(confirmPassed(session, playOccupation(session, first))).toEqual({ status: 'failed', candidate: 'D122_ClayCarrier' })
      expect(liveSnapshot(session)).toBe(baseline)
    },
  )

  it('restores the paid post-entry choice when the original drawing command diverges on replay', () => {
    const session = createPaperKnifeSelection()
    onTestFinished(() => session.dispose())
    const payment = replaceBeforePayment(session)
    allCandidatesGiveClay(session)
    const paperKnife = (changed: boolean): CardImpl => ({ effect: {
      id: 'A003_PaperKnife',
      onBuy: () => ({
        type: 'leaf', actionId: 'emit-choice', sourceCard: 'A003_PaperKnife',
        params: { requiresExplicitChoice: true, options: [
          { value: 'attempt', labelKey: 'actions.lessons.name' },
          { value: 'decline', labelKey: 'ui.interactionOptionalSkip' },
        ] },
      }),
      resolveChoice: (state, player, value, ctx) => {
        if (value !== 'attempt') return
        player.resources.food--
        const pick = rollAndCacheCardPick(state, player, 'A003_PaperKnife', 'pick', paperKnifeCandidates,
          ctx.reportProtectedObservation, 'player-private')
        if (changed && pick === 'D162_ClayFirer') player.resources.grain++
        state.pendingUndoBoundary = true
        return { type: 'leaf', actionId: 'occupation', optional: true, sourceCard: 'A003_PaperKnife',
          params: { exactCost: {}, allowedCards: [pick] } }
      },
    } })
    loadTestCardImpls(session, { A003_PaperKnife: paperKnife(false) })
    const initial = session.resolveChoice(0, payment)
    expect(getChoiceOptions(initial).map(option => option.value)).toEqual(['attempt', 'decline'])
    const initialFood = initial.state.players[0]!.resources.food
    const initialGrain = initial.state.players[0]!.resources.grain
    const tick = initial.state.rngTick ?? 0
    expect(session.resolveChoice(0, 'attempt')).toMatchObject({ ok: false, error: 'protectedObservationRejected' })
    const offer = session.getOutcomeRehearsalOffer(0)
    assert.ok(offer)
    const first = active(session.startOutcomeRehearsal(0, offer.id), 1)
    const postDrawOptions = choices(first).map(o => o.value)
    const second = active(confirmPassed(session, playOccupation(session, first)), 2)
    const third = active(confirmPassed(session, playOccupation(session, second)), 3)
    loadTestCardImpls(session, { A003_PaperKnife: paperKnife(true) })
    const result = confirmPassed(session, playOccupation(session, third))
    assert.ok(result.status === 'completed')
    expect(session.cardWarnings).toHaveLength(1)
    for (const read of [() => result.response, () => session.undoStep(), () => session.undoAction()]) {
      const response = read()
      expect(response.state.players[0]).toMatchObject({
        resources: { food: initialFood - 1, grain: initialGrain },
        cardStates: { A003_PaperKnife: { privateData: { pick: 'D162_ClayFirer' } } },
      })
      expect(response.state.rngTick).toBe(tick + 1)
      expect(getChoiceOptions(response).map(o => o.value)).toEqual(postDrawOptions)
    }
    expect(session.resolveChoice(0, 'decline').ok).toBe(false)
    const play = getChoiceOptions(session.getState()).find(option => option.value !== '__skip__')
    assert.ok(play)
    expect(session.resolveChoice(0, play.value).state.players[0]!.houseType).toBe('clay')
  })

  it('keeps the real roll when the winning path diverges and preserves the post-draw undo boundary', () => {
    const session = createPaperKnifeSelection()
    onTestFinished(() => session.dispose())
    allCandidatesGiveClay(session)
    const offer = rejectSelection(session)
    const baselineTick = session.state.rngTick ?? 0
    const first = active(session.startOutcomeRehearsal(0, offer.id), 1)
    const second = active(confirmPassed(session, playOccupation(session, first)), 2)
    const third = active(confirmPassed(session, playOccupation(session, second)), 3)
    loadTestCardImpls(session, { D162_ClayFirer: { effect: { id: 'D162_ClayFirer', onBuy: () => undefined } } })
    const result = confirmPassed(session, playOccupation(session, third))
    assert.ok(result.status === 'completed')
    expect(session.cardWarnings).toHaveLength(1)
    expect(result.response.interaction).toMatchObject({ stateId: 'wait', sourceCard: 'A003_PaperKnife', request: { kind: 'choice' } })
    expect(result.response.state.players[0]!.occupationHand).toContain('D162_ClayFirer')
    for (const read of [() => result.response, () => session.undoStep(), () => session.undoAction()]) {
      const response = read()
      expect(response.state.rngTick).toBe(baselineTick + 1)
      expect(response.state.players[0]!.cardStates.A003_PaperKnife?.privateData?.pick).toBe('D162_ClayFirer')
      expect(response.interaction).not.toMatchObject({ request: { kind: 'selection' } })
    }
    expect(session.getOutcomeRehearsalOffer(0)).toBeUndefined()
  })
})
