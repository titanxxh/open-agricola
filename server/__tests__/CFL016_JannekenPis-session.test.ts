import { afterEach, describe, expect, it } from 'vitest'
import { queueFutureMeeples, resolveFutureMeepleRequests } from '../../shared/actions/effects/internal/future-meeples'
import { withActiveRegistry } from '../../shared/cards/active-registry'
import { createOfficialCardRegistry } from '../../shared/cards/__tests__/card-environment'
import type { CustomCardData } from '../../shared/cards/session-card-context'
import type { GameState } from '../../shared/contract/types'
import { markAllWorkersUsed, setActiveWorkerCount } from '../../shared/domain/player'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { playImprovement } from './_helpers/card-play-lifecycle'
import { playMinor, sessionOptions } from './_helpers/card-regression-session'
import { confirmTurns } from './_helpers/classic-fl'
import { createWorkSession } from './_helpers/session-fixtures'

const CARD = 'CFL016_JannekenPis'
const registry = createOfficialCardRegistry()
const MAJOR = 'Major_Well'
const BACKYARD = 'CWM062_BackyardWell'
const spaceId = (well: string) => `${CARD}:${well}`
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

function setup(configure: (state: GameState) => void, customCards?: CustomCardData[]) {
  const session = createWorkSession({
    seed: 16,
    customCards,
    configure: state => {
      state.round = 3
      state.players[0]!.minorHand = [CARD]
      state.players[0]!.resources.stone = 1
      state.players[0]!.resources.food = 10
      configure(state)
    },
  })
  sessions.push(session)
  return session
}

const scheduled = (response: SessionResponse, well: string) => response.state.futureMeeples
  .filter(entry => entry.cardId === well && entry.playerId === response.state.players[0]!.id)
  .map(entry => ({ round: entry.round, food: entry.resources.food }))

