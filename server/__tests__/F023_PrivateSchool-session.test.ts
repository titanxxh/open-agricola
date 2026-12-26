import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState } from '../../shared/contract/types'
import { setNewbornCount, markAllWorkersUsed } from '../../shared/domain/player'
import { getRegisteredPlayerActionSpaceIds } from '../../shared/cards/player-action-space'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { restoreSession } from './_helpers/card-play-lifecycle'
import { autoAdvanceRoundEnd } from './_helpers/round-end'
import { cardSession, disposeCardSessions, goodsOf, nextTurn, occupy, offers, ok, playMinor, settle, use, waiting } from './_helpers/single-card-session'

const CARD_ID = 'F023_PrivateSchool'
const FIRST = 'A116_WoodCutter'
const SECOND = 'A098_StableArchitect'
const PLAYED = 'A100_Curator'

afterEach(disposeCardSessions)

const school = (configure: (owner: PlayerState, guest: PlayerState) => void): GameSession => {
  const session = cardSession({ round: 3 }, (owner, state) => {
    owner.minorHand = [CARD_ID]
    owner.resources.wood = 3
    configure(owner, state.players[1]!)
  })
  const response = playMinor(session, CARD_ID)
  expect(response.state.players[0]!.minorPlayed).toContain(CARD_ID)
  expect(goodsOf(response).wood).toBe(0)
  expect(response.state.actionSpaces.filter(space => space.id === CARD_ID)).toHaveLength(1)
  return session
}

const choose = (session: GameSession, response: SessionResponse, seat: number): SessionResponse =>
  response.state.players[seat]!.occupationPlayed.includes(FIRST) ? response : settle(session, ok(session.resolveChoice(seat, FIRST)))

const enter = (session: GameSession, spaceId = CARD_ID): SessionResponse => nextTurn(session, session.getState(), spaceId)

