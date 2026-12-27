import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import { setCardFlag } from '../../shared/cards/helpers/card-state'
import { cardSession, disposeCardSessions, endRound, goodsOf, ok, waiting } from './_helpers/single-card-session'

const CARD_ID = 'H096_TravelingSalesman'
const FREE_MINOR = 'A030_BakingSheet'
const PAID_MINOR = 'H061_SimpleFireplace'
const STONE_MINOR = 'E049_Twibil'
const MAJOR = 'Major_Fireplace1'
afterEach(disposeCardSessions)

const setup = ({ hand = [FREE_MINOR, PAID_MINOR], played = true, clay = 0 } = {}) =>
  cardSession({ round: 5, reveal: ['major-improvement'] }, (player, state) => {
    if (played) player.occupationPlayed = [CARD_ID]
    player.minorHand = hand
    Object.assign(player.resources, { food: 10, clay })
    state.availableMajorImprovements = [MAJOR]
  })

const optionsOf = (response: SessionResponse) => response.interaction.stateId === 'wait'
  ? response.interaction.request.options ?? [] : []
const valuesOf = (response: SessionResponse) => optionsOf(response).map(option => option.value)
const open = (session: GameSession, spaceId: string) => {
  const response = ok(session.takeAction(0, spaceId))
  const branch = optionsOf(response).find(option => option.value.startsWith('action-improvement-'))
  return branch ? ok(session.resolveChoice(0, branch.value)) : response
}
const swapOption = (response: SessionResponse) => optionsOf(response).find(option => option.sourceCard === CARD_ID && option.value !== MAJOR)

