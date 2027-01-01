import { afterEach, describe, expect, it } from 'vitest'
import type { GameState, PlayerState, Resource } from '../../shared/contract/types'
import { irrigationVariants } from './_helpers/irrigation-fixtures'
import {
  at, disposeIrrigationSessions, expectOffer, expectSameAfterUndoAndRestore, expectTurnEnd, farmer, irrigationGame,
} from './_helpers/irrigation-card-session'
import { accept, offers, ok, settle, skip } from './_helpers/single-card-session'

const CARD_ID = 'W092_LocalMarket'
afterEach(disposeIrrigationSessions)

describe.each(irrigationVariants)('W092 Local Market: %s', (_name, options) => {
  const market = (goods: Partial<Resource>, configure: (state: GameState, player: PlayerState) => void = () => {}) =>
    irrigationGame((state, player) => {
      player.minorPlayed = [CARD_ID]
      player.pastures = [
        { id: 'a', tiles: [at(0, 3)], animalType: null, animalCount: 0 },
        { id: 'b', tiles: [at(1, 3)], animalType: null, animalCount: 0 },
        { id: 'c', tiles: [at(2, 3)], animalType: null, animalCount: 0 },
      ]
      Object.assign(player.resources, { cider: 0, ...goods })
      configure(state, player)
    }, options)

  it('positive: exchanges any number of goods by all four recipes at once', () => {
    const session = market({ fruit: 3, cider: 3 })
    expectSameAfterUndoAndRestore(session, () => session.takeAction(0, 'day-laborer'), (entry, offered) => {
      expectOffer(offered, CARD_ID)
      const menu = accept(entry, offered)
      expect(offers(menu).filter(({ gained }) => gained).map(({ gained }) => Object.keys(gained!).join()))
        .toEqual(['sheep', 'vegetable', 'boar', 'cattle'])
      const trades = offers(menu).filter(({ gained }) => gained)
      const bulk = trades.map(({ value }, index) => `${value.split(':')[1]}=${index === 0 ? 2 : 1}`).join()
      expectTurnEnd(settle(entry, ok(entry.resolveChoice(0, `bulk:${bulk}`))))
      expect(farmer(entry).resources).toMatchObject({ fruit: 0, cider: 0, sheep: 2, vegetable: 1, boar: 1, cattle: 1, food: 22 })
    })
  })

  it('negative: offers only the recipes the goods pay for, and nothing without fruit and cider', () => {
    const session = market({ fruit: 1 })
    expect(offers(accept(session, ok(session.takeAction(0, 'day-laborer')))).filter(({ gained }) => gained).map(({ gained }) => gained)).toEqual([{ sheep: 1 }])
    expectTurnEnd(ok(market({}).takeAction(0, 'day-laborer')))
  })

  it('negative: the recipes work only with Day Laborer, and not for another player', () => {
    expectTurnEnd(ok(market({ fruit: 1, cider: 1 }).takeAction(0, 'grain-seeds')))
    const session = market({ fruit: 1, cider: 1 })
    const menu = session.takeAnytimeAction(0, 'exchange')
    expect(JSON.stringify(menu.interaction)).not.toContain(CARD_ID)
    const other = market({ fruit: 1, cider: 1 }, state => {
      state.currentPlayerIndex = 1
      Object.assign(state.players[1]!.resources, { fruit: 1, cider: 1 })
    })
    expectTurnEnd(ok(other.takeAction(1, 'day-laborer')))
  })

  it('negative: declining keeps the goods', () => {
    const session = market({ fruit: 1, cider: 1 })
    expectTurnEnd(skip(session, ok(session.takeAction(0, 'day-laborer'))))
    expect(farmer(session).resources).toMatchObject({ fruit: 1, cider: 1, food: 22 })
  })
})
