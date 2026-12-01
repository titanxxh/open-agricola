import { afterEach, describe, expect, it } from 'vitest'
import { getWorkersHeldOnCard } from '../../shared/cards/helpers/card-held-workers'
import { pushToCardStack, setCardFlag } from '../../shared/cards/helpers/card-state'
import type { GameState } from '../../shared/contract/types'
import { dispatchableGuests, grantGuest } from '../../shared/domain/guests'
import { markAllWorkersUsed, workersAvailable } from '../../shared/domain/player'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { playMinor, sessionOptions } from './_helpers/card-regression-session'
import { confirmTurns } from './_helpers/classic-fl'
import { createWorkSession } from './_helpers/session-fixtures'
import { resolveNonSkipChoice, resolveSkipChoice } from './_helpers/trigger-select'

const CARD = 'CFL025_Cockaigne'
const GUEST_ROOM = 'E022_GuestRoom'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

function setupRoundThree(configure?: (state: GameState) => void) {
  const session = createWorkSession({
    seed: 2504,
    configure: state => {
      state.round = 3
      const owner = state.players[0]!
      const other = state.players[1]!
      owner.startPlayer = true
      other.startPlayer = false
      owner.minorPlayed = [CARD]
      Object.assign(owner.resources, { food: 1, grain: 1, vegetable: 1, sheep: 1, boar: 1 })
      owner.houseAnimals = { '2-0': 'sheep' }
      owner.stableTiles = [{ row: 0, col: 1 }]
      owner.stableAnimals = { '0-1': { animalType: 'boar', animalCount: 1 } }
      other.resources.food = 4
      for (const p of state.players) markAllWorkersUsed(state, p)
      configure?.(state)
    },
  })
  sessions.push(session)
  return session
}

function prepareRoundFour(session: GameSession) {
  const response = confirmTurns(session, session.performRoundEnd())
  expect(response.state.round).toBe(4)
  return response
}

function acceptCockaigne(session: GameSession) {
  const offer = prepareRoundFour(session)
  expect(offer.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, promptKey: 'ui.cards.CFL025_Cockaigne.stayHome' })
  expect(sessionOptions(offer).some(o => o.sourceCard === CARD && !o.disabled)).toBe(true)
  return confirmTurns(session, resolveNonSkipChoice(session, offer))
}

const cardScore = (response: SessionResponse) =>
  response.scores[0]!.categories.find(category => category.key === 'cardBonusVp')?.entries.find(entry => entry.cardId === CARD)?.score ?? 0

function expectOnlyOpponentPlacements(response: SessionResponse, spaces: string[]) {
  const placements = response.state.events.filter(event => event.type === 'worker.placed').filter(event => event.round === 4)
  expect(placements.map(event => [event.actorPlayerId, event.spaceId])).toEqual(
    spaces.map(spaceId => [response.state.players[1]!.id, spaceId]),
  )
}

