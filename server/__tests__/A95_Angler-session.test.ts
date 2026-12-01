import { describe, expect, it, afterEach } from 'vitest'
import { GameSession } from '../game/authoritative-session'
import type { CardListenerContext } from '../../shared/cards/card-listeners'
import type { DraftGameEvent } from '../../shared/contract/events'
import { A095_Angler_impl } from '../../shared/cards/A/A095_Angler'
import { setWorkersAtHome } from '../../shared/domain/player'
import { stabilizeRandomHands } from './_helpers/stabilize-random-hands'
import { expectWait, orderReactionsManually, resolveNonSkipChoice, resolveSkipChoice, resolveTriggerIfPresent } from './_helpers/trigger-select'
import { createWorkSession } from './_helpers/session-fixtures'
import { restoreSession } from './_helpers/card-play-lifecycle'

import '../../shared/cards/A/A095_Angler'
import '../../shared/cards/A/A031_DebtSecurity'
import assert from 'node:assert/strict'
import { assertRejectedUnchanged } from './_helpers/negative-rule-audit'
import * as audit12Replacement from './_helpers/audit/ae-negative-12-replacement'

const CARD_ID = 'A095_Angler'
const afterFishing = A095_Angler_impl.listeners.find(listener => listener.id === 'A95-angler-after-collect')!
const TEST_MINOR = 'A006_StorageBarn'

const setup = (fishingFood: number, actor = 0, withMinor = true) => {
  const session = new GameSession(5095, undefined, { playerCount: 2 })
  stabilizeRandomHands(session.state.players)
  const state = session.getState().state
  state.currentPlayerIndex = actor
  state.round = 14
  state.roundPhase = 'work'

  const player = state.players[0]!
  state.players.forEach((candidate) => {
    candidate.minorHand = ['__test_placeholder__']
    candidate.occupationHand = ['__test_placeholder__']
    candidate.resources.food = 0
    setWorkersAtHome(state, candidate, 2)
  })
  player.occupationPlayed = [CARD_ID]
  player.minorHand = withMinor ? ['A031_DebtSecurity'] : [TEST_MINOR]
  player.resources.food = withMinor ? 2 : 0

  const fishing = state.actionSpaces.find((space) => space.id === 'fishing')
  if (!fishing) throw new Error('fishing space missing')
  fishing.resources.food = fishingFood

  session.loadState(state)
  return session
}

const playOccupationSession = () => {
  const session = new GameSession(5096, undefined, { playerCount: 2 })
  stabilizeRandomHands(session.state.players)
  const state = session.getState().state
  state.currentPlayerIndex = 0
  state.round = 14
  state.roundPhase = 'work'
  state.players.forEach((player) => {
    player.minorHand = ['__test_placeholder__']
    player.occupationHand = ['__test_placeholder__']
    setWorkersAtHome(state, player, 2)
  })
  state.players[0]!.occupationHand = [CARD_ID]
  state.players[0]!.resources.food = 0
  session.loadState(state)
  return session.takeAction(0, 'lessons')
}

const resolveAnglerMinor = (session: GameSession) => {
  let response = resolveTriggerIfPresent(session, session.takeAction(0, 'fishing'), CARD_ID)
  expect(response.interaction.stateId).toBe('wait')
  if (response.interaction.stateId !== 'wait') return response
  const accept = response.interaction.request.options?.find((option) => option.value !== '__skip__')
  expect(accept).toBeDefined()
  response = session.resolveChoice(response.interaction.playerIndex, accept!.value)
  if (response.interaction.stateId === 'wait') {
    const improvement = response.interaction.request.options?.find((option) =>
      option.value.startsWith('action-improvement-'))
    if (improvement) response = session.resolveChoice(response.interaction.playerIndex, improvement.value)
  }
  if (response.interaction.stateId === 'wait') {
    const card = response.interaction.request.options?.find((option) => option.value === 'A031_DebtSecurity')
    if (card) response = session.resolveChoice(response.interaction.playerIndex, card.value)
  }
  return response
}

const supplyCardEffectFood = (food: number): DraftGameEvent<'resource.moved'> => ({
  type: 'resource.moved',
  resources: { food },
  from: { kind: 'supply' },
  to: { kind: 'player', playerId: 'p1' },
  reason: 'cardEffect',
})