describe('F023 Private School', () => {
  it('is registered as an action space', () => {
    expect(getRegisteredPlayerActionSpaceIds()).toContain(CARD_ID)
  })

  it('positive: another player pays 1 food to the owner even for a first occupation', () => {
    const session = school((_owner, guest) => {
      guest.occupationHand = [FIRST]
      guest.resources.food = 2
    })
    const response = enter(session)
    const played = choose(session, response, 1)
    expect(played.state.players[1]!.occupationPlayed).toEqual([FIRST])
    expect(goodsOf(played, 1).food).toBe(1)
    expect(goodsOf(played, 0).food).toBe(1)
  })

  it('positive: the owner plays an occupation without any food', () => {
    const session = cardSession({ round: 3 }, owner => {
      owner.minorPlayed = [CARD_ID]
      owner.occupationPlayed = [PLAYED, SECOND]
      owner.occupationHand = [FIRST]
    })
    const response = use(session, CARD_ID)
    const played = choose(session, response, 0)
    expect(played.state.players[0]!.occupationPlayed).toContain(FIRST)
    expect(goodsOf(played).food).toBe(0)
  })

  it('negative: another player without food cannot use it and nothing moves', () => {
    const session = school((_owner, guest) => { guest.occupationHand = [FIRST] })
    const { request } = waiting(session.getState())
    if (request.kind !== 'confirm-next-player') throw new Error(request.kind)
    ok(session.resolveChoice(request.nextPlayerIndex, 'confirm'))
    const response = session.takeAction(1, CARD_ID)
    expect(response.ok).toBe(false)
    expect(goodsOf(response, 0).food).toBe(0)
    expect(response.state.players[1]!.occupationPlayed).toEqual([])
  })

  it('negative: a normal Lessons fee does not go to the owner', () => {
    const session = school((_owner, guest) => {
      guest.occupationHand = [FIRST]
      guest.occupationPlayed = [PLAYED]
      guest.resources.food = 2
    })
    const response = enter(session, 'lessons')
    const played = choose(session, response, 1)
    expect(goodsOf(played, 1).food).toBe(1)
    expect(goodsOf(played, 0).food).toBe(0)
  })

  it('positive: the pending payment survives a save and restore', () => {
    const session = school((_owner, guest) => {
      guest.occupationHand = [FIRST, SECOND]
      guest.resources.food = 1
    })
    expect(offers(enter(session)).map(offer => offer.value)).toEqual(expect.arrayContaining([FIRST, SECOND]))
    const restored = restoreSession(session)
    const played = settle(restored, ok(restored.resolveChoice(1, SECOND)))
    expect(played.state.players[1]!.occupationPlayed).toEqual([SECOND])
    expect([goodsOf(played, 0).food, goodsOf(played, 1).food]).toEqual([1, 0])
  })

  it('positive: Forest School lets the wood that replaces the food go to the owner', () => {
    const session = cardSession({ round: 3 }, (owner, state) => {
      const guest = state.players[1]!
      owner.minorPlayed = [CARD_ID]
      guest.minorPlayed = ['A028_ForestSchool']
      guest.occupationHand = [FIRST]
      guest.resources.wood = 1
      state.currentPlayerIndex = 1
    })
    const response = use(session, CARD_ID, 1)
    const played = choose(session, response, 1)
    expect(played.state.players[1]!.occupationPlayed).toEqual([FIRST])
    expect(goodsOf(played, 0)).toMatchObject({ wood: 1, food: 0 })
  })

  it('Senior Teacher gets nothing from the fee, Writing Desk pays its extra 2 food to the supply', () => {
    const session = cardSession({ round: 3, players: 5 }, (owner, state) => {
      const guest = state.players[1]!
      owner.minorPlayed = [CARD_ID]
      state.players[2]!.occupationPlayed = ['D171_SeniorTeacher']
      guest.minorPlayed = ['D028_WritingDesk']
      guest.occupationHand = [FIRST, SECOND]
      guest.resources.food = 3
      state.currentPlayerIndex = 1
    })
    let response = ok(session.takeAction(1, CARD_ID))
    for (let step = 0; step < 6 && response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice'; step += 1) {
      response = ok(session.resolveChoice(response.interaction.playerIndex, offers(response).find(offer => offer.value !== '__skip__')!.value))
    }
    expect(response.state.players[1]!.occupationPlayed).toHaveLength(2)
    expect([0, 1, 2].map(seat => goodsOf(response, seat).food)).toEqual([1, 0, 1])
  })

  it('Confidant in hand does not close the school to an owner without food', () => {
    const session = cardSession({ round: 3 }, owner => {
      owner.minorPlayed = [CARD_ID]
      owner.occupationPlayed = [PLAYED, SECOND]
      owner.occupationHand = [FIRST, 'B093_Confidant']
    })
    expect(session.getState().actionAvailability?.[CARD_ID]).toBe(true)
    ok(session.takeAction(0, CARD_ID))
  })

  it('Farm School Graduate may not use it', () => {
    for (const graduate of ['F097_FarmSchoolGraduate', 'CWM020_FarmSchoolGraduate']) {
      const session = cardSession({ round: 3 }, owner => {
        owner.minorPlayed = [CARD_ID]
        owner.occupationPlayed = [graduate]
        owner.occupationHand = [FIRST]
      })
      expect(session.takeAction(0, CARD_ID).ok, graduate).toBe(false)
    }
  })

  it('Daycare Center uses it without an occupation cost', () => {
    const session = cardSession({ round: 12, reveal: ['wish-children'] }, (owner, state) => {
      const guest = state.players[1]!
      owner.minorPlayed = [CARD_ID]
      guest.minorPlayed = ['H028_DaycareCenter']
      guest.occupationHand = [FIRST]
      guest.resources.wood = 1
      guest.rooms = 3
      guest.roomTiles.push({ row: 0, col: 0 })
      state.currentPlayerIndex = 1
      occupy(state, 0, 'lessons')
    })
    let response = ok(session.takeAction(1, 'wish-children'))
    for (let step = 0; step < 5 && response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice'; step += 1) {
      response = ok(session.resolveChoice(1, offers(response).find(offer => offer.value !== '__skip__')!.value))
    }
    expect(response.state.players[1]!.occupationPlayed).toEqual([FIRST])
    expect(goodsOf(response, 0).food).toBe(0)
    expect(response.state.actionSpaces.find(space => space.id === CARD_ID)!.resources.wood).toBe(1)
  })

  it('Primary School Teacher offers the free effect only to the owner of the school', () => {
    for (const [seat, free] of [[0, true], [1, false]] as const) {
      const session = cardSession({ round: 3 }, (_owner, state) => {
        const teacher = state.players[seat]!
        state.players[0]!.minorPlayed = [CARD_ID]
        teacher.occupationPlayed = ['H097_PrimarySchoolTeacher']
        teacher.occupationHand = [FIRST]
        setNewbornCount(teacher, 1)
        for (const player of state.players) markAllWorkersUsed(state, player)
      })
      const costs: number[] = []
      autoAdvanceRoundEnd(session, { onChoice: interaction => {
        for (const option of interaction.request.options ?? []) {
          if (option.effectPreview?.kind === 'payment') costs.push(option.effectPreview.resourcesPaid?.food ?? 0)
        }
        return session.resolveChoice(interaction.playerIndex, '__skip__')
      } })
      expect(costs.toSorted(), String(seat)).toEqual(free ? [0, 1] : [1])
    }
  })

  it('Junior Artist may jump to it and still pays the owner', () => {
    const session = cardSession({ round: 3, players: 4 }, (owner, state) => {
      const guest = state.players[1]!
      owner.minorPlayed = [CARD_ID]
      guest.occupationPlayed = ['B152_JuniorArtist']
      guest.occupationHand = [FIRST]
      state.currentPlayerIndex = 1
      occupy(state, 2, 'lessons', 'lessons-4', 'traveling-players')
    })
    let response = ok(session.takeAction(1, 'day-laborer'))
    for (let step = 0; step < 5 && response.interaction.stateId === 'wait' && response.interaction.request.kind === 'choice'; step += 1) {
      response = ok(session.resolveChoice(1, offers(response).find(offer => offer.value !== '__skip__')!.value))
    }
    expect(response.state.players[1]!.occupationPlayed).toContain(FIRST)
    expect([goodsOf(response, 0).food, goodsOf(response, 1).food]).toEqual([1, 0])
  })
})
