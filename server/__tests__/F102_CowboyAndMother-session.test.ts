import { afterEach, describe, expect, it } from 'vitest'
import { markAllWorkersUsed, setActiveWorkerCount } from '../../shared/domain/player'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { confirmNextPlayer } from './_helpers/pending-confirms'
import { cardSession, disposeCardSessions, goodsOf, ok, settle, use, waiting } from './_helpers/single-card-session'
import { commit, finishRound, turn, wholeRound, type Answer } from './_helpers/whole-round'

const CARD_ID = 'F102_CowboyAndMother'
const SWAGMAN = 'A129_Swagman'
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

  const choose = (value: string): Answer => ({ playerIndex }, session) => session.resolveChoice(playerIndex, value)
  const swagman: Answer = ({ playerIndex, request }, session) =>
    session.resolveChoice(playerIndex, request.options!.find(entry => entry.value !== '__skip__')!.value)
  const earnedIn = (session: GameSession, round: number) => session.state.events.flatMap(event =>
    event.type === 'resource.moved' && event.sourceCardId === CARD_ID && event.round === round ? [event.resources] : [])
  const threeUses = [swagman, commit({ stables: [{ row: 0, col: 2 }] })]
  const twoPeople = (zone: 'hand' | 'played', firstPerson: Answer[]) => {
    const session = wholeRound({ round: 5 }, (player, state) => {
      for (const seat of state.players) seat.resources.food = 20
      player.occupationPlayed = [SWAGMAN, ...(zone === 'played' ? [CARD_ID] : [])]
      if (zone === 'hand') player.occupationHand = [CARD_ID]
      player.resources.wood = 2
      player.pastures = []
    })
    const { round } = session.state
    turn(session, 0, 'grain-seeds', ...firstPerson)
    turn(session, 1, 'forest')
    turn(session, 0, zone === 'hand' ? 'lessons' : 'clay-pit')
    expect(session.state.players[0]!.occupationPlayed).toContain(CARD_ID)
    finishRound(session)
    return { session, round }
  }

  it.each(['hand', 'played'] as const)('counts uses of action spaces, not people placed, with the card %s', zone => {
    const two = twoPeople(zone, [choose('__skip__')])
    expect(earnedIn(two.session, two.round)).toEqual([{ food: 1 }])
    const three = twoPeople(zone, threeUses)
    expect(three.session.state.players[0]!.stableTiles).toHaveLength(1)
    expect(earnedIn(three.session, three.round)).toEqual([])
  })

  it('starts the count again in the next round', () => {
    const { session, round } = twoPeople('played', threeUses)
    expect(earnedIn(session, round)).toEqual([])
    finishRound(session)
    expect(session.state.round).toBe(round + 2)
    expect(earnedIn(session, round + 1)).toEqual([{ food: 1 }])
  })
})
