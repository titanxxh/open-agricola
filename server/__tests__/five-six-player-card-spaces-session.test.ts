import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState } from '../../shared/contract/types'
import { markAllWorkersUsed, setActiveWorkerCount, setWorkersAtHome } from '../../shared/domain/player'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'

const FILLER = '__test_placeholder__'
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach((session) => session.dispose()))

const make = (playerCount: number, round: number, configure: (state: GameState) => void): GameSession => {
  const session = createWorkSession({
    options: { playerCount },
    configure: (state) => {
      state.round = round
      state.players.forEach((player) => {
        Object.assign(player, {
          minorHand: [FILLER], occupationHand: [FILLER], minorPlayed: [], occupationPlayed: [], improvements: [], cardStates: {},
        })
        Object.assign(player.resources, { wood: 0, clay: 0, reed: 0, stone: 0, food: 10, grain: 0, vegetable: 0 })
        setWorkersAtHome(state, player, 2)
      })
      configure(state)
    },
  })
  sessions.push(session)
  return session
}

const spaceOf = (state: GameState, id: string) => {
  const space = state.actionSpaces.find((candidate) => candidate.id === id)
  if (!space) throw new Error(`missing space ${id}`)
  return space
}

const occupy = (state: GameState, seat: number, id: string, worker = 0) => {
  const player = state.players[seat]!
  spaceOf(state, id).takenBy = [{ playerId: player.id, workerId: player.workers[worker]!.id }]
}

const giveThirdRoom = (state: GameState, seat: number) => {
  const player = state.players[seat]!
  player.rooms = 3
  player.roomTiles = [{ row: 0, col: 0 }, { row: 1, col: 0 }, { row: 2, col: 0 }]
}

const goods = (response: SessionResponse, seat = 0) => response.state.players[seat]!.resources
const promptSource = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' ? response.interaction.sourceCard : undefined

const MARKETS = [[4, 'resource-market-4'], [5, 'resource-market-56'], [6, 'resource-market-56']] as const
const GROVES = [[4, 'grove'], [5, 'grove-56'], [6, 'grove-56']] as const

