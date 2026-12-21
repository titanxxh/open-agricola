import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession, revealRoundSpaces } from './_helpers/session-fixtures'
import { anytimeExchangeSources } from './_helpers/negative-rule-audit'

const CARD_ID = 'F060_StoneKitchen'
const sessions: ReturnType<typeof createWorkSession>[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6060,
    configure: state => {
      for (const player of state.players) {
        player.minorHand = ['__test_placeholder__']
        player.occupationHand = ['__test_placeholder__']
        player.minorPlayed = []
        player.occupationPlayed = []
        player.improvements = []
        player.cardStates = {}
        Object.assign(player.resources, { food: 0, grain: 0, vegetable: 0, sheep: 0, boar: 0, cattle: 0 })
      }
      configure(state.players[0]!, state)
    },
  })
  sessions.push(session)
  return session
}

const tradeIndex = (options: { value: string; sourceCard?: string; effectPreview?: unknown }[], resource: string) => options
  .find(option => option.sourceCard === CARD_ID && JSON.stringify(option.effectPreview).includes(resource))
  ?.value.split(':')[1]

describe('F060 Stone Kitchen', () => {
  it('positive: cooks a vegetable and a wild boar at the printed rates at any time', () => {
    const session = setup(player => {
      player.minorPlayed = [CARD_ID]
      Object.assign(player.resources, { vegetable: 1, boar: 1 })
      player.houseAnimals = { '1-0': 'boar' }
    })
    let response = session.takeAnytimeAction(0, 'exchange')
    expect(response.ok, response.error).toBe(true)
    if (response.interaction.stateId !== 'wait') throw new Error('Expected the exchange menu')
    const options = response.interaction.request.options ?? []
    response = session.resolveChoice(0, `bulk:${tradeIndex(options, 'vegetable')}=1,${tradeIndex(options, 'boar')}=1`)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ vegetable: 0, boar: 0, food: 7 })
  })

  it('positive: bakes one grain into three food with the Bake Bread action', () => {
    const session = setup((player, state) => {
      player.minorPlayed = [CARD_ID]
      player.resources.grain = 2
      state.round = 3
      revealRoundSpaces(state, 'grain-utilization')
    })
    let response = session.takeAction(0, 'grain-utilization')
    expect(response.ok, response.error).toBe(true)
    if (response.interaction.stateId !== 'wait') throw new Error('Expected the baking choice')
    const values = response.interaction.request.options?.map(option => option.value) ?? []
    expect(values).toContain(`count-${CARD_ID}-2`)
    response = session.resolveChoice(0, `count-${CARD_ID}-1`)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ grain: 1, food: 3 })
  })

  it('negative: grain is not an anytime recipe and the card in hand offers nothing', () => {
    const grainOnly = setup(player => {
      player.minorPlayed = [CARD_ID]
      player.resources.grain = 2
    })
    expect(anytimeExchangeSources(grainOnly.getState())).not.toContain(CARD_ID)

    const inHand = setup(player => {
      player.minorHand = [CARD_ID]
      player.resources.vegetable = 1
    })
    expect(anytimeExchangeSources(inHand.getState())).not.toContain(CARD_ID)
  })
})
