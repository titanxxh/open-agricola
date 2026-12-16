import assert from 'node:assert/strict'
import { afterEach, describe, expect, it } from 'vitest'
import { CWM087_GoldMedal } from '../../shared/cards/classic/CWM/CWM087_GoldMedal'
import { CWM102_Ram } from '../../shared/cards/classic/CWM/CWM102_Ram'
import { writeCardExtraData } from '../../shared/cards/helpers/card-state'
import { takeMajorImprovementFromSupply } from '../../shared/cards/major/supply'
import type { GameState } from '../../shared/contract/types'
import { setWorkersAtHome } from '../../shared/domain/player'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { playMinor, sessionOptions } from './_helpers/card-regression-session'
import { confirmTurns } from './_helpers/classic-fl'
import { createWorkSession } from './_helpers/session-fixtures'
import { withManualReactionOrder } from './_helpers/trigger-select'

const RAM = CWM102_Ram.meta.id
const GOLD_MEDAL = CWM087_GoldMedal.meta.id
const LORD_OF_MANOR = 'D100_LordoftheManor'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach((session) => session.dispose()))

function addSheepPasture(state: GameState, sheepCount: number, playerIndex = 0) {
  const player = state.players[playerIndex]!
  player.resources.sheep = sheepCount
  player.pastures = [
    {
      id: 'pasture-1',
      tiles: [
        { row: 0, col: 1 },
        { row: 0, col: 2 },
      ],
      animalType: sheepCount > 0 ? 'sheep' : null,
      animalCount: sheepCount,
      stableCount: 3,
    },
  ]
  player.stableTiles = [
    { row: 0, col: 1 },
    { row: 0, col: 2 },
  ]
  player.fenceSegments = ['H-0-1', 'H-0-2', 'H-1-1', 'H-1-2', 'V-0-1', 'V-0-3'].map((edge) => ({
    edge,
    type: 'fence' as const,
    source: { kind: 'own' as const, ownerPlayerId: player.id },
  }))
}

function setup(round: number, configure: (state: GameState) => void) {
  const session = createWorkSession(
    withManualReactionOrder({
      seed: 1020,
      configure: (state) => {
        state.round = round
        for (const player of state.players) {
          player.minorHand = ['__test_placeholder__']
          player.occupationHand = ['__test_placeholder__']
          player.resources.food = 10
          setWorkersAtHome(state, player, 2)
        }
        configure(state)
      },
    }),
  )
  sessions.push(session)
  return session
}

function finishFourWorkerRound(session: GameSession): SessionResponse {
  confirmTurns(session, session.takeAction(0, 'day-laborer'))
  confirmTurns(session, session.takeAction(1, 'forest'))
  confirmTurns(session, session.takeAction(0, 'clay-pit'))
  return session.takeAction(1, 'reed-bank')
}

function stepUntil(
  session: GameSession,
  initial: SessionResponse,
  stopWhen?: (resp: SessionResponse) => boolean,
): SessionResponse {
  let response = initial
  for (let step = 0; step < 32; step += 1) {
    expect(response.ok, response.error).toBe(true)
    if (stopWhen?.(response)) return response
    if (response.interaction.stateId !== 'wait') break
    const { playerIndex, request } = response.interaction
    if (request.kind === 'confirm-next-player' || request.kind === 'confirm-player-switch') {
      response = session.resolveChoice(
        request.kind === 'confirm-player-switch' ? request.fromPlayerIndex : playerIndex,
        'confirm',
      )
      continue
    }
    if (request.kind === 'feed') {
      response = session.resolveChoice(playerIndex, 'confirm', { selections: [] })
      continue
    }
    if (request.kind === 'animal-reorg') {
      response = session.resolveChoice(playerIndex, 'confirm', { zones: request.zones })
      continue
    }
    if (session.peekEnginePendingEnvelope()?.syntheticKind === 'post-reap-anytime') {
      response = session.resolveChoice(playerIndex, '__skip__')
      continue
    }
    break
  }
  return response
}

