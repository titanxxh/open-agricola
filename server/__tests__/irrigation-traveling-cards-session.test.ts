import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { getIrrigationMinorDeck } from '../../shared/irrigation/minor-deck'
import { computeScores } from '../../shared/domain/scoring'
import { filterSerializedStateForPlayer } from '../../shared/projections/serialized-state'
import { serializeSessionSnapshot } from '../../shared/session/serialization'
import type { InitialStateOptions } from '../../shared/session/state-bootstrap'
import { createIrrigationGame, enterHarvestRound, irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import { forkSession } from './_helpers/session-fixtures'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const game = (configure: (state: GameState, player: PlayerState) => void, options: InitialStateOptions = {}) => {
  const session = createIrrigationGame(configure, options)
  sessions.push(session)
  return session
}
const seat = (session: GameSession, index: number) => session.state.players[index]!
const asked = (response: SessionResponse) => {
  expect(response.ok, response.error).toBe(true)
  if (response.interaction.stateId !== 'wait' || response.interaction.request.kind !== 'choice') return undefined
  return { player: response.interaction.playerIndex, options: response.interaction.request.options, promptKey: response.interaction.promptKey }
}
const answer = (session: GameSession, response: SessionResponse, wanted: (option: NonNullable<ReturnType<typeof asked>>['options'][number]) => boolean) => {
  const prompt = asked(response)
  const option = prompt?.options.find(wanted)
  if (!prompt || !option) throw new Error(JSON.stringify(response.interaction))
  return session.resolveChoice(prompt.player, option.value)
}
const cardPoints = (session: GameSession, index: number, cardId: string) =>
  session.withCtx(() => computeScores(session.state))[index]!.categories.find(({ key }) => key === 'cardBonusVp')
    ?.entries.filter(entry => 'cardId' in entry && entry.cardId === cardId).reduce((sum, { score }) => sum + score, 0) ?? 0

describe.each(irrigationVariants)('W100_GamblingDen: %s', (_name, options) => {
  const DEN = 'W100_GamblingDen'
  const den = (top: string[], food = 5) => {
    const session = game((state, player) => {
      enterHarvestRound(state, 1)
      player.minorPlayed = [DEN]
      player.resources.food = food
      state.irrigationMinorDeck = top
    }, options)
    return { session, start: session.performRoundEnd() }
  }
  const pay = (session: GameSession, response: SessionResponse) => answer(session, response, ({ value }) => value !== '__skip__')

  it.each([
    ['W049_KneadingBoard', 1],
    ['W068_FieldHedge', 1],
    ['W078_ForcingJar', 0],
    ['W111_CanalRealignment', 0],
  ])('reveals %s for 1 food and keeps %i card', (top, kept) => {
    const { session, start } = den([top, 'W015_DrainageShovel'])
    const food = seat(session, 0).resources.food
    const revealed = pay(session, start)
    expect(revealed.ok, revealed.error).toBe(true)
    expect(seat(session, 0).resources.food).toBe(food - 1)
    expect(session.state.irrigationMinorDeck).toEqual(['W015_DrainageShovel'])
    expect(session.state.events.filter(event => event.type === 'card.revealed')).toEqual([
      expect.objectContaining({ cardId: top, playerId: seat(session, 0).id, sourceCardId: DEN, kept: kept === 1, visibility: 'public' }),
    ])
    expect(session.state.log.map(({ key }) => key)).toContain(kept ? 'log.cardRevealedAndKept' : 'log.cardRevealedAndDiscarded')
    expect(cardPoints(session, 0, DEN)).toBe(kept)
    expect(session.undoAction(0)).toMatchObject({ ok: false, error: 'cannot undo past boundary' })
  })

  it('may be declined and stays silent without food or without cards', () => {
    const { session, start } = den(['W049_KneadingBoard'])
    expect(session.resolveChoice(0, '__skip__').ok).toBe(true)
    expect(session.state.irrigationMinorDeck).toEqual(['W049_KneadingBoard'])
    expect(start.interaction.stateId).toBe('wait')
    expect(den([]).start.interaction.stateId).not.toBe('wait')
    expect(den(['W049_KneadingBoard'], 0).start.interaction.stateId).not.toBe('wait')
    expect(session.state.events.some(event => event.type === 'card.revealed')).toBe(false)
  })

  it('collects cards over several rounds and continues after a restore', () => {
    const { session, start } = den(['W049_KneadingBoard', 'W111_CanalRealignment', 'W068_FieldHedge'])
    pay(session, start)
    const restored = forkSession(session)
    sessions.push(restored)
    for (let round = 0; round < 2; round += 1) {
      restored.state.players.forEach(player => { player.resources.food = 20 })
      enterHarvestRound(restored.state, restored.state.round)
      restored.loadState(restored.state)
      pay(restored, restored.performRoundEnd())
    }
    expect(restored.state.irrigationMinorDeck).toEqual([])
    expect(cardPoints(restored, 0, DEN)).toBe(2)
  })

  it('draws from a shuffled W deck that a game without a stored pile builds from its seed', () => {
    const { session, start } = den(['W049_KneadingBoard'])
    delete session.state.irrigationMinorDeck
    const deck = getIrrigationMinorDeck(session.state)
    expect(deck).toHaveLength(119)
    expect(deck).not.toContain(DEN)
    expect(getIrrigationMinorDeck(session.state)).toEqual(deck)
    pay(session, start)
    expect(session.state.irrigationMinorDeck).toEqual(deck.slice(1))
    const seen = session.withCtx(() => filterSerializedStateForPlayer(serializeSessionSnapshot(session.state, session).frame, [seat(session, 1).id]))
    expect(new Set(seen.irrigationMinorDeck)).toEqual(new Set(['?']))
    expect(seen.irrigationMinorDeck).toHaveLength(118)
  })
})

describe.each(irrigationVariants)('W101_SaucerOfMilk: %s', (_name, options) => {
  const MILK = 'W101_SaucerOfMilk'
  const milk = (owner = 0, extra: InitialStateOptions = {}, configure: (state: GameState) => void = () => {}) => {
    const session = game(state => {
      enterHarvestRound(state)
      state.players[owner]!.minorPlayed = [MILK]
      configure(state)
    }, { ...options, ...extra })
    return session
  }
  const untilMilk = (session: GameSession, started = session.performRoundEnd()) => {
    let response = started
    for (let step = 0; step < 20 && response.interaction.stateId === 'wait'; step += 1) {
      const { request, playerIndex } = response.interaction
      const onlySkip = request.kind === 'choice' && request.options.every(({ value }) => value === '__skip__')
      if (!onlySkip && (request.kind === 'choice' || request.kind === 'select-trigger')) return response
      if (onlySkip) response = session.resolveChoice(playerIndex, '__skip__')
      else if (request.kind === 'feed') response = session.resolveChoice(playerIndex, 'confirm', { selections: [] })
      else if (request.kind === 'heating') response = session.resolveChoice(playerIndex, 'confirm', { fuelUsed: request.required, selections: [] })
      else throw new Error(JSON.stringify(response.interaction))
      expect(response.ok, response.error).toBe(true)
    }
    return response
  }
  const isPass = ({ labelKey }: { labelKey: string }) => labelKey === 'actions.pass-minor-card-to-left.name'
  const pays = ({ labelKey }: { labelKey: string }) => labelKey === 'actions.pay.name'

  it('asks for 2 food or a pass, and offers no skip', () => {
    const session = milk()
    const prompt = untilMilk(session)
    expect(asked(prompt)?.options.map(({ value }) => value)).not.toContain('__skip__')
    expect(asked(prompt)?.options).toHaveLength(2)
    const food = seat(session, 0).resources.food
    expect(answer(session, prompt, pays).ok).toBe(true)
    expect(seat(session, 0).resources.food).toBe(food - 2)
    expect(seat(session, 0).minorPlayed).toContain(MILK)
    expect(cardPoints(session, 0, MILK)).toBe(1)
  })

  it('goes into the left player\'s play area without a second demand in this Harvest', () => {
    const session = milk()
    const done = answer(session, untilMilk(session), isPass)
    expect(done.ok, done.error).toBe(true)
    expect(seat(session, 0).minorPlayed).not.toContain(MILK)
    expect(seat(session, 1).minorPlayed).toContain(MILK)
    expect(seat(session, 1).minorHand).not.toContain(MILK)
    expect(JSON.stringify(done.interaction)).not.toContain(MILK)
    expect(session.state.events.filter(event => event.type === 'card.passed')).toEqual([
      expect.objectContaining({ cardId: MILK, fromPlayerId: seat(session, 0).id, toPlayerId: seat(session, 1).id, intoPlay: true }),
    ])
  })

  it('demands again from its new owner, and points stay with the player who paid', () => {
    const session = milk()
    answer(session, untilMilk(session), pays)
    const nextHarvest = (round: number) => {
      session.state.players.forEach(player => { player.resources.food = 20 })
      enterHarvestRound(session.state, round)
      session.loadState(session.state)
      return untilMilk(session)
    }
    answer(session, nextHarvest(7), isPass)
    expect(cardPoints(session, 0, MILK)).toBe(1)
    const demanded = nextHarvest(9)
    expect(asked(demanded)?.player).toBe(1)
    answer(session, demanded, pays)
    expect([0, 1].map(index => cardPoints(session, index, MILK))).toEqual([1, 1])
    answer(session, nextHarvest(11), isPass)
    expect(seat(session, 0).minorPlayed).toContain(MILK)
    expect([0, 1].map(index => cardPoints(session, index, MILK))).toEqual([1, 1])
  })

  it('leaves a solo game when passed', () => {
    const session = milk(0, { playerCount: 1 })
    expect(answer(session, untilMilk(session), isPass).ok).toBe(true)
    expect(seat(session, 0).minorPlayed).not.toContain(MILK)
    expect(session.state.events).toContainEqual(expect.objectContaining({ type: 'card.destroyed', cardId: MILK, reason: 'passed' }))
  })

  it('lets the owner turn Goods into food before answering', () => {
    const session = milk(0, {}, state => {
      state.players[0]!.resources.food = 4
      state.players[0]!.resources.fruit = 2
    })
    const prompt = untilMilk(session)
    expect(seat(session, 0).resources).toMatchObject({ food: 0, fruit: 2 })
    expect(asked(prompt)?.options.map(isPass)).toEqual([true])
    const exchange = session.takeAnytimeAction(0, 'exchange')
    expect(asked(exchange)).toBeDefined()
    const trade = asked(exchange)!.options.find(({ effectPreview }) => JSON.stringify(effectPreview).includes('fruit'))!
    const back = session.resolveChoice(0, `${trade.value.split(':').slice(0, 2).join(':')}:2`)
    expect(back.ok, back.error).toBe(true)
    expect(asked(back)?.options.map(isPass)).toEqual([false, true])
    expect(answer(session, back, pays).ok).toBe(true)
    expect(seat(session, 0).resources).toMatchObject({ food: 0, fruit: 0 })
    expect(cardPoints(session, 0, MILK)).toBe(1)
  })

  it('waits for an answer also when only the pass is left, because food may still come from a card', () => {
    const poor = milk(0, {}, state => { state.players[0]!.resources.food = 4 })
    const onlyPass = untilMilk(poor)
    expect(asked(onlyPass)?.options.map(isPass)).toEqual([true])
    expect(answer(poor, onlyPass, isPass).ok).toBe(true)
    expect(seat(poor, 1).minorPlayed).toContain(MILK)

    const session = milk(0, {}, state => {
      const player = state.players[0]!
      player.minorPlayed.push('CWM096_OakCask')
      player.cardStates.CWM096_OakCask = { counters: { food: 2 } }
      player.resources.food = 4
    })
    expect(asked(untilMilk(session))?.options.map(isPass)).toEqual([true])
    const amounts = session.takeAnytimeAction(0, 'CWM096_OakCask-withdraw-food')
    const back = session.resolveChoice(0, asked(amounts)!.options[1]!.value)
    expect(back.ok, back.error).toBe(true)
    expect(asked(back)?.options.map(isPass)).toEqual([false, true])
    expect(answer(session, back, pays).ok).toBe(true)
    expect(seat(session, 0).resources.food).toBe(0)
    expect(cardPoints(session, 0, MILK)).toBe(1)
  })

  it('cannot be skipped next to another effect at the end of the Harvest', () => {
    const session = milk(0, {}, state => { state.players[0]!.occupationPlayed = ['A145_Ropemaker', 'C113_WinterCaretaker'] })
    const window = untilMilk(session)
    if (window.interaction.stateId !== 'wait' || window.interaction.request.kind !== 'select-trigger') throw new Error(JSON.stringify(window.interaction))
    expect(window.interaction.request.options.find(({ value }) => value === '__pass__')).toMatchObject({ disabled: true })
    expect(session.resolveChoice(0, '__pass__').ok).toBe(false)
    const chosen = session.resolveChoice(0, MILK)
    expect(answer(session, chosen, isPass).ok).toBe(true)
    expect(seat(session, 1).minorPlayed).toContain(MILK)
  })

  it('gives no food to M093_FarmhandsQuarters, which waits for cards that reach the hand', () => {
    if (!options.enableFarmersOfTheMoor) return
    const session = milk(0, {}, state => { state.players[1]!.minorPlayed = ['M093_FarmhandsQuarters'] })
    const prompt = untilMilk(session)
    const food = seat(session, 1).resources.food
    answer(session, prompt, isPass)
    expect(seat(session, 1).minorPlayed).toContain(MILK)
    expect(seat(session, 1).resources.food).toBe(food)
  })

  it('continues after a restore', () => {
    const session = milk()
    const prompt = untilMilk(session)
    const restored = forkSession(session)
    sessions.push(restored)
    expect(answer(restored, prompt, isPass).ok).toBe(true)
    expect(seat(restored, 1).minorPlayed).toContain(MILK)
    expect(answer(session, prompt, pays).ok).toBe(true)
    expect(seat(session, 0).minorPlayed).toContain(MILK)
  })

  it('needs a Cooking Hearth or any Oven', () => {
    const playable = (improvements: string[]) => {
      const session = game((_state, player) => {
        player.minorHand = [MILK, '__test_placeholder__']
        player.improvements = improvements
      }, options)
      try {
        playFromHand(session, MILK)
        return true
      } catch {
        return false
      }
    }
    expect([[], ['Major_Fireplace1'], ['Major_CookingHearth1'], ['Major_ClayOven'], ['Major_StoneOven']].map(playable))
      .toEqual([false, false, true, true, true])
  })
})
