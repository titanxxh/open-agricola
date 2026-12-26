import { afterEach, describe, expect, it } from 'vitest'
import { enterFeeding } from './_helpers/harvest-feeding'
import { cardSession, disposeCardSessions, feedingOf, goodsOf, ok, playMinor, stock, use, waiting } from './_helpers/single-card-session'

const CARD_ID = 'H158_Basketmaker'
const STORAGE_BARN = 'A006_StorageBarn'

afterEach(disposeCardSessions)

describe('H158 Basketmaker', () => {
  it('positive: turns exactly 1 reed into 3 food during the harvest', () => {
    const session = cardSession({ round: 4 }, player => {
      player.occupationPlayed = [CARD_ID]
      Object.assign(player.resources, { reed: 3, food: 1 })
    })
    const feeding = feedingOf(session)
    expect(waiting(feeding).request).toMatchObject({ maxTradeTimesBySourceId: { [CARD_ID]: 1 } })
    const trade = (count: number) => session.resolveChoice(0, 'confirm', {
      selections: [{ sourceId: CARD_ID, exchangeIndex: 0, count, sourceName: CARD_ID }],
    })
    expect(trade(2).ok).toBe(false)
    const fed = ok(trade(1))
    expect(goodsOf(fed).reed).toBe(2)
    expect(goodsOf(fed).begging).toBe(0)
  })

  it('positive: counts as the Basketmaker\'s Workshop for Storage Barn, and only from play', () => {
    for (const played of [true, false]) {
      const session = cardSession({}, player => {
        player.minorHand = [STORAGE_BARN]
        if (played) player.occupationPlayed = [CARD_ID]
        else player.occupationHand = [CARD_ID]
      })
      expect(goodsOf(playMinor(session, STORAGE_BARN)).reed).toBe(Number(played))
    }
  })

  it('positive: counts as the workshop for Sculptor\'s Son', () => {
    for (const cards of [[CARD_ID], []]) {
      const session = cardSession({}, (player, state) => {
        player.occupationPlayed = ['F146_SculptorsSon', ...cards]
        stock(state, 'reed-bank', { reed: 1 })
      })
      expect(goodsOf(use(session, 'reed-bank')).reed).toBe(1 + cards.length)
    }
  })

  it('negative: the card in hand offers no exchange', () => {
    const session = cardSession({ round: 4 }, player => {
      player.occupationHand = [CARD_ID]
      Object.assign(player.resources, { reed: 3, food: 1 })
    })
    const response = enterFeeding(session)
    expect(response.interaction.stateId).toBe('idle')
    expect(goodsOf(response).reed).toBe(3)
  })
})
