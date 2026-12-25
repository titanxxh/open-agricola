import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, goodsOf, occupy, ok, select } from './_helpers/single-card-session'

const CARD_ID = 'H150_FieldWarden'
afterEach(disposeCardSessions)

describe('H150 Field Warden', () => {
  const setup = (seat: number, inPlay = true) => cardSession({ players: 4, round: 13, reveal: ['vegetable-seeds', 'cultivation'] }, (player, state) => {
    player[inPlay ? 'occupationPlayed' : 'occupationHand'] = [CARD_ID]
    occupy(state, seat, 'vegetable-seeds', 'farmland', 'cultivation', 'reed-bank')
  })

  it('positive: uses the three spaces although another player occupies them', () => {
    expect(goodsOf(ok(setup(1).takeAction(0, 'vegetable-seeds'))).vegetable).toBe(1)
    for (const space of ['farmland', 'cultivation']) {
      const session = setup(1)
      const response = select(session, ok(session.takeAction(0, space)), { tile: { row: 0, col: 1 } })
      expect(response.state.players[0]!.fields).toHaveLength(1)
    }
  })

  it('negative: another occupied space, the owner\'s own person or the card in hand stays blocked', () => {
    expect(setup(1).takeAction(0, 'reed-bank').ok).toBe(false)
    expect(setup(0).takeAction(0, 'farmland').ok).toBe(false)
    expect(setup(1, false).takeAction(0, 'farmland').ok).toBe(false)
  })
})