const fishingFood = (food: number): DraftGameEvent<'resource.moved'> => ({
  type: 'resource.moved',
  resources: { food },
  from: { kind: 'actionSpace', spaceId: 'fishing' },
  to: { kind: 'player', playerId: 'p1' },
  reason: 'collect',
})

const runListener = (
  transactionEvents: DraftGameEvent[],
  resourcesGained: { food?: number },
  actionEvents?: DraftGameEvent[],
) => afterFishing.handler({
  state: { players: [{ id: 'p1', occupationPlayed: [CARD_ID] }] },
  player: { id: 'p1' },
  space: { id: 'fishing', gainPerRound: { food: 1 } },
  actionId: 'collect',
  phase: 'after',
  transactionEvents,
  actionEvents,
  result: { type: 'ok', resourcesGained },
} as unknown as CardListenerContext)

const ROASTMASTER = 'E166_Roastmaster'
const SUNDAY_WORKER = 'CWM048_SundayWorker'

const fishingSession = (amount: number, cards: string[], legacy = false) => createWorkSession({
  options: { playerCount: 4 },
  // A retained use may have started before Angler had a before listener.
  cardImpls: legacy ? { [CARD_ID]: { listeners: [afterFishing] } } : undefined,
  configure(state) {
    orderReactionsManually(state)
    state.round = 7
    const owner = state.players[0]!
    owner.occupationPlayed = [CARD_ID, ...cards]
    owner.minorHand = ['C057_Crudite']
    owner.resources.food = 0
    state.actionSpaces.find(space => space.id === 'fishing')!.resources.food = amount
  },
})

