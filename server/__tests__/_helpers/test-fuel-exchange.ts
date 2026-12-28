import type { GameSession } from '../../game/authoritative-session'
import type { CardImpl } from '../../../shared/cards/registry'
import { loadTestCardImpls } from './session-fixtures'

export const TEST_FUEL_EXCHANGE = 'TEST_FuelExchange'

export const TEST_FUEL_EXCHANGE_IMPLS: Record<string, CardImpl> = { [TEST_FUEL_EXCHANGE]: { listeners: [{
  id: TEST_FUEL_EXCHANGE, cardIds: [TEST_FUEL_EXCHANGE], phases: ['computeExchanges'], actions: ['compute-exchanges'],
  handler: ({ extraData }) => extraData?.window !== 'anytime' ? undefined : {
    sourceCard: TEST_FUEL_EXCHANGE,
    extraExchanges: [
      { from: { fuel: 2 }, to: { sheep: 1 }, triggers: ['anytime'], sourceId: TEST_FUEL_EXCHANGE },
      { from: { fuel: 3 }, to: { food: 1 }, triggers: ['anytime'], sourceId: TEST_FUEL_EXCHANGE },
    ],
  },
}] } }

export const loadTestFuelExchange = <T extends GameSession>(session: T): T =>
  loadTestCardImpls(session, TEST_FUEL_EXCHANGE_IMPLS)