describe('CWM102_Ram session', () => {
  it('does not let Hunter convert a Ram newborn during the extra breeding at the end of round 6', () => {
    const hunter = 'CWM032_Hunter'
    const session = setup(6, state => {
      const owner = state.players[0]!
      owner.minorPlayed = [RAM]
      owner.occupationPlayed = [hunter]
      owner.improvements = ['Major_Fireplace1']
      takeMajorImprovementFromSupply(state, 'Major_Fireplace1')
      addSheepPasture(state, 1)
    })
    const pending = stepUntil(session, finishFourWorkerRound(session), response =>
      response.interaction.stateId === 'wait' && response.interaction.request.kind === 'animal-reorg')
    expect(pending.interaction).toMatchObject({ stateId: 'wait', request: { kind: 'animal-reorg' } })
    assert(pending.interaction.stateId === 'wait' && pending.interaction.request.kind === 'animal-reorg')
    expect(pending.state.players[0]!.resources.sheep).toBe(2)
    expect(pending.interaction.request.reserveCooking?.available.sheep ?? 0).toBe(0)
    const food = pending.state.players[0]!.resources.food
    const settled = stepUntil(session, session.resolveChoice(0, 'confirm', { zones: pending.interaction.request.zones }))
    expect(settled.state.round).toBe(7)
    expect(settled.state.players[0]!.resources).toMatchObject({ sheep: 2, food })
    expect(settled.state.events.some(event => event.type === 'resource.exchanged' && event.sourceCardId === hunter)).toBe(false)
  })

  it('pays 1 sheep on play, is not cookable as a physical sheep, counts in the sheeps scoring category (including Lord of the Manor and Gold Medal), breeds at Round 6 end, and feeds 1 food to stay and breed in Round 7 Harvest', () => {
    const session = setup(6, (state) => {
      const p0 = state.players[0]!
      p0.minorHand = [RAM]
      p0.improvements = ['Major_Fireplace1']
      takeMajorImprovementFromSupply(state, 'Major_Fireplace1')
      addSheepPasture(state, 2)
    })

    let r = confirmTurns(session, playMinor(session, RAM))
    expect(r.ok, r.error).toBe(true)
    expect(r.state.players[0]!.minorPlayed).toContain(RAM)
    expect(r.state.players[0]!.resources.sheep).toBe(1)

    r = confirmTurns(session, session.takeAction(1, 'forest'))
    expect(r.state.currentPlayerIndex).toBe(0)

    const openCook = session.takeAnytimeAction(0, 'exchange')
    expect(openCook.ok, openCook.error).toBe(true)
    const tradeOpt = sessionOptions(openCook).find(
      (option) => option.value.startsWith('trade:') && !option.disabled,
    )
    assert(tradeOpt)
    const cooked = session.resolveChoice(0, tradeOpt.value)
    expect(cooked.ok, cooked.error).toBe(true)
    expect(cooked.state.players[0]!.resources.sheep).toBe(0)
    expect(
      cooked.interaction.anytimeActions.some((entry) => entry.id === 'exchange'),
    ).toBe(false)
    const zeroSheepCategory = cooked.scores[0]!.categories.find(
      (category) => category.key === 'sheeps',
    )
    expect(zeroSheepCategory).toMatchObject({ quantity: 1, total: 1 })

    r = session.undoStep()
    while (r.ok && r.interaction.stateId === 'wait') {
      r = session.undoStep()
    }
    expect(r.ok, r.error).toBe(true)
    expect(r.state.players[0]!.resources.sheep).toBe(1)

    confirmTurns(session, session.takeAction(0, 'day-laborer'))
    r = stepUntil(session, session.takeAction(1, 'clay-pit'))
    expect(r.state.round).toBe(7)
    expect(r.state.roundPhase).toBe('work')
    expect(r.state.players[0]!.resources.sheep).toBe(2)
    expect(r.state.log.length).toBeGreaterThan(0)

    r = stepUntil(
      session,
      finishFourWorkerRound(session),
      (resp) =>
        resp.interaction.stateId === 'wait' &&
        resp.interaction.request.kind === 'choice' &&
        sessionOptions(resp).some((option) => option.sourceCard === RAM),
    )
    assert(r.interaction.stateId === 'wait' && r.interaction.request.kind === 'choice')
    const payOption = sessionOptions(r).find(
      (option) => option.labelKey === 'actions.pay.name' && !option.disabled,
    )
    const discardOption = sessionOptions(r).find(
      (option) =>
        option.labelKey === 'actions.special-effect.return-card-to-board.name' && !option.disabled,
    )
    expect(payOption).toBeDefined()
    expect(discardOption).toBeDefined()

    r = stepUntil(session, session.resolveChoice(0, payOption!.value))
    expect(r.state.round).toBe(8)
    expect(r.state.players[0]!.minorPlayed).toContain(RAM)
    expect(r.state.players[0]!.resources.food).toBe(9)
    expect(r.state.players[0]!.resources.begging).toBe(0)
    expect(r.state.players[0]!.resources.sheep).toBe(3)
    expect(r.scores[0]!.categories.find((category) => category.key === 'sheeps')).toMatchObject({
      quantity: 4,
      total: 2,
    })

    const categorySession = setup(7, (state) => {
      addSheepPasture(state, 7, 0)
      addSheepPasture(state, 7, 1)
      state.players[0]!.minorPlayed = [RAM, GOLD_MEDAL]
      state.players[0]!.occupationPlayed = [LORD_OF_MANOR]
      writeCardExtraData(state.players[0]!, GOLD_MEDAL, 'category', 'sheeps')
    })
    const categoryState = categorySession.getState()
    expect(
      categoryState.scores[0]!.categories.find((category) => category.key === 'sheeps'),
    ).toMatchObject({ quantity: 8, total: 4 })
    expect(
      categoryState.scores[1]!.categories.find((category) => category.key === 'sheeps'),
    ).toMatchObject({ quantity: 7, total: 3 })
    const p0Bonuses = categoryState.scores[0]!.categories.find(
      (category) => category.key === 'cardBonusVp',
    )?.entries
    const p1Bonuses = categoryState.scores[1]!.categories.find(
      (category) => category.key === 'cardBonusVp',
    )?.entries
    expect(
      p0Bonuses?.find((entry) => entry.type === 'bonus' && entry.cardId === LORD_OF_MANOR)?.score,
    ).toBe(1)
    expect(
      p0Bonuses?.find((entry) => entry.type === 'bonus' && entry.cardId === GOLD_MEDAL)?.score,
    ).toBe(2)
    expect(
      p1Bonuses?.find((entry) => entry.type === 'bonus' && entry.cardId === GOLD_MEDAL),
    ).toBeUndefined()
  })

  it('allows voluntary discard, preserves feeding choice when cooking can fund 1 food from 0 food, auto-discards with 0 food and no conversions, and stays silent without a physical sheep or outside Rounds 6/8/10/12', () => {
    const voluntaryDiscard = setup(7, (state) => {
      const p0 = state.players[0]!
      p0.minorPlayed = [RAM]
      p0.resources.food = 2
      addSheepPasture(state, 1)
    })

    let r1 = stepUntil(
      voluntaryDiscard,
      finishFourWorkerRound(voluntaryDiscard),
      (resp) =>
        resp.interaction.stateId === 'wait' &&
        resp.interaction.request.kind === 'choice' &&
        sessionOptions(resp).some((option) => option.sourceCard === RAM),
    )
    const discardOpt = sessionOptions(r1).find(
      (option) => option.labelKey === 'actions.special-effect.return-card-to-board.name',
    )
    assert(discardOpt)
    r1 = stepUntil(voluntaryDiscard, voluntaryDiscard.resolveChoice(0, discardOpt.value))
    expect(r1.state.round).toBe(8)
    expect(r1.state.players[0]!.minorPlayed).not.toContain(RAM)
    expect(r1.state.players[0]!.resources.food).toBe(0)
    expect(r1.state.players[0]!.resources.begging).toBe(0)
    expect(r1.state.players[0]!.resources.sheep).toBe(1)

    const cookToFeedRam = setup(7, (state) => {
      const p0 = state.players[0]!
      p0.minorPlayed = [RAM]
      p0.improvements = ['Major_Fireplace1']
      takeMajorImprovementFromSupply(state, 'Major_Fireplace1')
      p0.resources.food = 0
      addSheepPasture(state, 1)
    })
    confirmTurns(cookToFeedRam, cookToFeedRam.takeAction(0, 'clay-pit'))
    confirmTurns(cookToFeedRam, cookToFeedRam.takeAction(1, 'forest'))
    confirmTurns(cookToFeedRam, cookToFeedRam.takeAction(0, 'reed-bank'))
    let rCook = stepUntil(
      cookToFeedRam,
      cookToFeedRam.takeAction(1, 'day-laborer'),
      (resp) =>
        resp.interaction.stateId === 'wait' &&
        resp.interaction.request.kind === 'choice' &&
        sessionOptions(resp).some((option) => option.sourceCard === RAM),
    )
    expect(rCook.state.players[0]!.minorPlayed).toContain(RAM)
    const menu = cookToFeedRam.takeAnytimeAction(0, 'exchange')
    expect(menu.ok, menu.error).toBe(true)
    const cookSheep = sessionOptions(menu).find(
      (option) => option.value.startsWith('trade:') && !option.disabled,
    )
    assert(cookSheep)
    rCook = cookToFeedRam.resolveChoice(0, cookSheep.value)
    expect(rCook.ok, rCook.error).toBe(true)
    expect(rCook.state.players[0]!.resources.food).toBe(2)
    const payRamNow = sessionOptions(rCook).find(
      (option) => option.labelKey === 'actions.pay.name' && !option.disabled,
    )
    assert(payRamNow)
    rCook = stepUntil(cookToFeedRam, cookToFeedRam.resolveChoice(0, payRamNow.value))
    expect(rCook.state.round).toBe(8)
    expect(rCook.state.players[0]!.minorPlayed).toContain(RAM)

    const autoDiscard = setup(7, (state) => {
      const p0 = state.players[0]!
      p0.minorPlayed = [RAM]
      p0.resources.food = 0
      addSheepPasture(state, 1)
    })
    confirmTurns(autoDiscard, autoDiscard.takeAction(0, 'clay-pit'))
    confirmTurns(autoDiscard, autoDiscard.takeAction(1, 'forest'))
    confirmTurns(autoDiscard, autoDiscard.takeAction(0, 'reed-bank'))
    const r2 = stepUntil(autoDiscard, autoDiscard.takeAction(1, 'day-laborer'))
    expect(r2.state.round).toBe(8)
    expect(r2.state.players[0]!.minorPlayed).not.toContain(RAM)
    expect(r2.state.players[0]!.resources.begging).toBe(4)
    expect(r2.state.players[0]!.resources.sheep).toBe(1)

    const grainToFeedRam = setup(7, (state) => {
      const p0 = state.players[0]!
      p0.minorPlayed = [RAM]
      p0.resources.food = 0
      p0.resources.grain = 1
      addSheepPasture(state, 1)
    })
    confirmTurns(grainToFeedRam, grainToFeedRam.takeAction(0, 'clay-pit'))
    confirmTurns(grainToFeedRam, grainToFeedRam.takeAction(1, 'forest'))
    confirmTurns(grainToFeedRam, grainToFeedRam.takeAction(0, 'reed-bank'))
    let rGrain = stepUntil(
      grainToFeedRam,
      grainToFeedRam.takeAction(1, 'day-laborer'),
      (resp) =>
        resp.interaction.stateId === 'wait' &&
        resp.interaction.request.kind === 'choice' &&
        sessionOptions(resp).some((option) => option.sourceCard === RAM),
    )
    expect(rGrain.state.players[0]!.minorPlayed).toContain(RAM)
    expect(rGrain.state.players[0]!.resources.grain).toBe(1)
    const payWithGrain = sessionOptions(rGrain).find(
      (option) => option.labelKey !== 'actions.special-effect.return-card-to-board.name' && !option.disabled,
    )
    assert(payWithGrain)
    rGrain = stepUntil(grainToFeedRam, grainToFeedRam.resolveChoice(0, payWithGrain.value))
    expect(rGrain.state.round).toBe(8)
    expect(rGrain.state.players[0]!.minorPlayed).toContain(RAM)
    expect(rGrain.state.players[0]!.resources.grain).toBe(0)
    expect(rGrain.state.players[0]!.stats?.resourcesConverted.grain).toBe(1)
    expect(rGrain.state.players[0]!.stats?.foodFromConversion.grain).toBe(1)

    const roundFive = setup(5, (state) => {
      state.players[0]!.minorPlayed = [RAM]
      addSheepPasture(state, 1)
    })
    const r3 = stepUntil(roundFive, finishFourWorkerRound(roundFive))
    expect(r3.state.round).toBe(6)
    expect(r3.state.players[0]!.resources.sheep).toBe(1)

    const zeroPhysicalSheep = setup(6, (state) => {
      state.players[0]!.minorPlayed = [RAM]
      addSheepPasture(state, 0)
    })
    const r4 = stepUntil(zeroPhysicalSheep, finishFourWorkerRound(zeroPhysicalSheep))
    expect(r4.state.round).toBe(7)
    expect(r4.state.players[0]!.resources.sheep).toBe(0)
  })
})