describe('H096 Traveling Salesman', () => {
  it('builds a major improvement on a Minor Improvement action', () => {
    const session = setup({ clay: 2 })
    const menu = open(session, 'meeting-place')
    expect(valuesOf(menu)).toEqual(expect.arrayContaining([MAJOR, FREE_MINOR]))
    const response = ok(session.resolveChoice(0, MAJOR))
    expect(response.state.players[0]!.improvements).toEqual([MAJOR])
    expect(goodsOf(response).clay).toBe(0)
  })

  it('opens the Minor Improvement action when only a major improvement can be built', () => {
    const session = setup({ hand: ['__test_placeholder__'], clay: 2 })
    expect(open(session, 'meeting-place').state.players[0]!.improvements).toEqual([MAJOR])
  })

  it('plays two minor improvements instead of a major one and does not swap them again', () => {
    const session = setup({ clay: 2 })
    let response = open(session, 'major-improvement')
    const swap = swapOption(response)
    expect(swap, JSON.stringify(response.interaction)).toBeDefined()
    response = ok(session.resolveChoice(0, swap!.value))
    expect(waiting(response).sourceCard).toBe(CARD_ID)
    expect(valuesOf(response)).toEqual([FREE_MINOR, PAID_MINOR])
    response = ok(session.resolveChoice(0, FREE_MINOR))
    if (!response.state.players[0]!.minorPlayed.includes(PAID_MINOR)) response = ok(session.resolveChoice(0, PAID_MINOR))
    expect(response.state.players[0]!.minorPlayed).toEqual([FREE_MINOR, PAID_MINOR])
    expect(response.state.players[0]!.improvements).toEqual([])
  })

  const playExtraEffort = (played: boolean) => {
    const session = setup({ hand: ['F004_ExtraEffort', FREE_MINOR, 'A016_RammedClay'], played })
    let response = open(session, 'meeting-place')
    if (response.state.players[0]!.minorHand.includes('F004_ExtraEffort')) response = ok(session.resolveChoice(0, 'F004_ExtraEffort'))
    return { session, response }
  }

  it('offers two minor improvements when an action allows only a major improvement that is too expensive', () => {
    const { session, response: offer } = playExtraEffort(true)
    const swap = swapOption(offer) ?? optionsOf(offer).find(option => option.value !== '__skip__')
    expect(swap, JSON.stringify(offer.interaction)).toBeDefined()
    let response = ok(session.resolveChoice(0, swap!.value))
    if (!valuesOf(response).includes(FREE_MINOR)) response = ok(session.resolveChoice(0, swapOption(response)!.value))
    expect(valuesOf(response)).not.toContain(MAJOR)
    response = ok(session.resolveChoice(0, FREE_MINOR))
    expect(response.state.players[0]!.minorPlayed).toEqual([FREE_MINOR, 'A016_RammedClay'])
  })

  it('offers nothing on that action while the card is not in play', () => {
    const { response } = playExtraEffort(false)
    expect(response.interaction.stateId === 'wait' && response.interaction.request.kind).toBe('confirm-next-player')
  })

  it('keeps a granted improvement a non-action when it is swapped', () => {
    const session = cardSession({ round: 5 }, (player, state) => {
      player.occupationPlayed = [CARD_ID, 'H095_WellBuilder']
      player.minorHand = ['F004_ExtraEffort', FREE_MINOR, 'A016_RammedClay']
      Object.assign(player.resources, { food: 10, wood: 5, stone: 5 })
      state.availableMajorImprovements = ['Major_Well']
    })
    let response = open(session, 'meeting-place')
    if (response.state.players[0]!.minorHand.includes('F004_ExtraEffort')) response = ok(session.resolveChoice(0, 'F004_ExtraEffort'))
    for (let step = 0; step < 4 && !valuesOf(response).includes(FREE_MINOR); step += 1) response = ok(session.resolveChoice(0, swapOption(response)!.value))
    expect(valuesOf(response)).toContain(FREE_MINOR)
    expect(valuesOf(response)).not.toContain('Major_Well')
  })

  const quarry = (hand: string[], stone: number) => {
    const session = cardSession({ round: 5, reveal: ['western-quarry'] }, (player, state) => {
      player.occupationPlayed = [CARD_ID]
      player.minorPlayed = ['A023_StoneCompany']
      player.minorHand = hand
      state.availableMajorImprovements = []
      state.actionSpaces.find(space => space.id === 'western-quarry')!.resources.stone = stone
    })
    return { session, response: ok(session.takeAction(0, 'western-quarry')) }
  }

  it('does not let two free minor improvements replace an action that must spend stone', () => {
    const { response } = quarry([FREE_MINOR, 'A016_RammedClay'], 2)
    expect(response.interaction.stateId === 'wait' && response.interaction.request.kind).toBe('confirm-next-player')
    expect(goodsOf(response).stone).toBe(2)
  })

  it('spends the stone on the first of the two minor improvements', () => {
    const { session, response: offer } = quarry([FREE_MINOR, STONE_MINOR], 2)
    let response = offer
    for (let step = 0; step < 4 && !valuesOf(response).includes(STONE_MINOR); step += 1) {
      const next = swapOption(response) ?? optionsOf(response).find(option => option.value !== '__skip__')
      response = ok(session.resolveChoice(0, next!.value))
    }
    expect(valuesOf(response)).not.toContain(FREE_MINOR)
    response = ok(session.resolveChoice(0, STONE_MINOR))
    if (!response.state.players[0]!.minorPlayed.includes(FREE_MINOR)) response = ok(session.resolveChoice(0, FREE_MINOR))
    expect(response.state.players[0]!.minorPlayed).toEqual(['A023_StoneCompany', STONE_MINOR, FREE_MINOR])
    expect(goodsOf(response).stone).toBeLessThan(2)
  })

  it('keeps the action space as the origin of both minor improvements', () => {
    const session = setup({ hand: ['B059_FoodChest', FREE_MINOR] })
    session.state.players[0]!.resources.wood = 1
    session.loadState(session.state)
    ok(session.resolveChoice(0, swapOption(open(session, 'major-improvement'))!.value))
    const response = ok(session.resolveChoice(0, 'B059_FoodChest'))
    expect(goodsOf(response)).toMatchObject({ wood: 0, food: 14 })
  })

  it('plays both minor improvements at no cost when the replaced major improvement is free', () => {
    const session = cardSession({ round: 8, players: 3 }, (player, state) => {
      player.occupationPlayed = [CARD_ID, 'G131_Speculator']
      player.minorHand = [PAID_MINOR, STONE_MINOR]
      state.availableMajorImprovements = [MAJOR]
      setCardFlag(player, 'G131_Speculator', true)
    })
    const response = endRound(session, () => {
      const current = session.getState()
      const options = optionsOf(current)
      const next = options.find(option => [PAID_MINOR, STONE_MINOR].includes(option.value))
        ?? swapOption(current) ?? options.find(option => option.value !== '__skip__')
      return session.resolveChoice(0, next!.value)
    })
    expect(response.state.players[0]!.minorPlayed.toSorted()).toEqual([STONE_MINOR, PAID_MINOR])
    expect(response.state.players[0]!.improvements).toEqual([])
    expect(goodsOf(response)).toMatchObject({ clay: 0, stone: 0 })
  })

  it('does not let one minor improvement replace a major one', () => {
    const session = setup({ hand: [FREE_MINOR, STONE_MINOR], clay: 2 })
    ok(session.resolveChoice(0, swapOption(open(session, 'major-improvement'))!.value))
    let response = ok(session.resolveChoice(0, FREE_MINOR))
    expect(waiting(response).request.kind).toBe('engine-blocked')
    response = ok(session.undoAction())
    expect(response.state.players[0]!.minorPlayed).toEqual([])
  })

  it('keeps the normal choice on the Major Improvement space', () => {
    const session = setup({ clay: 2 })
    const response = open(session, 'major-improvement')
    if (!valuesOf(response).includes(MAJOR)) {
      const own = optionsOf(response).find(option => option.sourceCard !== CARD_ID && option.value !== '__skip__')
      ok(session.resolveChoice(0, own!.value))
    }
    const built = ok(session.resolveChoice(0, MAJOR))
    expect(built.state.players[0]!.improvements).toEqual([MAJOR])
    expect(built.state.players[0]!.minorPlayed).toEqual([])
  })

  it('does not offer two minor improvements with fewer than two in hand', () => {
    expect(swapOption(open(setup({ hand: [FREE_MINOR], clay: 2 }), 'major-improvement'))).toBeUndefined()
  })

  it('changes nothing while the card is not in play', () => {
    expect(valuesOf(open(setup({ played: false, clay: 2 }), 'meeting-place'))).not.toContain(MAJOR)
    expect(swapOption(open(setup({ played: false, clay: 2 }), 'major-improvement'))).toBeUndefined()
  })
})
