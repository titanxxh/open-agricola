import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, field, playMinor, select } from './_helpers/single-card-session'

const CARD_ID = 'F002_PigWallow'
const CORNER = ['H-0-4', 'H-1-4', 'V-0-4', 'V-0-5']
afterEach(disposeCardSessions)

describe('F002 Pig Wallow', () => {
  const setup = (crop?: 'grain') => cardSession({}, player => {
    player.minorHand = [CARD_ID]
    player.pastures = []
    player.fields = [field(0, 4, crop)]
  })

  it('positive: returns the empty field, fences one space without wood and passes the card on', () => {
    const session = setup()
    const fence = select(session, playMinor(session, CARD_ID), { positions: [{ row: 0, col: 4 }] })
    const response = select(session, fence, { edges: CORNER })
    const [owner, next] = response.state.players
    expect(owner!.fields).toHaveLength(0)
    expect(owner!.pastures.map(pasture => pasture.tiles)).toEqual([[{ row: 0, col: 4 }]])
    expect(owner!.resources.wood).toBe(0)
    expect(next!.minorHand).toContain(CARD_ID)
  })

  it('negative: the fence cannot enclose two spaces', () => {
    const session = setup()
    select(session, playMinor(session, CARD_ID), { positions: [{ row: 0, col: 4 }] })
    expect(session.commitSelectionChoice(0, { edges: ['H-0-3', 'H-0-4', 'H-1-3', 'H-1-4', 'V-0-3', 'V-0-5'] }).ok).toBe(false)
  })

  it('negative: a planted field does not meet the prerequisite', () => {
    expect(playMinor(setup('grain'), CARD_ID).state.players[0]!.minorHand).toContain(CARD_ID)
  })
})
