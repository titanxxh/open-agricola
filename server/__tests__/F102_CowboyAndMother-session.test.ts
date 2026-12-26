import { afterEach, describe, expect, it } from 'vitest'
import { markAllWorkersUsed, setActiveWorkerCount } from '../../shared/domain/player'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { confirmNextPlayer } from './_helpers/pending-confirms'
import { cardSession, disposeCardSessions, goodsOf, ok, settle, use, waiting } from './_helpers/single-card-session'

const CARD_ID = 'F102_CowboyAndMother'
afterEach(disposeCardSessions)

const setup = (round: number, { people = 2, played = true } = {}) => cardSession({ round }, (player, state) => {
  if (played) player.occupationPlayed = [CARD_ID]
  for (const seat of state.players) seat.resources.food = 20
  setActiveWorkerCount(player, people)
})

const useSpaces = (session: GameSession, spaces: string[]): SessionResponse => {
  let response = session.getState()
  for (const [index, space] of spaces.entries()) {
    if (index > 0) {
      markAllWorkersUsed(session.state, session.state.players[1]!)
      session.state.currentPlayerIndex = 0
      session.loadState(session.state)
    }
    response = use(session, space)
  }
  if (response.interaction.stateId === 'wait' && response.interaction.request.kind === 'confirm-next-player') response = ok(confirmNextPlayer(session))
  return response
}

const endWork = (session: GameSession, spaces: string[]): SessionResponse => {
  useSpaces(session, spaces)
  for (const player of session.state.players) markAllWorkersUsed(session.state, player)
  session.loadState(session.state)
  return ok(session.performRoundEnd())
}

const cardChoices = (response: SessionResponse) => {
  const { sourceCard, request } = waiting(response)
  return sourceCard === CARD_ID && request.kind === 'choice' ? request.options : []
}

describe('F102 Cowboy and Mother', () => {
  it('gives 1 food without a choice from round 4 on', () => {
    const response = endWork(setup(4), [])
    expect(response.state.events.some(event => event.type === 'resource.moved' && event.sourceCardId === CARD_ID
      && event.resources.food === 1)).toBe(true)
  })

  it('offers food or any animal from round 8 on', () => {
    const response = endWork(setup(8), [])
    expect(cardChoices(response).map(option => option.effectPreview?.resourcesGained)).toEqual([
      { food: 1 }, { sheep: 1 }, { boar: 1 }, { cattle: 1 },
    ])
  })

  it('offers food, any animal or a field from round 12 on', () => {
    const session = setup(12)
    const offer = endWork(session, [])
    const choices = cardChoices(offer)
    expect(choices).toHaveLength(5)
    const plowing = ok(session.resolveChoice(0, choices[4]!.value))
    expect(waiting(plowing).request.kind).toBe('farm-select')
    const plowed = settle(session, ok(session.commitSelectionChoice(0, { tile: { row: 0, col: 1 } })))
    expect(plowed.state.players[0]!.fields).toContainEqual({ row: 0, col: 1, stacks: [] })
  })

  it('lets the owner still take food in round 12', () => {
    const session = setup(12)
    const offer = endWork(session, [])
    const before = goodsOf(offer).food
    expect(goodsOf(settle(session, ok(session.resolveChoice(0, cardChoices(offer)[0]!.value)))).food).toBe(before + 1)
  })

  const paid = (response: SessionResponse) => response.state.events.some(event =>
    event.type === 'resource.moved' && event.sourceCardId === CARD_ID)

  it('gives nothing before round 4, with 3 people, or without the card', () => {
    expect(paid(endWork(setup(3), []))).toBe(false)
    expect(paid(endWork(setup(5, { people: 3 }), []))).toBe(false)
    expect(paid(endWork(setup(5, { played: false }), []))).toBe(false)
  })

  it.each([
    { uses: 2, expected: true },
    { uses: 3, expected: false },
  ])('counts $uses uses of action spaces, not distinct spaces', ({ uses, expected }) => {
    const session = setup(5)
    const owner = session.state.players[0]!
    session.state.events.push(...Array.from({ length: uses }, (_, index) => ({
      type: 'actionSpace.useStarted' as const, useId: `use-${index}`, spaceId: index < 2 ? 'day-laborer' : 'fishing',
      newPlacement: index === 0, accumulation: {}, workPhase: true, actorPlayerId: owner.id,
      id: `event-${index}`, schemaVersion: 1, round: 5,
    }) as unknown as typeof session.state.events[number]))
    expect(paid(endWork(session, []))).toBe(expected)
  })
})