describe('A095_Angler session', () => {
  it('A095 S1: Angler is played as the first occupation without paying food', () => {
    const response = playOccupationSession()

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    expect(response.state.players[0]!.resources.food).toBe(0)
  })

  it.each([['S2a', 1], ['S2b', 2]] as const)(
    'A095 %s: collecting %i food from Fishing allows a Major or Minor Improvement',
    (_scenario, fishingFood) => {
      const session = setup(fishingFood)
      const response = resolveAnglerMinor(session)

      expect(response.ok, response.error).toBe(true)
      expect(response.state.players[0]!.minorPlayed).toContain('A031_DebtSecurity')
      expect(response.state.players[0]!.resources.food).toBe(fishingFood)
    },
  )

  it('A095 S3: the optional improvement after Fishing can be declined', () => {
    const session = setup(2)
    const foodBefore = session.getState().state.players[0]!.resources.food

    let resp = resolveTriggerIfPresent(session, session.takeAction(0, 'fishing'), CARD_ID)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId === 'wait') {
      resp = session.resolveChoice(resp.interaction.playerIndex, '__skip__')
    }

    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.resources.food).toBe(foodBefore + 2)
    expect(resp.state.players[0]!.minorHand).toContain('A031_DebtSecurity')
  })

  it('A095 S4: collecting more than two food from Fishing offers no improvement', () => {
    const session = setup(3)
    const foodBefore = session.getState().state.players[0]!.resources.food

    const resp = session.takeAction(0, 'fishing')

    expect(resp.ok).toBe(true)
    expect(resp.state.players[0]!.resources.food).toBe(foodBefore + 3)
    expect(resp.interaction.stateId).toBe('wait')
    if (resp.interaction.stateId !== 'wait') return
    expect(resp.interaction.sourceCard).not.toBe(CARD_ID)
    expect(resp.interaction.promptKey).not.toBe('ui.interactionOptionalAction')
  })

  it.each([
    { amount: 2, first: CARD_ID, legacy: false, eligible: true },
    { amount: 3, first: CARD_ID, legacy: false, eligible: false },
    { amount: 3, first: ROASTMASTER, legacy: false, eligible: true },
    { amount: 3, first: ROASTMASTER, legacy: true, eligible: true },
  ])('Fishing with $amount food and $first first (retained: $legacy)', ({ amount, first, legacy, eligible }) => {
    const session = fishingSession(amount, [ROASTMASTER], legacy)
    let response = session.takeAction(0, 'fishing')
    if (!legacy) {
      const order = expectWait(response).interaction.request
      expect(order.kind).toBe('select-trigger')
      expect(order.options?.filter(option => option.sourceCard).map(option => option.sourceCard))
        .toEqual(expect.arrayContaining([CARD_ID, ROASTMASTER]))
      response = resolveTriggerIfPresent(session, response, first)
    }
    const roast = expectWait(resolveTriggerIfPresent(session, response, ROASTMASTER))
    expect(roast.interaction.sourceCard).toBe(ROASTMASTER)
    const reorg = expectWait(resolveNonSkipChoice(session, roast))
    assert.ok(reorg.interaction.request.kind === 'animal-reorg')
    const restored = restoreSession(session)
    expect(restored.getState().interaction).toEqual(reorg.interaction)
    const result = expectWait(restored.resolveChoice(0, 'confirm', reorg.interaction.request.zones))

    expect(result.state.players[0]!.resources.food).toBe(amount - 1)
    expect(result.state.actionSpaces.find(space => space.id === 'fishing')!.resources.food).toBe(0)
    if (eligible) {
      expect(result.interaction.sourceCard).toBe(CARD_ID)
      expect(result.interaction.request.options?.map(option => option.value)).toContain('__skip__')
    } else {
      expect(result.interaction.request.kind).toBe('confirm-next-player')
    }
    const use = result.state.events.find(event => event.type === 'actionSpace.useStarted' && event.spaceId === 'fishing')
    assert.ok(use?.type === 'actionSpace.useStarted')
    expect(result.state.players[0]!.cardStates[CARD_ID]?.extraData?.[`fishingFood:${use.useId}`]).toBeUndefined()
    restored.dispose()
    session.dispose()
  })

  it('keeps the first Fishing snapshot when Sunday Worker uses Fishing again without placing a second person', () => {
    const session = fishingSession(3, [ROASTMASTER, SUNDAY_WORKER])
    let result = resolveTriggerIfPresent(session, session.takeAction(0, 'fishing'), CARD_ID)
    result = resolveTriggerIfPresent(session, result, ROASTMASTER)
    const reorg = expectWait(resolveNonSkipChoice(session, result))
    assert.ok(reorg.interaction.request.kind === 'animal-reorg')
    result = session.resolveChoice(0, 'confirm', reorg.interaction.request.zones)
    expect(result.state.players[0]!.resources.food).toBe(2)

    // Restock the two food that were collected and use Fishing before the first after reaction.
    result = resolveTriggerIfPresent(session, result, SUNDAY_WORKER)
    result = resolveNonSkipChoice(session, result)
    result = resolveTriggerIfPresent(session, result, CARD_ID)
    result = resolveSkipChoice(session, result) // Pass on Roastmaster during the repeat.
    expect(expectWait(result).interaction.sourceCard).toBe(CARD_ID)
    const end = expectWait(resolveSkipChoice(session, result))
    expect(end.interaction.request.kind).toBe('confirm-next-player')
    expect(end.state.players[0]!.resources.food).toBe(3)
    const uses = end.state.events.filter(event => event.type === 'actionSpace.useStarted')
    expect(uses.map(event => [event.spaceId, event.newPlacement])).toEqual([['fishing', true], ['fishing', false]])
    session.dispose()
  })

  it('takes food with Fish Hook from adjacent Reed Bank without using Fishing', () => {
    const session = createWorkSession({
      configure(state) {
        const owner = state.players[0]!
        owner.occupationPlayed = [CARD_ID]
        owner.minorPlayed = ['CWM080_FishHook']
        owner.minorHand = ['C057_Crudite']
        owner.resources.food = 0
        state.actionSpaces.find(space => space.id === 'fishing')!.resources.food = 2
      },
    })
    const hook = resolveTriggerIfPresent(session, session.takeAction(0, 'reed-bank'), 'CWM080_FishHook')
    const result = expectWait(resolveNonSkipChoice(session, hook))

    expect(result.state.players[0]!.resources.food).toBe(1)
    expect(result.state.actionSpaces.find(space => space.id === 'fishing')!.resources.food).toBe(1)
    expect(result.interaction.request.kind).toBe('confirm-next-player')
    expect(result.state.events.filter(event => event.type === 'actionSpace.useStarted').map(event => event.spaceId))
      .toEqual(['reed-bank'])
    session.dispose()
  })

  it('A095 S5: using a non-Fishing accumulation space offers no improvement', () => {
    const session = setup(2)
    const state = session.getState().state
    state.actionSpaces.find((space) => space.id === 'reed-bank')!.resources.reed = 2
    session.loadState(state)

    const response = session.takeAction(0, 'reed-bank')

    expect(response.interaction.stateId === 'wait' ? response.interaction.sourceCard : undefined)
      .not.toBe(CARD_ID)
    expect(response.state.players[0]!.minorHand).toContain('A031_DebtSecurity')
  })

  it('A095 S6: another player using Fishing does not trigger the owner Angler', () => {
    const response = setup(2, 1).takeAction(1, 'fishing')

    expect(response.interaction.stateId === 'wait' ? response.interaction.sourceCard : undefined)
      .not.toBe(CARD_ID)
    expect(response.state.players[0]!.minorHand).toContain('A031_DebtSecurity')
    expect(response.state.players[1]!.resources.food).toBe(2)
  })
})

