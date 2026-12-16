import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, Resource } from '../../shared/contract/types'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { getAvailableStableSupplyCount } from '../../shared/domain/supply-tokens'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { createWorkSession } from './_helpers/session-fixtures'
import { playOccupation, sessionOptions } from './_helpers/card-regression-session'
import { mixedSession } from './_helpers/classic-mixed-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const SHED = 'CWM110_StorageShed'
const WOOD_MINOR = 'C013_WoodSlideHammer'
const BLUEPRINT = 'C027_Blueprint'
const JOINERY = 'Major_Joinery'
const FIREPLACE = 'Major_Fireplace1'
const OCCUPATION = 'A098_StableArchitect'
const SCHOLAR = 'B097_Scholar'
const FREE_MINOR = 'A006_StorageBarn'
const BARN_CATS = 'E043_BarnCats'
const STABLE = { row: 0, col: 2 }
const BUILDING = ['wood', 'clay', 'reed', 'stone'] as const
type Building = typeof BUILDING[number]
const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

function setup(configure?: (state: GameState) => void) {
  const session = createWorkSession({ seed: 917, options: { playerCount: 2 }, configure: state => {
    state.round = 5
    const index = state.roundActionOrder.indexOf('major-improvement')
    const first = state.roundActionOrder[0]!
    state.roundActionOrder[0] = 'major-improvement'
    state.roundActionOrder[index] = first
    for (const player of state.players) {
      for (const key of Object.keys(player.resources)) player.resources[key as keyof Resource] = 0
    }
    state.players[0]!.minorPlayed = [SHED]
    configure?.(state)
  } })
  sessions.push(session)
  return session
}

const ok = (response: SessionResponse) => {
  expect(response.ok, response.error).toBe(true)
  return response
}

const shedGains = (response: SessionResponse) => response.state.events
  .filter(event => event.type === 'resource.moved' && event.sourceCardId === SHED)

const isResourceChoice = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' && response.interaction.sourceCard === SHED
  && sessionOptions(response).length === BUILDING.length

function chooseResource(session: GameSession, response: SessionResponse, resource: Building) {
  expect(isResourceChoice(response), JSON.stringify(response.interaction)).toBe(true)
  const option = sessionOptions(response).find(option => option.effectPreview?.kind === 'resourceExchange'
    && option.effectPreview.resourcesGained?.[resource] === 1)!
  return ok(session.resolveChoice(0, option.value))
}

function enterMeetingPlace(session: GameSession) {
  const response = ok(session.takeAction(0, 'meeting-place'))
  const improvement = sessionOptions(response).find(option => option.value.startsWith('action-improvement-'))!
  return ok(session.resolveChoice(0, improvement.value))
}

const confirmTurn = (session: GameSession, response: SessionResponse) => {
  const interaction = response.interaction
  expect(interaction.stateId === 'wait' && interaction.request.kind).toBe('confirm-next-player')
  return interaction.stateId === 'wait' ? ok(session.resolveChoice(interaction.playerIndex, 'confirm')) : response
}

const chooseIfOffered = (session: GameSession, response: SessionResponse, id: string) =>
  sessionOptions(response).some(option => option.value === id) ? ok(session.resolveChoice(0, id)) : response

