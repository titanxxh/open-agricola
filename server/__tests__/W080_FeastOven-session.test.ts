import { afterEach, describe, expect, it } from 'vitest'
import type { PlayerState, Resource } from '../../shared/contract/types'
import { irrigationVariants, playFromHand } from './_helpers/irrigation-fixtures'
import { at, changedGoods, disposeIrrigationSessions, farmer, irrigationGame } from './_helpers/irrigation-card-session'
import { anytimeExchangeSources } from './_helpers/negative-rule-audit'
import { offers, ok, settle, waiting } from './_helpers/single-card-session'
import { revealRoundSpaces } from './_helpers/session-fixtures'

const CARD_ID = 'W080_FeastOven'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W080 Feast Oven: %s', (_name, options) => {
  const kitchen = (goods: Partial<Resource>, configure: (player: PlayerState) => void = () => {}) => irrigationGame((state, player) => {
    revealRoundSpaces(state, 'grain-utilization')
    player.minorPlayed = [CARD_ID]
    Object.assign(player.resources, { food: 0, ...goods })
    const held = (['sheep', 'boar', 'cattle'] as const).filter(animal => goods[animal])
    player.pastures = held.map((animal, row) => ({ id: animal, tiles: [at(row, 4)], animalType: animal, animalCount: 1 }))
    configure(player)
  }, options)

  it.each<[Partial<Resource>, number]>([
    [{ fruit: 1 }, 2], [{ fruit: 1, boar: 1 }, 5], [{ fruit: 1, sheep: 1 }, 5], [{ fruit: 1, cattle: 1 }, 6],
  ])('positive: turns %j into %i food at any time', (goods, food) => {
    const session = kitchen(goods)
    const offer = offers(ok(session.takeAnytimeAction(0, 'exchange')))
      .find(({ paid, gained }) => gained?.food === food && Object.keys(paid ?? {}).length === Object.keys(goods).length)
    expect(offer).toBeDefined()
    settle(session, ok(session.resolveChoice(0, `bulk:${offer!.value.split(':')[1]}=1`)))
    expect(farmer(session).resources).toMatchObject({ fruit: 0, sheep: 0, boar: 0, cattle: 0, food })
  })

  it('positive: bakes 1 fruit with 1 grain into 6 food, as often as both last', () => {
    const session = kitchen({ fruit: 3, grain: 2 })
    const gained = changedGoods(session)
    const baking = ok(session.takeAction(0, 'grain-utilization'))
    expect(waiting(baking).request.options?.map(({ value }) => value)).toEqual([1, 2].map(count => `count-${CARD_ID}-${count}`))
    ok(session.resolveChoice(0, `count-${CARD_ID}-2`))
    expect(gained()).toEqual({ fruit: -2, grain: -2, food: 12 })
  })

  it.each([[3, [], { clay: -3 }], [0, ['Major_Fireplace1'], {}]] as const)(
    'positive: costs %i clay or the Fireplace %j', (clay, improvements, cost) => {
      const session = irrigationGame((_state, player) => {
        player.minorHand = [CARD_ID, '__test_placeholder__']
        player.improvements = [...improvements]
        player.resources.clay = clay
      }, options)
      const gained = changedGoods(session)
      playFromHand(session, CARD_ID)
      expect(farmer(session)).toMatchObject({ minorPlayed: [CARD_ID], improvements: [] })
      expect(gained()).toEqual(cost)
    })

  it('negative: needs fruit for every recipe, does not bake outside Bake Bread, and is silent in the hand', () => {
    expect(anytimeExchangeSources(kitchen({ fruit: 1 }).getState())).toContain(CARD_ID)
    expect(anytimeExchangeSources(kitchen({ sheep: 1, grain: 2 }).getState())).not.toContain(CARD_ID)
    expect(anytimeExchangeSources(kitchen({ fruit: 1 }, player => {
      player.minorPlayed = []
      player.minorHand = [CARD_ID]
    }).getState())).not.toContain(CARD_ID)
    const menu = offers(ok(kitchen({ fruit: 1, grain: 1 }).takeAnytimeAction(0, 'exchange')))
    expect(menu.some(({ paid }) => paid?.fruit && paid.grain)).toBe(false)
  })
})
