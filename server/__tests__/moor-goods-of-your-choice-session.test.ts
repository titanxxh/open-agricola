import { afterEach, describe, expect, it } from 'vitest'
import type { GameSession, SessionResponse } from '../game/authoritative-session'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { getCardStack } from '../../shared/cards/helpers/card-state'
import { createPlayerActionSpaces } from '../../shared/cards/player-action-space'
import { markAllWorkersUsed } from '../../shared/domain/player'
import { createWorkSession } from './_helpers/session-fixtures'
import { autoAdvanceRoundEnd } from './_helpers/round-end'

const sessions: GameSession[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (moor: boolean, configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 1041,
    options: moor ? { enableFarmersOfTheMoor: true, allowIncompleteFarmersOfTheMoorMinorDeal: true } : {},
    configure: state => {
      state.round = 1
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, wood: 0, clay: 0, reed: 0, stone: 0, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0 })
        if (moor) Object.assign(player.resources, { horse: 0, fuel: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const options = (response: SessionResponse) =>
  response.interaction.stateId === 'wait' ? response.interaction.request.options ?? [] : []

describe('goods of your choice in Farmers of the Moor games', () => {
  const collector = (moor: boolean) => setup(moor, (player, state) => {
    player.occupationPlayed = ['C104_Collector']
    state.actionSpaces.push(...createPlayerActionSpaces(state))
  })

  it('positive: Collector offers and gives a horse and fuel', () => {
    const session = collector(true)
    const offer = session.takeAction(0, 'C104_Collector')
    expect(offer.ok, offer.error).toBe(true)
    expect(options(offer).map(option => option.value)).toEqual(expect.arrayContaining(['horse', 'fuel']))

    const response = session.resolveChoice(0, 'wood,clay,reed,stone,horse,fuel')
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 1, clay: 1, reed: 1, stone: 1, horse: 1, fuel: 1, begging: 1, food: 0 })
  })

  it('negative: Collector refuses a horse and fuel without the expansion', () => {
    const session = collector(false)
    const offer = session.takeAction(0, 'C104_Collector')
    expect(options(offer)).toHaveLength(10)

    const response = session.resolveChoice(0, 'wood,clay,reed,stone,horse,fuel')
    expect(response.interaction).toMatchObject({ stateId: 'wait', promptParams: { needed: 6 } })
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 0, begging: 0 })
  })

  const emissary = (moor: boolean) => {
    const session = setup(moor, player => {
      player.occupationPlayed = ['D124_Emissary']
      Object.assign(player.resources, { wood: 1, fuel: 1 })
    })
    const started = session.takeAnytimeAction(0, 'D124-emissary-anytime')
    expect(started.ok, started.error).toBe(true)
    return { session, started }
  }

  it('positive: Emissary takes fuel for one stone', () => {
    const { session, started } = emissary(true)
    const fuel = options(started).find(option => option.effectPreview?.resourcesPaid?.fuel === 1)
    expect(fuel, JSON.stringify(started.interaction)).toBeDefined()
    const response = session.resolveChoice(0, fuel!.value)
    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ wood: 1, fuel: 0, stone: 1 })
    expect(getCardStack(response.state.players[0]!, 'D124_Emissary')).toEqual(['fuel'])
  })

  it('negative: Emissary only takes base goods without the expansion', () => {
    const { started } = emissary(false)
    expect(getCardStack(started.state.players[0]!, 'D124_Emissary')).toEqual(['wood'])
  })

  const acquirer = (moor: boolean, good: 'horse' | 'fuel') => {
    const session = setup(moor, (player, state) => {
      player.occupationPlayed = ['E102_Acquirer']
      state.players.forEach(entry => { entry.resources.food = 10 })
    })
    for (const player of session.state.players) markAllWorkersUsed(session.state, player)
    session.loadState(session.state)
    const offered: string[] = []
    const response = autoAdvanceRoundEnd(session, { onChoice: interaction => {
      const choices = interaction.request.options ?? []
      offered.push(...choices.flatMap(option => Object.keys(option.effectPreview?.resourcesGained ?? {})))
      const wanted = choices.find(option => option.effectPreview?.resourcesGained?.[good])
        ?? choices.find(option => option.value !== '__skip__')
      return session.resolveChoice(interaction.playerIndex, wanted!.value)
    } })
    return { response, offered }
  }

  it.each(['horse', 'fuel'] as const)('positive: Acquirer buys one %s at the start of the round', good => {
    const { response } = acquirer(true, good)
    expect(response.state.players[0]!.resources).toMatchObject({ [good]: 1, food: 8 })
  })

  it('negative: Acquirer does not offer a horse or fuel without the expansion', () => {
    const { offered } = acquirer(false, 'horse')
    expect(offered).toContain('wood')
    expect(offered).not.toContain('horse')
    expect(offered).not.toContain('fuel')
  })
})
