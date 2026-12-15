import { describe, expect, it, onTestFinished } from 'vitest'
import type { GameState } from '../../shared/contract/types'
import type { SessionResponse } from '../game/authoritative-session'
import { takeMajorImprovementFromSupply } from '../../shared/cards/major/supply'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { sessionOptions } from './_helpers/card-regression-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const setup = (playerCount: number, configure: (state: GameState) => void) => {
  const session = createWorkSession({
    options: { playerCount },
    configure: state => {
      state.round = 2
      state.ordinaryCardDecks.minor = []
      const owner = state.players[0]!
      Object.assign(owner.resources, { food: 5, wood: 10, stone: 10, clay: 10, reed: 10 })
      configure(state)
    },
  })
  for (const key of ['minorHand', 'occupationHand'] as const) {
    const owner = session.state.players[0]!
    if (owner[key].includes('__test_placeholder__')) owner[key] = []
  }
  onTestFinished(() => session.dispose())
  return session
}

const values = (result: SessionResponse) => sessionOptions(result).map(o => o.value)

const roundEnd = (card: string, configure?: (state: GameState) => void, players = 5) =>
  setup(players, state => {
    state.players[0]!.occupationPlayed = [card]
    for (const player of state.players) markAllWorkersUsed(state, player)
    configure?.(state)
  })

const artist = 'C171_YoungArtist'
const baker = 'E161_ElderBaker'

describe('Direct card plays and Minor Improvement actions', () => {
  it('Scholar cannot build the Stone Oven through Elder Baker without a Minor Improvement action', () => {
    const session = roundEnd('B097_Scholar', state => {
      const owner = state.players[0]!
      owner.houseType = 'stone'
      owner.occupationPlayed.push(baker)
    }, 2)
    const next = session.performRoundEnd()
    expect(next.ok, next.error).toBe(true)
    expect(next.state.round).toBe(3)
    expect(next.interaction.stateId).toBe('idle')
    expect(next.state.players[0]!.improvements).toEqual([])
  })

  it('still offers the Stone Oven on a regular Meeting Place action', () => {
    const session = setup(2, state => {
      state.round = 14
      state.players[0]!.occupationPlayed = [baker]
      state.players[0]!.minorHand = ['A006_StorageBarn']
    })
    const menu = resolveNonSkipChoice(session, session.takeAction(0, 'meeting-place'))
    expect(values(menu)).toContain('Major_StoneOven')
    const built = session.resolveChoice(0, 'Major_StoneOven')
    expect(built.state.players[0]!.improvements).toContain('Major_StoneOven')
  })

  it.each([
    ['C027_Blueprint', 'Major_Joinery', { stone: 9, wood: 8 }],
    ['D026_CarpentersYard', 'Major_Well', { stone: 7, wood: 9, food: 5 }],
    [baker, 'Major_StoneOven', { stone: 7, clay: 9 }],
  ] as const)('Young Artist grants a full Minor Improvement action to %s', (card, major, left) => {
    const session = roundEnd(artist, state => {
      const owner = state.players[0]!
      if (card === baker) owner.occupationPlayed.push(card)
      else owner.minorPlayed = [card]
    })
    const offer = session.performRoundEnd()
    expect(values(offer)).toContain('__skip__')
    const menu = resolveNonSkipChoice(session, offer)
    const result = values(menu).includes(major) ? session.resolveChoice(0, major) : menu
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.improvements).toEqual([major])
    expect(result.state.players[0]!.resources).toMatchObject({ food: 4, ...left })
    if (major === 'Major_Well') expect(result.state.players[0]!.improvements).not.toContain('Major_Joinery')
    expect(result.state.round).toBe(3)
  })

  it('Young Artist offers Packaging Artist’s replacement with no minor in hand', () => {
    const session = roundEnd(artist, state => {
      const owner = state.players[0]!
      owner.occupationPlayed.push('C140_PackagingArtist')
      owner.resources.grain = 1
      takeMajorImprovementFromSupply(state, 'Major_Fireplace1')
      owner.improvements = ['Major_Fireplace1']
    })
    const offer = session.performRoundEnd()
    expect(values(offer)).toContain('__skip__')
    const bake = resolveNonSkipChoice(session, offer)
    const replace = sessionOptions(bake).find(o => o.sourceCard === 'C140_PackagingArtist')
    const rates = replace ? session.resolveChoice(0, replace.value) : bake
    expect(values(rates)).toContain('Major_Fireplace1')
    const result = session.resolveChoice(0, 'Major_Fireplace1')
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.resources).toMatchObject({ grain: 0, food: 6 })
  })

  it('Young Artist lets Field Merchant replace the action without playing the offered minor', () => {
    const session = roundEnd(artist, state => {
      const owner = state.players[0]!
      owner.occupationPlayed.push('B103_FieldMerchant')
      owner.minorHand = ['A006_StorageBarn']
    })
    const choice = resolveNonSkipChoice(session, session.performRoundEnd())
    expect(choice.interaction.stateId).toBe('wait')
    const swap = sessionOptions(choice).find(o => JSON.stringify(o).includes('B103_FieldMerchant'))
    expect(swap).toBeDefined()
    const result = session.resolveChoice(0, swap!.value)
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.minorHand).toEqual(['A006_StorageBarn'])
    expect(result.state.players[0]!.resources.food).toBe(5)
  })

  it('reserves the Young Artist fee before considering a paid minor', () => {
    const session = roundEnd(artist, state => {
      state.players[0]!.resources.food = 1
      state.players[0]!.minorHand = ['C027_Blueprint']
    })
    const next = session.performRoundEnd()
    expect(next.state.round).toBe(3)
    expect(next.state.players[0]!.resources.food).toBe(1)
  })
})

describe('Fast Mason requires the corresponding accumulation space', () => {
  it.each([
    ['resource-market-56', 'stone', 'clay', false],
    ['forest', 'clay', 'wood', false],
    ['western-quarry', 'stone', 'clay', true],
    ['hollow-56', 'clay', 'wood', true],
  ] as const)('checks %s when taking %s', (spaceId, material, house, matches) => {
    const session = setup(6, state => {
      state.round = 14
      const owner = state.players[0]!
      owner.occupationPlayed = ['C169_FastMason']
      owner.houseType = house
      Object.assign(owner.resources, { stone: 0, clay: 0, reed: 0, [material]: 1 })
      const space = state.actionSpaces.find(entry => entry.id === spaceId)!
      if (spaceId !== 'resource-market-56') space.resources[material] = 1
      if (spaceId === 'forest') space.resources.wood = 3
    })
    const collected = session.takeAction(0, spaceId)
    expect(collected.ok, collected.error).toBe(true)
    expect(collected.state.players[0]!.resources[material]).toBe(2)
    if (!matches) {
      expect(collected.interaction).toMatchObject({ request: { kind: 'confirm-next-player' } })
      expect(collected.state.players[0]!.houseType).toBe(house)
      return
    }
    expect(values(collected)).toContain('__skip__')
    const renovated = resolveNonSkipChoice(session, collected)
    expect(renovated.state.players[0]!.houseType).toBe(material)
    expect(renovated.state.players[0]!.resources[material]).toBe(0)
  })
})