describe('cards that name a board space work on the 5 and 6 player boards', () => {
  it.each(MARKETS)('A163 Building Expert adds 1 wood with the first person in a %i-player game', (playerCount, market) => {
    const session = make(playerCount, 1, (state) => { state.players[0]!.occupationPlayed = ['A163_BuildingExpert'] })
    const base = playerCount === 4 ? 0 : 1
    expect(goods(session.takeAction(0, market)).wood).toBe(base + 1)
  })

  it('negative: A163 Building Expert ignores another space', () => {
    const session = make(5, 1, (state) => {
      state.players[0]!.occupationPlayed = ['A163_BuildingExpert']
      spaceOf(state, 'hollow-56').resources.clay = 3
    })
    expect(goods(session.takeAction(0, 'hollow-56'))).toMatchObject({ wood: 0, clay: 3 })
  })

  it.each([3, 4, 5, 6])('B129 Seatmate enters round space 13 beside either neighbour in a %i-player game', (playerCount) => {
    for (const seat of [1, playerCount - 1]) {
      const session = make(playerCount, 13, (state) => {
        state.players[0]!.occupationPlayed = ['B129_Seatmate']
        revealRoundSpaces(state, 'fencing')
        occupy(state, seat, state.roundActionOrder[12]!)
      })
      expect(session.getActionAvailability(0)[session.state.roundActionOrder[12]!]).toBe(true)
    }
  })

  it.each([[4, 2], [5, 2], [5, 3], [6, 2], [6, 3], [6, 4]])(
    'negative: B129 Seatmate stays out in a %i-player game when seat %i is on round space 13',
    (playerCount, seat) => {
      const session = make(playerCount, 13, (state) => {
        state.players[0]!.occupationPlayed = ['B129_Seatmate']
        revealRoundSpaces(state, 'fencing')
        occupy(state, seat, state.roundActionOrder[12]!)
      })
      const round13 = session.state.roundActionOrder[12]!
      expect(session.getActionAvailability(0)[round13]).toBe(false)
      expect(session.takeAction(0, round13).ok).toBe(false)
    },
  )

  it.each(MARKETS)('B156 Storehouse Keeper offers clay or grain in a %i-player game', (playerCount, market) => {
    const session = make(playerCount, 1, (state) => { state.players[0]!.occupationPlayed = ['B156_StorehouseKeeper'] })
    const offered = session.takeAction(0, market)
    expect(promptSource(offered)).toBe('B156_StorehouseKeeper')
    if (offered.interaction.stateId !== 'wait') return
    const choices = (offered.interaction.request.options ?? []).map((option) => option.value)
    expect(choices).toHaveLength(2)
    expect(goods(session.resolveChoice(0, choices[1]!))).toMatchObject({ clay: 0, grain: 1 })
  })

  it('negative: B156 Storehouse Keeper ignores the 6-player Resource Trade', () => {
    const session = make(6, 1, (state) => { state.players[0]!.occupationPlayed = ['B156_StorehouseKeeper'] })
    expect(promptSource(session.takeAction(0, 'resource-trade-6'))).not.toBe('B156_StorehouseKeeper')
  })

  it.each(GROVES)('B158 District Manager pays 5 food for Forest and Grove in a %i-player game', (playerCount, grove) => {
    for (const [second, gained] of [[grove, 5], ['fishing', 0]] as const) {
      const session = make(playerCount, 5, (state) => {
        state.players.forEach((player) => { setActiveWorkerCount(player, 2); markAllWorkersUsed(state, player) })
        state.players[0]!.occupationPlayed = ['B158_DistrictManager']
        occupy(state, 0, 'forest', 0)
        occupy(state, 0, second, 1)
      })
      const before = session.state.players[0]!.resources.food
      expect(goods(session.performRoundEnd()).food - before).toBe(gained)
    }
  })

  it.each([2, 3, 4, 5, 6])('C023 Job Contract links the Lessons next to Day Laborer in a %i-player game', (playerCount) => {
    const session = make(playerCount, 5, (state) => {
      const player = state.players[0]!
      player.minorPlayed = ['C023_JobContract']
      player.occupationHand = ['A113_HeresyTeacher']
      player.resources.food = 0
    })
    const offered = session.takeAction(0, 'day-laborer')
    expect(promptSource(offered)).toBe('C023_JobContract')
    if (offered.interaction.stateId !== 'wait') return
    const accept = (offered.interaction.request.options ?? []).find((option) => option.value !== '__skip__')!
    const response = session.resolveChoice(0, accept.value)
    const used = response.state.actionSpaces
      .filter((space) => space.id.startsWith('lessons') && space.takenBy.some((worker) => worker.playerId === response.state.players[0]!.id))
      .map((space) => space.id)
    expect(used).toEqual(['lessons'])
    expect(goods(response).food).toBe(2)
  })

  it.each([[4, 'lessons-4'], [5, 'lessons-56-2f']] as const)(
    'negative: C023 Job Contract is not offered in a %i-player game when only %s is free',
    (playerCount, free) => {
      const session = make(playerCount, 5, (state) => {
        const player = state.players[0]!
        player.minorPlayed = ['C023_JobContract']
        player.occupationHand = ['A113_HeresyTeacher']
        occupy(state, 1, 'lessons')
        expect(spaceOf(state, free).takenBy).toEqual([])
      })
      expect(promptSource(session.takeAction(0, 'day-laborer'))).not.toBe('C023_JobContract')
    },
  )

  it.each([
    [5, 'copse-56', 'grove-56'], [6, 'copse-56', 'grove-56'], [4, 'grove', 'resource-market-4'], [3, 'lessons-3', 'hollow'],
  ])('C117 Legworker gives 1 wood in a %i-player game when a person on %s is next to %s', (playerCount, mine, used) => {
    for (const [seat, gained] of [[0, 1], [1, 0]] as const) {
      const session = make(playerCount, 5, (state) => {
        state.players[0]!.occupationPlayed = ['C117_Legworker']
        occupy(state, seat, mine)
        Object.assign(spaceOf(state, used).resources, used === 'hollow' ? { clay: 1 } : {})
        if (used === 'grove-56') spaceOf(state, used).resources.wood = 2
      })
      expect(goods(session.takeAction(0, used)).wood).toBe((used === 'grove-56' ? 2 : 0) + gained)
    }
  })

  it.each([[2, 'reed-bank', 10], [4, 'reed-bank', 8]])(
    'negative: C117 Legworker does not join Reed Bank to a round space in a %i-player game',
    (playerCount, used, round) => {
      const session = make(playerCount, 14, (state) => {
        state.players[0]!.occupationPlayed = ['C117_Legworker']
        revealRoundSpaces(state, 'fencing')
        occupy(state, 0, state.roundActionOrder[round - 1]!)
        spaceOf(state, used).resources.reed = 1
      })
      expect(goods(session.takeAction(0, used))).toMatchObject({ wood: 0, reed: 1 })
    },
  )

  it('negative: C117 Legworker does not join Farm Expansion to Grove in a 4-player game', () => {
    const session = make(4, 5, (state) => {
      state.players[0]!.occupationPlayed = ['C117_Legworker']
      occupy(state, 0, 'farm-expansion')
      spaceOf(state, 'grove').resources.wood = 2
    })
    expect(goods(session.takeAction(0, 'grove')).wood).toBe(2)
  })

  it.each(GROVES)('C145 Forest Reviewer pays 1 reed for Forest and Grove in a %i-player game', (playerCount, grove) => {
    for (const [taken, used, reed] of [['forest', grove, 1], [grove, 'forest', 1], ['fishing', 'forest', 0]] as const) {
      const session = make(playerCount, 5, (state) => {
        state.players[0]!.occupationPlayed = ['C145_ForestReviewer']
        occupy(state, 1, taken)
        spaceOf(state, used).resources.wood = 2
      })
      expect(goods(session.takeAction(0, used)).reed).toBe(reed)
    }
  })

  it('C154 Twin Researcher compares Forest with Riverbank Forest in both directions', () => {
    for (const used of ['forest', 'riverbank-forest-56']) {
      for (const [riverbankWood, offered] of [[3, true], [4, false]] as const) {
        const session = make(5, 5, (state) => {
          state.players[0]!.occupationPlayed = ['C154_TwinResearcher']
          for (const id of ['grove-56', 'copse-56']) spaceOf(state, id).resources.wood = 7
          spaceOf(state, 'forest').resources.wood = 3
          spaceOf(state, 'riverbank-forest-56').resources.wood = riverbankWood
        })
        expect(promptSource(session.takeAction(0, used)) === 'C154_TwinResearcher').toBe(offered)
      }
    }
  })

  it.each(MARKETS)('D156 Retail Dealer gives 1 grain and 1 food until it is empty in a %i-player game', (playerCount, market) => {
    for (const [remaining, gained] of [[3, 1], [0, 0]] as const) {
      const session = make(playerCount, 5, (state) => {
        state.players[0]!.occupationPlayed = ['D156_RetailDealer']
        state.players[0]!.cardStates = { D156_RetailDealer: { extraData: { remaining } } }
      })
      const response = session.takeAction(0, market)
      const spaceFood = playerCount === 4 ? 1 : 0
      expect(goods(response)).toMatchObject({ grain: gained, food: 10 + spaceFood + gained })
      expect(response.state.players[0]!.cardStates.D156_RetailDealer?.extraData?.remaining).toBe(remaining - gained)
    }
  })

  it('D160 Midwife gets 1 grain when an opponent grows with the first person on the 5-player Wish for Children', () => {
    for (const [used, grain] of [['modest-wish-children-56', 1], ['day-laborer', 0]] as const) {
      const session = make(5, 6, (state) => {
        state.currentPlayerIndex = 1
        state.players[0]!.occupationPlayed = ['D160_Midwife']
        giveThirdRoom(state, 1)
      })
      expect(goods(session.takeAction(1, used)).grain).toBe(grain)
    }
  })

  it('E021 Sheep Rug enters the occupied 5-player Wish for Children, and only with the card', () => {
    for (const played of [['E021_SheepRug'], []]) {
      const session = make(5, 6, (state) => {
        state.players[0]!.minorPlayed = played
        giveThirdRoom(state, 0)
        occupy(state, 1, 'modest-wish-children-56')
      })
      const response = session.takeAction(0, 'modest-wish-children-56')
      expect(response.ok).toBe(played.length > 0)
      expect(response.state.players[0]!.workers.filter((worker) => worker.isActive)).toHaveLength(played.length > 0 ? 3 : 2)
    }
  })

  it.each(MARKETS)('E150 Rock Beater uses the occupied Resource Market in a %i-player game, and only with the card', (playerCount, market) => {
    for (const played of [['E150_RockBeater'], []]) {
      const session = make(playerCount, 5, (state) => {
        state.players[0]!.occupationPlayed = played
        occupy(state, 1, market)
      })
      const response = session.takeAction(0, market)
      expect(response.ok).toBe(played.length > 0)
      expect(goods(response).stone).toBe(played.length > 0 ? 1 : 0)
    }
  })
})
