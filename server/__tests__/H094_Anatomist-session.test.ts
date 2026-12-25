import { afterEach, describe, expect, it } from 'vitest'
import { cardSession, disposeCardSessions, endRound, nextTurn, use } from './_helpers/single-card-session'

const CARD_ID = 'H094_Anatomist'
afterEach(disposeCardSessions)

describe('H094 Anatomist', () => {
  const enter = (round: number, { inPlay = true, ordinary = false } = {}) => {
    const session = cardSession({ round: round - 1 }, player => {
      player[inPlay ? 'occupationPlayed' : 'occupationHand'] = [CARD_ID]
      player.resources.food = 4
    })
    let offered = false
    const response = endRound(session, interaction => {
      offered = true
      if (interaction.promptKey === 'ui.interactionPlaceFarmerExtra') return session.resolveChoice(0, 'fishing')
      const option = interaction.request.options!.find(entry => (entry.sourceCard === CARD_ID) !== ordinary)
      return session.resolveChoice(0, option!.value)
    })
    return { session, response, offered }
  }
  const placed = (response: ReturnType<typeof use>) => response.state.actionSpaces.flatMap(space => space.takenBy).filter(worker => worker.playerId === 'p1').length

  it.each([7, 10, 13])('positive: in round %s a person from the supply is placed first', round => {
    const { response } = enter(round)
    expect(placed(response)).toBe(1)
    expect(response.state.players[0]!.workers.filter(worker => worker.supplyUse)).toHaveLength(1)
    expect(response.state.players[0]!.workers.filter(worker => worker.isActive)).toHaveLength(2)
  })

  it('positive: the two people of the family are still placed in that round, and only one comes from the supply', () => {
    const { session } = enter(7)
    let response = use(session, 'clay-pit', 1)
    for (const space of ['forest', 'reed-bank', 'day-laborer']) response = nextTurn(session, response, space)
    expect(placed(response)).toBe(3)
  })

  it('negative: another round, or the card in hand, offers no person', () => {
    expect(enter(6).offered).toBe(false)
    expect(enter(12).offered).toBe(false)
    expect(enter(7, { inPlay: false }).offered).toBe(false)
  })

  it('negative: an ordinary first placement uses nobody from the supply', () => {
    const { response, offered } = enter(7, { ordinary: true })
    expect(offered).toBe(true)
    expect(placed(response)).toBe(1)
    expect(response.state.players[0]!.workers.filter(worker => worker.supplyUse)).toHaveLength(0)
  })
})
