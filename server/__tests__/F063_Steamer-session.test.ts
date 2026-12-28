import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState } from '../../shared/contract/types'
import { createWorkSession } from './_helpers/session-fixtures'
import { anytimeExchangeSources } from './_helpers/negative-rule-audit'

const CARD_ID = 'F063_Steamer'
const sessions: ReturnType<typeof createWorkSession>[] = []
afterEach(() => sessions.splice(0).forEach(session => session.dispose()))

const setup = (configure: (player: PlayerState, state: GameState) => void) => {
  const session = createWorkSession({
    seed: 6063,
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

describe('F063 Steamer', () => {
  it('positive: converts grain with a vegetable and grain with a sheep at any time', () => {
    const session = setup(player => {
      player.minorPlayed = [CARD_ID]
      Object.assign(player.resources, { grain: 2, vegetable: 1, sheep: 1 })
      player.houseAnimals = { '1-0': 'sheep' }
    })
    expect(anytimeExchangeSources(session.getState())).toContain(CARD_ID)

    let response = session.takeAnytimeAction(0, 'exchange')
    expect(response.ok, response.error).toBe(true)
    expect(response.interaction.stateId).toBe('wait')
    if (response.interaction.stateId !== 'wait') return
    const options = response.interaction.request.options ?? []
    const index = (resource: string) => options
      .find(option => option.sourceCard === CARD_ID && JSON.stringify(option.effectPreview).includes(resource))
      ?.value.split(':')[1]
    response = session.resolveChoice(0, `bulk:${index('vegetable')}=1,${index('sheep')}=1`)

    expect(response.ok, response.error).toBe(true)
    expect(response.state.players[0]!.resources).toMatchObject({ grain: 0, vegetable: 0, sheep: 0, food: 9 })
    expect(response.state.log.filter(entry => entry.key === 'log.bakeBread')).toEqual([])
    expect(response.state.log.filter(entry => entry.key === 'log.actionDetail')
      .map(entry => (entry.params?.detailParts as { costs?: unknown } | undefined)?.costs))
      .toEqual(expect.arrayContaining([{ grain: 1, vegetable: 1 }, { grain: 1, sheep: 1 }]))
  })

  it('negative: offers nothing from the card in hand or without grain', () => {
    const inHand = setup(player => {
      player.minorHand = [CARD_ID]
      Object.assign(player.resources, { grain: 1, vegetable: 1 })
    })
    expect(anytimeExchangeSources(inHand.getState())).not.toContain(CARD_ID)

    const noGrain = setup(player => {
      player.minorPlayed = [CARD_ID]
      Object.assign(player.resources, { vegetable: 1 })
    })
    expect(anytimeExchangeSources(noGrain.getState())).not.toContain(CARD_ID)
  })
})