describe(CARD, () => {
  it('advances a solo game through a round with both people held and allows placement next round', () => {
    const session = createWorkSession({
      seed: 2504,
      options: { playerCount: 1 },
      configure: state => {
        const owner = state.players[0]!
        owner.minorPlayed = [CARD]
        Object.assign(owner.resources, { food: 1, grain: 1, vegetable: 1, sheep: 1, boar: 1 })
        owner.houseAnimals = { '2-0': 'sheep' }
        owner.stableTiles = [{ row: 0, col: 1 }]
        owner.stableAnimals = { '0-1': { animalType: 'boar', animalCount: 1 } }
      },
    })
    sessions.push(session)
    confirmTurns(session, session.takeAction(0, 'forest'))
    const offer = confirmTurns(session, session.takeAction(0, 'clay-pit'))
    expect(offer.state.round).toBe(2)
    expect(offer.interaction).toMatchObject({ stateId: 'wait', sourceCard: CARD, playerIndex: 0 })
    const resumed = confirmTurns(session, resolveNonSkipChoice(session, offer))
    expect(cardScore(resumed)).toBe(7)
    expect(resumed.state.round).toBe(3)
    expect(resumed.interaction.stateId).toBe('idle')
    const owner = resumed.state.players[0]!
    expect(owner.resources).toMatchObject({ food: 1, grain: 1, vegetable: 1, sheep: 1, boar: 1 })
    expect(getWorkersHeldOnCard(owner, CARD)).toEqual([])
    expect(workersAvailable(resumed.state, owner)).toBe(2)
    expect(resumed.state.events.filter(event => event.round === 2 && event.type === 'worker.placed')).toEqual([])
    expect(resumed.state.events.filter(event => event.round === 2 && event.type === 'work.ended')).toHaveLength(1)
    const placed = session.takeAction(0, 'grain-seeds')
    expect(placed.ok, placed.error).toBe(true)
    expect(placed.state.events).toContainEqual(expect.objectContaining({
      type: 'worker.placed', round: 3, actorPlayerId: owner.id, spaceId: 'grain-seeds',
    }))
  })

  it('forfeits the Keg Guest granted after the other player finishes placing', () => {
    const scholar = 'B097_Scholar'
    const keg = 'CZ314_Keg'
    const session = setupRoundThree(state => {
      const owner = state.players[0]!
      owner.houseType = 'stone'
      owner.occupationPlayed = [scholar]
      owner.minorHand = [keg, '__test_placeholder__']
      owner.resources.wood = 1
      owner.resources.food = 5
    })
    const scholarOffer = prepareRoundFour(session)
    expect(scholarOffer.interaction).toMatchObject({ stateId: 'wait', sourceCard: scholar })
    const offer = resolveNonSkipChoice(session, scholarOffer)
    expect(offer.state.players[1]!.minorHand).toContain(keg)
    expect(offer.interaction).toMatchObject({ stateId: 'wait', sourceCard: CARD })
    const accepted = confirmTurns(session, resolveNonSkipChoice(session, offer))
    expect(cardScore(accepted)).toBe(7)
    expect(accepted.interaction.stateId).toBe('idle')
    expect(accepted.state.currentPlayerIndex).toBe(1)

    const first = confirmTurns(session, session.takeAction(1, 'day-laborer'))
    expect(first.interaction.stateId).toBe('idle')
    expect(first.state.currentPlayerIndex).toBe(1)
    const nextRound = confirmTurns(session, session.takeAction(1, 'grain-seeds'))
    expect(nextRound.state.round).toBe(5)
    expectOnlyOpponentPlacements(nextRound, ['day-laborer', 'grain-seeds'])
    const owner = nextRound.state.players[0]!
    const events = nextRound.state.events.filter(event => event.round === 4)
    expect(events.filter(event => event.type === 'guest.granted' || event.type === 'guest.voided')).toEqual([
      expect.objectContaining({ type: 'guest.granted', cardId: keg, playerId: owner.id, guestId: 'guest:1' }),
      expect.objectContaining({ type: 'guest.voided', cardId: keg, playerId: owner.id, guestId: 'guest:1' }),
    ])
  })

  it('holds the starting family and its Guest for round 4, then releases the family for feeding', () => {
    const session = setupRoundThree(state => {
      grantGuest(state.players[0]!, { sourceCardId: 'CFL026_SpeculoosBakery', round: 4 })
    })
    const accepted = acceptCockaigne(session)
    const owner = accepted.state.players[0]!
    expect(accepted.interaction.stateId).toBe('idle')
    expect(accepted.state.currentPlayerIndex).toBe(1)
    expect(cardScore(accepted)).toBe(7)
    expect(owner.resources).toMatchObject({ food: 1, grain: 1, vegetable: 1, sheep: 1, boar: 1 })
    expect(getWorkersHeldOnCard(owner, CARD)).toEqual(['1', '2', 'guest:1'])
    expect(workersAvailable(accepted.state, owner)).toBe(0)
    expect(dispatchableGuests(accepted.state, owner)).toEqual([])
    expect(accepted.state.log).toContainEqual(expect.objectContaining({ key: 'log.cardTriggered', params: expect.objectContaining({ cardId: CARD }) }))
    expect(accepted.state.events).toContainEqual(expect.objectContaining({ type: 'card.stateChanged', cardId: CARD, key: 'bonusVp', targetPlayerId: owner.id }))

    const first = confirmTurns(session, session.takeAction(1, 'forest'))
    expect(first.state.currentPlayerIndex).toBe(1)
    const feed = confirmTurns(session, session.takeAction(1, 'clay-pit'))
    expect(feed.interaction).toMatchObject({ stateId: 'wait', playerIndex: 0, request: { kind: 'feed', foodUsed: 1, remaining: 3 } })
    expect(getWorkersHeldOnCard(feed.state.players[0]!, CARD)).toEqual([])
    expect(workersAvailable(feed.state, feed.state.players[0]!)).toBe(2)
    expect(feed.state.players[0]!.guests).toEqual([])

    const roundFive = confirmTurns(session, session.resolveChoice(0, 'confirm', { selections: [] }))
    expect(roundFive.state.round).toBe(5)
    expect(roundFive.state.currentPlayerIndex).toBe(0)
    const placed = confirmTurns(session, session.takeAction(0, 'forest'))
    expect(placed.state.events).toContainEqual(expect.objectContaining({
      type: 'worker.placed', round: 5, actorPlayerId: owner.id, spaceId: 'forest',
    }))
  })

  it.each([true, false])('forgoes Guest Room for the round even with stored food (Cockaigne starts: %s)', ownerStarts => {
    const session = setupRoundThree(state => {
      const owner = state.players[0]!
      owner.startPlayer = ownerStarts
      state.players[1]!.startPlayer = !ownerStarts
      owner.resources.food = 5
      owner.minorPlayed.push(GUEST_ROOM)
      pushToCardStack(owner, GUEST_ROOM, ['food'])
      setCardFlag(owner, GUEST_ROOM, true)
    })
    const accepted = acceptCockaigne(session)
    expect(accepted.interaction.stateId).toBe('idle')
    expect(accepted.state.currentPlayerIndex).toBe(1)
    const first = confirmTurns(session, session.takeAction(1, 'forest'))
    expect(first.interaction.stateId).toBe('idle')
    expect(first.state.currentPlayerIndex).toBe(1)
    const after = confirmTurns(session, session.takeAction(1, 'clay-pit'))
    expect(after.state.round).toBe(5)
    expect(after.state.roundPhase).toBe('work')
    expect(after.state.players[0]!.resources).toMatchObject({ food: 1, grain: 1, vegetable: 1, sheep: 1, boar: 1 })
    expectOnlyOpponentPlacements(after, ['forest', 'clay-pit'])
    expect(after.state.players[0]!.cardStates[GUEST_ROOM]?.stack).toEqual(['food'])
    expect(cardScore(after)).toBe(7)
  })

  it('declining preserves both workers for ordinary placement', () => {
    const session = setupRoundThree()
    const declined = confirmTurns(session, resolveSkipChoice(session, prepareRoundFour(session)))
    expect(cardScore(declined)).toBe(0)
    expect(declined.state.currentPlayerIndex).toBe(0)
    expect(workersAvailable(declined.state, declined.state.players[0]!)).toBe(2)
    const placed = confirmTurns(session, session.takeAction(0, 'forest'))
    expect(placed.state.actionSpaces.find(space => space.id === 'forest')?.takenBy).toHaveLength(1)
    expect(placed.state.currentPlayerIndex).toBe(1)
  })

  it.each(['food', 'grain', 'vegetable', 'sheep', 'boar'] as const)('cannot stay home without %s', missing => {
    const session = setupRoundThree(state => {
      const owner = state.players[0]!
      owner.resources[missing] = 0
      if (missing === 'sheep') owner.houseAnimals = {}
      if (missing === 'boar') owner.stableAnimals = {}
    })
    const work = prepareRoundFour(session)
    expect(work.state.roundPhase).toBe('work')
    expect(work.interaction.stateId).toBe('idle')
    expect(work.state.currentPlayerIndex).toBe(0)
    expect(cardScore(work)).toBe(0)
  })

  it('a boar on an animal-holder card does not count as a boar on the farmyard', () => {
    const session = setupRoundThree(state => {
      const player = state.players[0]!
      player.stableAnimals = {}
      player.minorPlayed.push('B012_Stockyard')
      player.cardStates.B012_Stockyard = { extraData: { animalCounts: { boar: 1 } } }
    })
    const work = prepareRoundFour(session)
    expect(work.state.players[0]!.resources.boar).toBe(1)
    expect(work.interaction.stateId).toBe('idle')
    expect(work.state.roundPhase).toBe('work')
  })

  it.each([1, 2])('checks the printed one-occupation limit with %i occupation(s) played', count => {
    const session = createWorkSession({ configure: state => {
      state.players[0]!.minorHand = [CARD]
      state.players[0]!.occupationPlayed = ['A116_WoodCutter', 'D116_TreeInspector'].slice(0, count)
    } })
    sessions.push(session)
    const played = playMinor(session, CARD)
    expect(played.ok, played.error).toBe(true)
    expect(played.state.players[0]!.minorPlayed.includes(CARD)).toBe(count === 1)
    expect(played.state.players[0]!.minorHand.includes(CARD)).toBe(count === 2)
  })
})