describe('Jeanneke-Pis', () => {
  it('costs one stone, scores one point, and repeats the Well schedule including the next payout', () => {
    const session = setup(state => {
      const owner = state.players[0]!
      owner.improvements = [MAJOR]
      queueFutureMeeples(state, { cardId: MAJOR, playerId: owner.id, startRound: 4, count: 5, resources: { food: 1 } })
      withActiveRegistry(registry, () => resolveFutureMeepleRequests(state))
    })
    const purchased = playImprovement(session, CARD, 'meeting-place')
    expect(purchased.state.players[0]!.resources.stone).toBe(0)
    expect(purchased.state.log.some(entry => entry.key === 'log.playMinorImprovement')).toBe(true)
    expect(purchased.scores?.[0]?.categories.find(c => c.key === 'cards')?.entries)
      .toContainEqual(expect.objectContaining({ cardId: CARD, score: 1 }))
    expect(purchased.state.actionSpaces.find(space => space.id === spaceId(MAJOR))?.hostCardId).toBe(MAJOR)
    const rounds = [4, 5, 6, 7, 8].map(round => ({ round, food: 1 }))
    expect(scheduled(purchased, MAJOR)).toEqual(rounds)

    confirmTurns(session, purchased)
    confirmTurns(session, session.takeAction(1, 'grain-seeds'))
    const repeated = session.takeAction(0, spaceId(MAJOR))
    expect(repeated.ok, repeated.error).toBe(true)
    expect(scheduled(repeated, MAJOR)).toEqual([...rounds, ...rounds])
    expect(repeated.state.actionSpaces.find(space => space.id === spaceId(MAJOR))?.takenBy)
      .toEqual([expect.objectContaining({ playerId: repeated.state.players[0]!.id })])
    confirmTurns(session, repeated)
    const next = confirmTurns(session, session.takeAction(1, 'day-laborer'))
    expect(next.state.round).toBe(4)
    expect(next.state.players[0]!.resources.food).toBe(12)
    expect(scheduled(next, MAJOR).some(entry => entry.round === 4)).toBe(false)
  })

  it('uses both wells in one round, leaving the Backyard Well stone placement available', () => {
    const session = setup(state => {
      const owner = state.players[0]!
      owner.improvements = [MAJOR]
      owner.minorPlayed = [BACKYARD]
      setActiveWorkerCount(owner, 4)
      markAllWorkersUsed(state, state.players[1]!)
    })
    const purchased = playImprovement(session, CARD, 'meeting-place')
    const spaces = purchased.state.actionSpaces.filter(space => space.id.startsWith(CARD))
    expect(spaces.map(space => space.hostCardId)).toEqual([MAJOR, BACKYARD])
    confirmTurns(session, purchased)
    confirmTurns(session, session.takeAction(0, spaceId(MAJOR)))
    const used = session.takeAction(0, spaceId(BACKYARD))
    expect(used.ok, used.error).toBe(true)
    expect(used.state.actionSpaces.filter(space => space.id.startsWith(CARD)).map(space => space.takenBy.length)).toEqual([1, 1])
    expect(scheduled(used, BACKYARD)).toEqual([4, 5, 6].map(round => ({ round, food: 1 })))
    expect(used.state.players[0]!.cardStates[BACKYARD]?.flagged).toBeFalsy()
    expect(used.state.players[0]!.farmyardSpaceStates ?? []).toEqual([])
    const next = confirmTurns(session, used)
    const build = next.interaction.anytimeActions.find(action => action.sourceCard === BACKYARD)
    expect(build).toBeDefined()
    const prompt = session.takeAnytimeAction(0, build!.id)
    expect(prompt.interaction.stateId).toBe('wait')
    const placed = session.commitSelectionChoice(0, { positions: ['0-0'] })
    expect(placed.ok, placed.error).toBe(true)
    expect(placed.state.players[0]!.cardStates[BACKYARD]?.flagged).toBe(true)
    expect(placed.state.players[0]!.farmyardSpaceStates).toContainEqual(expect.objectContaining({ resources: { stone: 1 } }))
    expect(scheduled(placed, BACKYARD)).toHaveLength(6)
  })

  it('adds a well bought later, even with no unused tile beside the house', () => {
    const session = setup(state => {
      const owner = state.players[0]!
      owner.improvements = [MAJOR]
      owner.minorPlayed = [CARD]
      owner.minorHand = [BACKYARD]
      Object.assign(owner.resources, { stone: 2, wood: 1 })
      owner.stableTiles = [{ row: 0, col: 0 }, { row: 1, col: 1 }, { row: 2, col: 1 }]
      markAllWorkersUsed(state, state.players[1]!)
    })
    expect(session.state.actionSpaces.map(space => space.id)).not.toContain(spaceId(BACKYARD))
    const purchased = confirmTurns(session, playImprovement(session, BACKYARD, 'meeting-place'))
    expect(purchased.interaction.anytimeActions.some(action => action.sourceCard === BACKYARD)).toBe(false)
    expect(purchased.state.actionSpaces.find(space => space.id === spaceId(BACKYARD))?.hostCardId).toBe(BACKYARD)
    const used = session.takeAction(0, spaceId(BACKYARD))
    expect(used.ok, used.error).toBe(true)
    expect(scheduled(used, BACKYARD)).toEqual([4, 5, 6].map(round => ({ round, food: 1 })))
    expect(used.state.players[0]!.cardStates[BACKYARD]?.flagged).toBeFalsy()
    expect(used.state.players[0]!.farmyardSpaceStates ?? []).toEqual([])
  })

  it.each([
    ['Major_Well2', 5], ['D044_ForestWell', 2], ['D045_SheepWell', 1],
  ] as const)('runs %s with the current supply', (well, count) => {
    const session = setup(state => {
      const owner = state.players[0]!
      if (well === 'Major_Well2') owner.improvements = [well]
      else owner.minorPlayed = [well]
      Object.assign(owner.resources, { wood: 2, sheep: 1 })
      owner.houseAnimals = { '1-0': 'sheep' }
      markAllWorkersUsed(state, state.players[1]!)
    })
    confirmTurns(session, playImprovement(session, CARD, 'meeting-place'))
    const used = session.takeAction(0, spaceId(well))
    expect(used.ok, used.error).toBe(true)
    expect(scheduled(used, well)).toEqual(Array.from({ length: count }, (_, i) => ({ round: i + 4, food: 1 })))
  })

  it('also recognizes a Well played in the occupation zone', () => {
    const well = { id: 'CUSTOM_VillageSpring', name: 'Village Well', deck: 'custom', number: 2, desc: [] }
    const session = setup(state => {
      state.players[0]!.occupationPlayed = [well.id]
    }, [{ cardType: 'occupation', cardJson: well }])
    const bought = playImprovement(session, CARD, 'meeting-place')
    expect(bought.state.players[0]!.minorPlayed).toContain(CARD)
    expect(bought.state.actionSpaces.find(space => space.id === spaceId(well.id))?.hostCardId).toBe(well.id)
  })

  it('requires a played card whose name ends with the word Well', () => {
    const lookalike = { id: 'CUSTOM_WishWell', name: 'WishWell', deck: 'custom', number: 1, desc: [] }
    const session = setup(state => {
      state.players[0]!.occupationPlayed = [lookalike.id]
      state.players[0]!.minorHand.push(BACKYARD)
      state.players[1]!.improvements = [MAJOR]
    }, [{ cardType: 'occupation', cardJson: lookalike }])
    const blocked = playMinor(session, CARD)
    expect(sessionOptions(blocked).some(option => option.value === CARD && !option.disabled)).toBe(false)
    expect(blocked.state.players[0]!.minorHand).toContain(CARD)
    expect(blocked.state.players[0]!.resources.stone).toBe(1)
    expect(blocked.state.actionSpaces.some(space => space.id.startsWith(CARD))).toBe(false)
  })

  it('rejects the opponent on either well without changing resources or occupancy', () => {
    const session = setup(state => {
      state.players[0]!.improvements = [MAJOR]
      state.players[0]!.minorPlayed = [BACKYARD]
    })
    confirmTurns(session, playImprovement(session, CARD, 'meeting-place'))
    expect(session.state.currentPlayerIndex).toBe(1)
    const before = JSON.stringify(session.state)
    for (const well of [MAJOR, BACKYARD]) {
      const denied = session.takeAction(1, spaceId(well))
      expect(denied.ok).toBe(false)
      expect(JSON.stringify(session.state)).toBe(before)
    }
  })
})