describe('A095_Angler listener provenance guard', () => {
  it('ignores generic supply/cardEffect food even when result reports food gained', () => {
    const result = runListener([supplyCardEffectFood(2)], { food: 2 })

    expect(result).toBeUndefined()
  })

  it('ignores stale transaction food when current action has no food movement', () => {
    const result = runListener([fishingFood(2)], { food: 2 }, [])

    expect(result).toBeUndefined()
  })
})

describe('ae-negative-12-replacement', () => {
  const { DEBT, sessions, save, ok, turn, accept, angler } = audit12Replacement
  afterEach(() => sessions.splice(0).forEach(session => session.dispose()))
  it('A095 N1 original one and two food allow minor with ordinary two food cost', () => {
    for (const amount of [1, 2]) {
      const session = angler(amount); let response = accept(session, turn(session, 0, 'fishing'))
      if (!response.state.players[0]!.minorPlayed.includes(DEBT)) response = ok(session.resolveChoice(0, DEBT))
      assert.ok(response.state.players[0]!.minorPlayed.includes(DEBT)); assert.equal(response.state.players[0]!.resources.food, amount); assert.equal(response.state.actionSpaces.find(s => s.id === 'fishing')!.resources.food, 0); save(`A095-N1-${amount}`, response)
    }
  })
  it('A095 N2 decline preserves food and hand and insufficient payment cannot buy debt', () => {
    const session = angler(); turn(session, 0, 'fishing'); const response = ok(session.resolveChoice(0, '__skip__'))
    assert.equal(response.state.players[0]!.resources.food, 4); assert.ok(response.state.players[0]!.minorHand.includes(DEBT)); save('A095-N2-decline', response)
    const poor = angler(1, 0); const denied = turn(poor, 0, 'fishing'); assert.equal(denied.state.players[0]!.resources.food, 1); assert.ok(!denied.state.players[0]!.minorPlayed.includes(DEBT)); assertRejectedUnchanged(poor, () => poor.resolveChoice(0, DEBT)); save('A095-N2-poor', denied)
  })
  it('A095 N3 three food nonFishing unplayed and actual opponent cannot trigger owner', () => {
    for (const [session, space] of [[angler(3), 'fishing'], [angler(), 'day-laborer'], [angler(2, 2, false), 'fishing']] as const) {
      const response = turn(session, 0, space); assert.equal(response.interaction.stateId === 'wait' ? response.interaction.request.kind : '', 'confirm-next-player'); assert.ok(response.state.players[0]!.minorHand.includes(DEBT)); save(`A095-N3-${space}-${response.state.players[0]!.resources.food}`, response)
    }
    const session = angler(); turn(session, 0, 'grain-seeds'); const response = turn(session, 1, 'fishing'); assert.ok(response.state.players[0]!.minorHand.includes(DEBT)); assert.equal(response.state.players[1]!.resources.food, 42); save('A095-N3-opponent', response)
  })
})