describe('classic Storage Shed: playing the card', () => {
  const playShed = (configure?: (state: GameState) => void) => {
    const session = setup(state => {
      const player = state.players[0]!
      player.minorPlayed = []
      player.minorHand = [SHED]
      player.stableTiles = [STABLE]
      configure?.(state)
    })
    const supplyBefore = session.withCtx(() => getAvailableStableSupplyCount(session.state, session.state.players[0]!))
    const offered = enterMeetingPlace(session)
    return { session, supplyBefore, played: chooseIfOffered(session, offered, SHED) }
  }

  it('positive: removes the chosen stable onto the card; it leaves the farm without returning to the supply', () => {
    const { session, supplyBefore, played } = playShed()
    expect(played.state.players[0]!.minorPlayed).toContain(SHED)
    expect(shedGains(played)).toHaveLength(0)
    const removed = ok(session.commitSelectionChoice(0, { positions: ['0-2'] }))
    const player = removed.state.players[0]!
    expect(player.stableTiles).toHaveLength(0)
    expect(player.cardStates[SHED]?.counters?.stable).toBe(1)
    expect(session.withCtx(() => getAvailableStableSupplyCount(session.state, session.state.players[0]!)))
      .toBe(supplyBefore)
    const cards = removed.scores[0]!.categories.find(category => category.key === 'cards')!
    expect(cards.entries).toEqual(expect.arrayContaining([expect.objectContaining({ cardId: SHED, score: 1 })]))
  })

  it('positive: animals that lose the stable are reorganized', () => {
    const { session, played } = playShed(state => {
      const player = state.players[0]!
      const room = player.roomTiles[0]!
      player.resources.sheep = 2
      player.stableAnimals = { '0-2': { animalType: 'sheep', animalCount: 1 } }
      player.houseAnimals = { [`${room.row}-${room.col}`]: 'sheep' }
    })
    expect(played.state.players[0]!.minorPlayed).toContain(SHED)
    const removed = ok(session.commitSelectionChoice(0, { positions: ['0-2'] }))
    expect(removed.state.players[0]!.stableTiles).toHaveLength(0)
    expect(removed.interaction.stateId === 'wait' && removed.interaction.request.kind).toBe('animal-reorg')
  })

  it.each([true, false])('Barn Cats requires a stable still on the farm, used Storage Shed=%s', remove => {
    const { session, played } = playShed(state => {
      const owner = state.players[0]!
      owner.minorHand = remove ? [SHED, BARN_CATS] : [BARN_CATS]
      owner.resources.clay = 2
    })
    if (remove) {
      expect(played.state.players[0]!.minorPlayed).toContain(SHED)
      confirmTurn(session, ok(session.commitSelectionChoice(0, { positions: [STABLE] })))
      confirmTurn(session, ok(session.takeAction(1, 'day-laborer')))
    } else {
      ok(session.undoAction())
    }
    const menu = ok(session.takeAction(0, 'major-improvement'))
    expect(sessionOptions(menu).some(option => option.value === BARN_CATS)).toBe(!remove)
    const cats = session.resolveChoice(0, BARN_CATS)
    expect(cats.ok, cats.error).toBe(!remove)
    expect(cats.state.futureMeeples.filter(item => item.cardId === BARN_CATS).map(item => item.round))
      .toEqual(remove ? [] : [6, 7])
  })

  it('negative: without a stable the card cannot be played', () => {
    const session = setup(state => {
      state.players[0]!.minorPlayed = []
      state.players[0]!.minorHand = [SHED]
    })
    const offered = ok(session.takeAction(0, 'meeting-place'))
    const improvement = sessionOptions(offered).find(option => option.value.startsWith('action-improvement-'))
    if (improvement) {
      const menu = session.resolveChoice(0, improvement.value)
      expect(sessionOptions(menu).map(option => option.value)).not.toContain(SHED)
    }
    expect(session.getState().state.players[0]!.minorPlayed).not.toContain(SHED)
  })
})

