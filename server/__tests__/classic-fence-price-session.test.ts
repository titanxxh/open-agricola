import { describe, expect, it } from 'vitest'
import { mixedSession, revealSpace } from './_helpers/classic-mixed-session'
import { sessionOptions } from './_helpers/card-regression-session'

const dealer = 'CWM021_FenceDealer'
const hedge = 'A088_HedgeKeeper'
const six = ['H-0-1', 'H-0-2', 'H-1-1', 'H-1-2', 'V-0-1', 'V-0-3']
const seven = [...six, 'V-0-2']
const four = ['H-0-1', 'H-1-1', 'V-0-1', 'V-0-2']

const fencing = (cards: string[], wood: number) => mixedSession(7, (state, player) => {
  revealSpace(state, 'fencing')
  player.occupationPlayed = cards
  player.resources.wood = wood
})

describe('Fence Dealer prices only the segments that still need wood', () => {
  it.each([
    { cards: [dealer, hedge], edges: four, cost: 1 },
    { cards: [dealer, hedge], edges: six, cost: 2 },
    { cards: [hedge, dealer], edges: six, cost: 2 },
    { cards: [hedge, dealer], edges: seven, cost: 2 },
    { cards: [dealer], edges: six, cost: 3 },
    { cards: [hedge], edges: six, cost: 3 },
  ])('charges $cost wood for $edges with $cards', ({ cards, edges, cost }) => {
    const session = fencing(cards, cost)
    expect(session.takeAction(0, 'fencing').ok).toBe(true)
    let result = session.commitSelectionChoice(0, { edges, palisadeEdges: [] })
    const payment = sessionOptions(result).find(o => o.value.startsWith('payment:'))
    if (payment) result = session.resolveChoice(0, payment.value)
    expect(result.ok, result.error).toBe(true)
    expect(result.state.players[0]!.fenceSegments).toHaveLength(edges.length)
    expect(result.state.players[0]!.resources.wood).toBe(0)
  })

  it('denies entry without wood and rejects a six-segment plan with just one wood', () => {
    expect(fencing([dealer, hedge], 0).takeAction(0, 'fencing').ok).toBe(false)
    const session = fencing([dealer, hedge], 1)
    expect(session.takeAction(0, 'fencing').ok).toBe(true)
    const result = session.commitSelectionChoice(0, { edges: six })
    expect(result.ok).toBe(false)
    expect(result.state.players[0]!.fenceSegments).toHaveLength(0)
    expect(result.state.players[0]!.resources.wood).toBe(1)
  })
})
