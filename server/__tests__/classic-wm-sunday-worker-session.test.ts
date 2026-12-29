import assert from 'node:assert/strict'
import { afterEach, describe, expect, it } from 'vitest'
import { CWM048_SundayWorker } from '../../shared/cards/classic/CWM/CWM048_SundayWorker'
import type { GameState } from '../../shared/contract/types'
import { markAllWorkersUsed, setWorkersAtHome } from '../../shared/domain/player'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { sessionOptions } from './_helpers/card-regression-session'
import { confirmTurns } from './_helpers/classic-fl'
import { mixedSession } from './_helpers/classic-mixed-session'
import { createWorkSession } from './_helpers/session-fixtures'
import { expectWait, resolveNonSkipChoice, resolveSkipChoice, resolveTriggerIfPresent, withManualReactionOrder } from './_helpers/trigger-select'

const SUNDAY_WORKER = 'CWM048_SundayWorker'
const HILL_FARMER = 'CWM029_HillFarmer'
const ELDER = 'CFL032_Elder'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach((session) => session.dispose()))

function setup(round: number, configure: (state: GameState) => void) {
  const session = createWorkSession(
    withManualReactionOrder({
      seed: 4801,
      configure: (state) => {
        state.round = round
        for (const player of state.players) {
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

const acceptReaction = (session: GameSession, response: SessionResponse, cardId: string) => {
  const offer = resolveTriggerIfPresent(session, response, cardId)
  expect(offer.interaction).toMatchObject({ stateId: 'wait', sourceCard: cardId })
  return resolveNonSkipChoice(session, offer)
}

describe.each([SUNDAY_WORKER, 'F151_SundayWorker'])('%s accumulation repeats', sunday => {
  const partTime = 'D180_PartTimeWorker'
  const woodWorker = 'CWM055_WoodWorker'

  const exchangeForBoar = (session: GameSession, spaceId: string) => {
    const exchanged = acceptReaction(session, session.takeAction(0, spaceId), partTime)
    assert(exchanged.interaction.stateId === 'wait' && exchanged.interaction.request.kind === 'animal-reorg')
    return session.resolveChoice(0, 'confirm', { zones: exchanged.interaction.request.zones })
  }

  it.each([
    { spaceId: 'forest', good: 'wood', food: 9, wood: 6, reed: 0 },
    { spaceId: 'fishing', good: 'food', food: 15, wood: 0, reed: 0 },
    { spaceId: 'riverbank-forest-56', good: 'wood', food: 9, wood: 6, reed: 2 },
  ] as const)('leaves the goods Part-Time Worker returned to $spaceId', ({ spaceId, good, food, wood, reed }) => {
    const session = mixedSession(7, (state, player) => {
      player.occupationPlayed = [sunday, partTime]
      state.actionSpaces.find(space => space.id === spaceId)!.resources[good] = 4
    }, 5)
    const settled = exchangeForBoar(session, spaceId)
    expect(settled.state.actionSpaces.find(space => space.id === spaceId)!.resources[good]).toBe(2)

    const repeated = acceptReaction(session, settled, sunday)
    expect(repeated.state.actionSpaces.find(space => space.id === spaceId)!.resources[good]).toBe(2)
    const offer = resolveTriggerIfPresent(session, repeated, partTime)
    expect(expectWait(offer).interaction.sourceCard).toBe(partTime)
    const end = resolveSkipChoice(session, offer)
    expect(end.state.players[0]!.resources).toMatchObject({ food, wood, reed, boar: 1 })
    expect(expectWait(end).interaction.request.kind).toBe('confirm-next-player')
    expect(end.state.actionSpaces.find(space => space.id === spaceId)!.resources[good]).toBe(2)
    expect(end.state.events.filter(event => event.type === 'resource.moved' && event.reason === 'collect'))
      .toMatchObject([{ resources: { [good]: 4 } }, { resources: { [good]: 4 } }])
  })

  it('can return half of the second collection for a second boar', () => {
    const session = mixedSession(7, (state, player) => {
      player.occupationPlayed = [sunday, partTime]
      state.actionSpaces.find(space => space.id === 'forest')!.resources.wood = 4
    }, 5)
    const settled = exchangeForBoar(session, 'forest')
    const repeated = acceptReaction(session, settled, sunday)
    const exchanged = acceptReaction(session, repeated, partTime)
    expect(expectWait(exchanged).interaction.request.kind).toBe('animal-reorg')
    expect(exchanged.state.players[0]!.resources).toMatchObject({ wood: 4, food: 9, boar: 2 })
    expect(exchanged.state.actionSpaces.find(space => space.id === 'forest')!.resources.wood).toBe(4)
  })

  it('reserves returned wood even when Spinney takes wood before both collections', () => {
    const session = mixedSession(7, (state, player, opponent) => {
      player.occupationPlayed = [sunday, partTime]
      opponent.minorPlayed = ['H074_Spinney']
      state.actionSpaces.find(space => space.id === 'forest')!.resources.wood = 5
    }, 5)
    const settled = exchangeForBoar(session, 'forest')
    const repeated = acceptReaction(session, settled, sunday)
    expect(expectWait(repeated).interaction.request.kind).toBe('confirm-next-player')
    expect(repeated.state.players[0]!.resources).toMatchObject({ wood: 5, food: 9, boar: 1 })
    expect(repeated.state.players[1]!.resources.wood).toBe(2)
    expect(repeated.state.actionSpaces.find(space => space.id === 'forest')!.resources.wood).toBe(2)
  })

  it('still offers a second use after Pet Lover replaces the collection', () => {
    const pet = 'D138_PetLover'
    const session = mixedSession(14, (state, player) => {
      player.occupationPlayed = [sunday, pet]
      state.actionSpaces.find(space => space.id === 'sheep-market')!.resources.sheep = 1
    })
    const first = acceptReaction(session, session.takeAction(0, 'sheep-market'), pet)
    const second = acceptReaction(session, first, sunday)
    expect(sessionOptions(second).some(option => option.sourceCard === pet)).toBe(true)
    expect(second.state.players[0]!.resources.food).toBe(12)
  })

  it.each([0, 1])('keeps only the new food when Pet Lover leaves a sheep with %i food', originalFood => {
    const pet = 'D138_PetLover'
    const session = mixedSession(14, (state, player) => {
      player.occupationPlayed = [woodWorker, sunday, pet]
      Object.assign(state.actionSpaces.find(space => space.id === 'sheep-market')!.resources,
        { sheep: 1, food: originalFood })
    }, 5)
    const first = acceptReaction(session, session.takeAction(0, 'sheep-market'), pet)
    const deposited = acceptReaction(session, first, woodWorker)
    const repeated = acceptReaction(session, deposited, sunday)
    const options = sessionOptions(repeated)
    expect(options.some(option => option.sourceCard === pet)).toBe(true)
    const normal = options.find(option => option.sourceCard !== pet)
    assert(normal)
    const collected = session.resolveChoice(0, normal.value)
    expect(expectWait(collected).interaction.request.kind).toBe('animal-reorg')
    expect(collected.state.actionSpaces.find(space => space.id === 'sheep-market')!.resources)
      .toMatchObject({ sheep: 0, food: 1 })
    expect(collected.state.players[0]!.resources).toMatchObject({ sheep: 2, food: 11 + originalFood, grain: 1, wood: 1 })
  })

  it('cannot repeat an empty collection just because Wood Worker put food on Forest', () => {
    const session = mixedSession(7, (state, player, opponent) => {
      player.occupationPlayed = [sunday, woodWorker]
      opponent.minorPlayed = ['H074_Spinney']
      state.actionSpaces.find(space => space.id === 'forest')!.resources.wood = 1
    })
    const deposited = acceptReaction(session, session.takeAction(0, 'forest'), woodWorker)
    expect(expectWait(deposited).interaction.request.kind).toBe('confirm-next-player')
    expect(deposited.state.players[1]!.resources.wood).toBe(1)
    expect(deposited.state.actionSpaces.find(space => space.id === 'forest')!.resources.food).toBe(1)
  })

  it('doubles food already on Forest and leaves the food just placed by Wood Worker', () => {
    const session = mixedSession(14, (state, player) => {
      player.occupationPlayed = [sunday, woodWorker]
      Object.assign(state.actionSpaces.find(space => space.id === 'forest')!.resources, { wood: 4, food: 1 })
    })
    const deposited = acceptReaction(session, session.takeAction(0, 'forest'), woodWorker)
    expect(deposited.state.actionSpaces.find(space => space.id === 'forest')!.resources.food).toBe(1)
    const repeated = acceptReaction(session, deposited, sunday)
    const end = resolveSkipChoice(session, repeated)
    expect(expectWait(end).interaction.request.kind).toBe('confirm-next-player')
    expect(end.state.players[0]!.resources).toMatchObject({ wood: 9, food: 10 })
    expect(end.state.actionSpaces.find(space => space.id === 'forest')!.resources).toMatchObject({ wood: 0, food: 1 })
    expect(end.state.events.filter(event => event.type === 'actionSpace.useStarted'))
      .toMatchObject([{ spaceId: 'forest', newPlacement: true }, { spaceId: 'forest', newPlacement: false }])
  })
})

describe('CWM048_SundayWorker session', () => {
  it.each([true, false])('keeps the Day Laborer repeat after taking Lessons with Job Contract, accepted=%s', accept => {
    const session = setup(7, state => {
      const player = state.players[0]!
      player.minorPlayed = ['C023_JobContract']
      player.occupationPlayed = [SUNDAY_WORKER]
      player.occupationHand = ['A116_WoodCutter']
    })
    const labor = session.takeAction(0, 'day-laborer')
    expect(labor.interaction).toMatchObject({ stateId: 'wait', sourceCard: 'C023_JobContract' })
    const lessons = resolveNonSkipChoice(session, labor)
    expect(lessons.state.players[0]!.occupationPlayed).toContain('A116_WoodCutter')
    expect(lessons.state.players[0]!.resources.food).toBe(11)
    expect(lessons.interaction).toMatchObject({ stateId: 'wait', sourceCard: SUNDAY_WORKER })
    const result = accept ? resolveNonSkipChoice(session, lessons) : session.resolveChoice(0, '__skip__')
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.resources.food).toBe(accept ? 12 : 11)
    expect(result.state.players[0]!.cardStates[SUNDAY_WORKER]?.extraData?.usedRound).toBe(accept ? 7 : undefined)
    expect(result.state.events.filter(event => event.type === 'worker.placed')).toHaveLength(1)
  })

  it('declares 3+ player count, doubles accumulated goods/food once in round 7 and again in round 14, and allows paying with newly collected food', () => {
    expect(CWM048_SundayWorker.meta.players).toBe('3+')

    const session = setup(7, (state) => {
      const p0 = state.players[0]!
      p0.occupationPlayed = [SUNDAY_WORKER]
      p0.resources.food = 2
      p0.resources.wood = 0
      state.actionSpaces.find((s) => s.id === 'forest')!.resources.wood = 6
      state.actionSpaces.find((s) => s.id === 'clay-pit')!.resources.clay = 3
    })

    const forestResp = session.takeAction(0, 'forest')
    expect(forestResp.ok, forestResp.error).toBe(true)
    expect(forestResp.state.players[0]!.resources.wood).toBe(6)
    expect(forestResp.interaction).toMatchObject({
      stateId: 'wait',
      sourceCard: SUNDAY_WORKER,
    })

    const doubled = resolveNonSkipChoice(session, forestResp)
    expect(doubled.ok, doubled.error).toBe(true)
    expect(doubled.state.players[0]!.resources).toMatchObject({ food: 1, wood: 12 })
    expect(doubled.state.actionSpaces.find((s) => s.id === 'forest')!.resources.wood).toBe(0)
    expect(doubled.state.players[0]!.cardStates[SUNDAY_WORKER]?.extraData?.usedRound).toBe(7)
    const woodCollects = doubled.state.events.filter(
      (e) =>
        e.type === 'resource.moved'
        && e.reason === 'collect'
        && e.from.kind === 'actionSpace'
        && e.from.spaceId === 'forest',
    )
    expect(woodCollects).toHaveLength(2)

    confirmTurns(session, doubled)
    const opp = session.takeAction(1, 'day-laborer')
    confirmTurns(session, opp)
    const clayResp = session.takeAction(0, 'clay-pit')
    expect(clayResp.ok, clayResp.error).toBe(true)
    expect(clayResp.state.players[0]!.resources.clay).toBe(3)
    expect(clayResp.interaction.request.kind).toBe('confirm-next-player')

    const round14 = setup(14, (state) => {
      const p0 = state.players[0]!
      p0.occupationPlayed = [SUNDAY_WORKER]
      p0.cardStates[SUNDAY_WORKER] = { extraData: { usedRound: 7 } }
      p0.resources.food = 0
      state.actionSpaces.find((s) => s.id === 'fishing')!.resources.food = 2
    })
    const fishFirst = round14.takeAction(0, 'fishing')
    expect(fishFirst.state.players[0]!.resources.food).toBe(2)
    expect(fishFirst.interaction).toMatchObject({ stateId: 'wait', sourceCard: SUNDAY_WORKER })
    const fishDoubled = resolveNonSkipChoice(round14, fishFirst)
    expect(fishDoubled.ok, fishDoubled.error).toBe(true)
    expect(fishDoubled.state.players[0]!.resources.food).toBe(3)
    expect(fishDoubled.state.players[0]!.cardStates[SUNDAY_WORKER]?.extraData?.usedRound).toBe(14)
  })

  it('re-evaluates live state in the same after window so Hill Farmer food enables Sunday Worker to plow a second field', () => {
    const session = setup(7, (state) => {
      const p0 = state.players[0]!
      p0.occupationPlayed = [HILL_FARMER, SUNDAY_WORKER]
      p0.resources.food = 0
    })

    const farmland = session.takeAction(0, 'farmland')
    assert(farmland.interaction.stateId === 'wait' && farmland.interaction.request.kind === 'farm-select')
    let step = session.commitSelectionChoice(0, { tile: { row: 0, col: 2 } })
    expect(step.ok, step.error).toBe(true)

    if (step.interaction.stateId === 'wait' && step.interaction.request.kind === 'select-trigger') {
      const hillOpt = sessionOptions(step).find((o) => o.sourceCard === HILL_FARMER || o.value === HILL_FARMER)
      if (hillOpt) step = session.resolveChoice(0, hillOpt.value)
    }
    if (step.interaction.stateId === 'wait' && step.interaction.request.kind === 'select-trigger') {
      const sundayOpt = sessionOptions(step).find((o) => o.sourceCard === SUNDAY_WORKER || o.value === SUNDAY_WORKER)
      if (sundayOpt) step = session.resolveChoice(0, sundayOpt.value)
    }
    expect(step.interaction).toMatchObject({ stateId: 'wait', sourceCard: SUNDAY_WORKER })
    const secondPlowPrompt = resolveNonSkipChoice(session, step)
    assert(
      secondPlowPrompt.interaction.stateId === 'wait'
      && secondPlowPrompt.interaction.request.kind === 'farm-select'
      && secondPlowPrompt.interaction.request.farm.farmType === 'plow',
    )
    let afterSecondPlow = session.commitSelectionChoice(0, { tile: { row: 0, col: 3 } })
    while (
      afterSecondPlow.interaction.stateId === 'wait'
      && afterSecondPlow.interaction.request.kind === 'select-trigger'
    ) {
      const nextOpt = sessionOptions(afterSecondPlow).find((o) => !o.disabled && o.value !== '__pass__')
      if (!nextOpt) break
      afterSecondPlow = session.resolveChoice(0, nextOpt.value)
    }
    expect(afterSecondPlow.ok, afterSecondPlow.error).toBe(true)
    expect(afterSecondPlow.state.players[0]!.fields).toHaveLength(2)
    expect(afterSecondPlow.state.players[0]!.resources.food).toBe(3)
  })

  it('stays silent outside rounds 7/14, on worker-less card jumps, and when target cannot execute again after paying 1 food', () => {
    for (const round of [6, 8]) {
      const s = setup(round, (state) => {
        state.players[0]!.occupationPlayed = [SUNDAY_WORKER]
        state.actionSpaces.find((sp) => sp.id === 'forest')!.resources.wood = 3
      })
      const r = s.takeAction(0, 'forest')
      expect(r.ok, r.error).toBe(true)
      expect(r.interaction.request.kind).toBe('confirm-next-player')
    }

    const elderSession = setup(7, (state) => {
      const p0 = state.players[0]!
      p0.occupationPlayed = [ELDER, SUNDAY_WORKER]
      p0.cardStates[ELDER] = { counters: { food: 1 } }
      p0.resources.food = 10
      state.actionSpaces.find((sp) => sp.id === 'fishing')!.resources.food = 2
      for (const player of state.players) markAllWorkersUsed(state, player)
    })
    const elderMenu = resolveTriggerIfPresent(elderSession, elderSession.performRoundEnd(), ELDER)
    const elderFished = resolveNonSkipChoice(elderSession, elderMenu)
    expect(elderFished.ok, elderFished.error).toBe(true)
    expect(elderFished.state.events).toContainEqual(
      expect.objectContaining({
        type: 'actionSpace.useStarted',
        spaceId: 'fishing',
        newPlacement: false,
        round: 7,
      }),
    )
    expect(elderFished.interaction.sourceCard).not.toBe(SUNDAY_WORKER)
    expect(elderFished.state.players[0]!.cardStates[SUNDAY_WORKER]?.extraData?.usedRound).toBeUndefined()

    const lastOccSession = setup(7, (state) => {
      const p0 = state.players[0]!
      p0.occupationPlayed = []
      p0.occupationHand = [SUNDAY_WORKER]
      p0.resources.food = 2
    })
    const lessons = lastOccSession.takeAction(0, 'lessons')
    const playedLast =
      lessons.interaction.stateId === 'wait' && sessionOptions(lessons).some((o) => o.value === SUNDAY_WORKER)
        ? lastOccSession.resolveChoice(0, SUNDAY_WORKER)
        : lessons
    expect(playedLast.ok, playedLast.error).toBe(true)
    expect(playedLast.state.players[0]!.occupationPlayed).toEqual([SUNDAY_WORKER])
    expect(playedLast.interaction.request.kind).toBe('confirm-next-player')
  })
})