describe('classic Storage Shed: building resource before paying', () => {
  it('positive: on a Minor Improvement action the resource arrives before the menu', () => {
    const session = setup(state => { state.players[0]!.minorHand = [WOOD_MINOR] })
    const prompt = enterMeetingPlace(session)
    const after = chooseIfOffered(session, chooseResource(session, prompt, 'wood'), WOOD_MINOR)
    const player = after.state.players[0]!
    expect(player.minorPlayed).toContain(WOOD_MINOR)
    expect(player.resources.wood).toBe(0)
    expect(shedGains(after)).toHaveLength(1)
    expect(player.cardStates[SHED]?.flagged ?? false).toBe(false)
  })

  it('positive: on a Major or Minor Improvement action the resource follows the chosen minor', () => {
    const session = setup(state => {
      state.players[0]!.minorHand = [WOOD_MINOR]
      Object.assign(state.players[0]!.resources, { wood: 1, clay: 2 })
    })
    const menu = ok(session.takeAction(0, 'major-improvement'))
    expect(isResourceChoice(menu)).toBe(false)
    expect(sessionOptions(menu).map(option => option.value)).toEqual(expect.arrayContaining([WOOD_MINOR, FIREPLACE]))
    expect(shedGains(menu)).toHaveLength(0)
    const prompt = ok(session.resolveChoice(0, WOOD_MINOR))
    const after = chooseResource(session, prompt, 'clay')
    expect(after.state.players[0]!.minorPlayed).toContain(WOOD_MINOR)
    expect(after.state.players[0]!.resources).toMatchObject({ wood: 0, clay: 3 })
    expect(shedGains(after)).toHaveLength(1)
  })

  it('negative: on a Major or Minor Improvement action the resource does not open the menu', () => {
    const session = setup(state => {
      state.players[0]!.minorHand = [WOOD_MINOR]
      state.players[0]!.resources.clay = 2
    })
    const menu = ok(session.takeAction(0, 'major-improvement'))
    expect(sessionOptions(menu).map(option => option.value)).not.toContain(WOOD_MINOR)
  })

  it('negative: a major improvement on a Major or Minor Improvement action gives nothing', () => {
    const session = setup(state => { state.players[0]!.resources.clay = 2 })
    const after = chooseIfOffered(session, ok(session.takeAction(0, 'major-improvement')), FIREPLACE)
    expect(after.state.players[0]!.improvements).toContain(FIREPLACE)
    expect(after.state.players[0]!.resources.clay).toBe(0)
    expect(shedGains(after)).toHaveLength(0)
  })

  it('positive: a major played on a Minor Improvement action gets one resource and leaves no marker', () => {
    const session = setup(state => {
      state.players[0]!.minorPlayed = [SHED, BLUEPRINT]
      state.players[0]!.minorHand = [WOOD_MINOR]
      state.players[0]!.resources.wood = 3
    })
    const prompt = enterMeetingPlace(session)
    const menu = chooseResource(session, prompt, 'stone')
    const bought = ok(session.resolveChoice(0, JOINERY))
    let player = bought.state.players[0]!
    expect(player.improvements).toContain(JOINERY)
    expect(player.resources).toMatchObject({ wood: 1, stone: 0 })
    expect(shedGains(bought)).toHaveLength(1)
    expect(player.cardStates[SHED]?.flagged ?? false).toBe(false)
    expect(sessionOptions(menu).map(option => option.value)).toContain(JOINERY)

    confirmTurn(session, bought)
    confirmTurn(session, ok(session.takeAction(1, 'day-laborer')))
    const minor = chooseIfOffered(session, ok(session.takeAction(0, 'major-improvement')), WOOD_MINOR)
    const next = chooseResource(session, minor, 'reed')
    player = next.state.players[0]!
    expect(player.minorPlayed).toContain(WOOD_MINOR)
    expect(player.resources).toMatchObject({ wood: 0, reed: 1 })
  })

  it('negative: nothing affordable blocks after the resource, and undo restores the attempt', () => {
    const session = setup()
    const prompt = enterMeetingPlace(session)
    const blocked = chooseResource(session, prompt, 'reed')
    expect(blocked.interaction.stateId === 'wait' && blocked.interaction.request.kind).toBe('engine-blocked')
    expect(blocked.state.players[0]!.resources.reed).toBe(1)
    const undone = ok(session.undoAction(0))
    expect(undone.state.players[0]!.resources.reed).toBe(0)
    expect(undone.state.players[0]!.cardStates[SHED]?.flagged ?? false).toBe(false)
    expect(undone.state.actionSpaces.find(space => space.id === 'meeting-place')?.takenBy).toHaveLength(0)
  })

  it('negative: an opponent minor, an occupation and an unplayed Storage Shed give nothing', () => {
    const opponent = setup(state => {
      state.players[0]!.minorPlayed = []
      state.players[1]!.minorPlayed = [SHED]
      state.players[0]!.minorHand = [WOOD_MINOR]
      state.players[0]!.resources.wood = 1
    })
    const bought = chooseIfOffered(opponent, ok(opponent.takeAction(0, 'major-improvement')), WOOD_MINOR)
    expect(bought.state.players[0]!.minorPlayed).toContain(WOOD_MINOR)
    expect(shedGains(bought)).toHaveLength(0)

    const lessons = setup(state => {
      state.players[0]!.occupationHand = [OCCUPATION]
    })
    const played = ok(playOccupation(lessons, OCCUPATION))
    expect(played.state.players[0]!.occupationPlayed).toContain(OCCUPATION)
    expect(shedGains(played)).toHaveLength(0)

    const inHand = setup(state => {
      state.players[0]!.minorPlayed = []
      state.players[0]!.minorHand = [SHED, WOOD_MINOR]
      state.players[0]!.resources.wood = 1
    })
    const minor = chooseIfOffered(inHand, ok(inHand.takeAction(0, 'major-improvement')), WOOD_MINOR)
    expect(minor.state.players[0]!.minorPlayed).toContain(WOOD_MINOR)
    expect(shedGains(minor)).toHaveLength(0)
  })
})

describe('classic Storage Shed: only a Minor Improvement action counts', () => {
  const scholarRoundStart = (hand: string[]) => {
    const session = mixedSession(8, (state, player) => {
      player.minorPlayed = [SHED]
      player.occupationPlayed = [SCHOLAR]
      player.minorHand = hand
      player.houseType = 'stone'
      for (const resource of BUILDING) player.resources[resource] = 0
      for (const seat of state.players) markAllWorkersUsed(state, seat)
    })
    return { session, start: ok(session.performRoundEnd()) }
  }

  it('negative: a minor played directly with Scholar gets no building resource', () => {
    const { session, start } = scholarRoundStart([FREE_MINOR])
    const offer = resolveNonSkipChoice(session, start)
    const play = sessionOptions(offer).find(option => option.labelKey === 'actions.improvement.name')
    const chosen = play ? ok(session.resolveChoice(0, play.value)) : offer
    expect(isResourceChoice(offer)).toBe(false)
    expect(isResourceChoice(chosen)).toBe(false)
    const after = chooseIfOffered(session, chosen, FREE_MINOR)
    const player = after.state.players[0]!
    expect(player.minorHand).not.toContain(FREE_MINOR)
    expect(after.state.players[1]!.minorHand).toContain(FREE_MINOR)
    expect(BUILDING.map(resource => player.resources[resource])).toEqual([0, 0, 0, 0])
    expect(shedGains(after)).toHaveLength(0)
    expect(player.cardStates[SHED]?.flagged ?? false).toBe(false)
  })

  it('negative: the Shed does not make an unaffordable minor playable with Scholar', () => {
    const { start } = scholarRoundStart([WOOD_MINOR])
    expect(start.interaction.stateId === 'wait' && start.interaction.sourceCard, JSON.stringify(start.interaction))
      .not.toBe(SCHOLAR)
    const player = start.state.players[0]!
    expect(player.minorHand).toContain(WOOD_MINOR)
    expect(player.resources.wood).toBe(0)
    expect(shedGains(start)).toHaveLength(0)
  })
})
