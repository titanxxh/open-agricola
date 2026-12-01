import { describe, expect, it, onTestFinished } from 'vitest'
import { positionKey } from '../../shared/domain/farmyard-geometry'
import { choose } from './_helpers/card-play-lifecycle'
import { assertRejectedUnchanged, getChoiceOptions } from './_helpers/session-assertions'
import { createWorkSession } from './_helpers/session-fixtures'

const market = 'A009_YoungAnimalMarket'
const woodPile = 'B004_WoodPile'

describe('improvement choices after an anytime exchange', () => {
  it.each([
    { playerCount: 2, space: 'major-improvement' },
    { playerCount: 5, space: 'meeting-place' },
  ])('keeps the issued $space menu when the buyer cooks the sheep needed for Young Animal Market', ({ playerCount, space }) => {
    const session = createWorkSession({ seed: 176, options: { playerCount }, configure(state) {
      state.round = 7
      const buyer = state.players[0]!
      buyer.improvements = ['Major_Fireplace1']
      buyer.minorHand = [market, woodPile]
      buyer.resources.food = 0
      buyer.resources.sheep = 1
      buyer.houseAnimals = { [positionKey(buyer.roomTiles[0]!)]: 'sheep' }
    } })
    onTestFinished(() => session.dispose())

    let issued = session.takeAction(0, space)
    const branch = getChoiceOptions(issued).find(option => option.value.startsWith('action-improvement-'))
    if (branch) issued = choose(session, issued, branch.value)
    const offered = getChoiceOptions(issued).map(option => option.value)
    expect(offered).toEqual(expect.arrayContaining([market, woodPile]))

    const exchange = session.takeAnytimeAction(0, 'exchange')
    expect(exchange.ok, exchange.error).toBe(true)
    const resumed = session.resolveChoice(0, 'bulk:0=1')
    expect(resumed.ok, resumed.error).toBe(true)
    expect(resumed.state.players[0]!.resources).toMatchObject({ sheep: 0, food: 2 })
    expect(getChoiceOptions(resumed).map(option => option.value)).toEqual(offered)

    assertRejectedUnchanged(session, () => session.resolveChoice(0, market))
    const bought = choose(session, session.getState(), woodPile)
    expect(bought.state.players[0]!.minorHand).toEqual([market])
    expect(bought.state.players[1]!.minorHand).toContain(woodPile)
    expect(bought.state.players[0]!.resources).toMatchObject({ sheep: 0, food: 2, cattle: 0 })
    expect(bought.state.events).toContainEqual(expect.objectContaining({ type: 'card.passed', cardId: woodPile }))
  })
})
