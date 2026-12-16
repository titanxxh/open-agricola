import { describe, expect, it } from 'vitest'
import { mixedSession, revealSpace } from './_helpers/classic-mixed-session'
import { sessionOptions } from './_helpers/card-regression-session'
import { resolveNonSkipChoice } from './_helpers/trigger-select'

const dealer = 'CWM021_FenceDealer'
const hedge = 'A088_HedgeKeeper'
const downsizing = 'CWM075_Downsizing'
const bench = 'B015_CarpentersBench'
const ten = ['H-0-1', 'H-0-2', 'H-0-3', 'H-0-4', 'H-1-1', 'H-1-2', 'H-1-3', 'H-1-4', 'V-0-1', 'V-0-5']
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

describe('Fence Dealer with free segments from the build', () => {
  const tradeRoom = (wood: number) => mixedSession(7, (state, player) => {
    revealSpace(state, 'fencing')
    player.occupationPlayed = [dealer]
    player.minorPlayed = [downsizing]
    player.rooms = 3
    player.roomTiles.push({ row: 0, col: 0 })
    player.resources.wood = wood
  })

  it.each([{ wood: 2, trade: true }, { wood: 5, trade: false }])(
    'charges $wood wood for ten fences with room return=$trade', ({ wood, trade }) => {
      const session = tradeRoom(wood)
      expect(session.takeAction(0, 'fencing').ok).toBe(true)
      let result = session.commitSelectionChoice(0, { edges: ten })
      expect(result.ok, result.error).toBe(true)
      if (!trade) {
        const options = sessionOptions(result).filter(option => option.effectPreview?.kind === 'payment')
        expect(options.map(option => option.effectPreview?.resourcesPaid?.wood).sort()).toEqual([2, 5])
        const ordinary = options.find(option => option.effectPreview?.resourcesPaid?.wood === 5)!
        result = session.resolveChoice(0, ordinary.value)
      }
      expect(result.ok, result.error).toBe(true)
      expect(result.state.players[0]!.fenceSegments).toHaveLength(10)
      expect(result.state.players[0]!.rooms).toBe(trade ? 2 : 3)
      expect(result.state.players[0]!.resources.wood).toBe(0)
    },
  )

  it('rejects a ten-fence plan with only one wood even if a room could be returned', () => {
    const session = tradeRoom(1)
    expect(session.takeAction(0, 'fencing').ok).toBe(true)
    const result = session.commitSelectionChoice(0, { edges: ten })
    expect(result.ok).toBe(false)
    expect(result.state.players[0]!.fenceSegments).toHaveLength(0)
    expect(result.state.players[0]!.rooms).toBe(3)
    expect(result.state.players[0]!.resources.wood).toBe(1)
  })

  it.each([3, 1])('uses only wood just collected by the Carpenter’s Bench, taking %i', wood => {
    const session = mixedSession(7, (state, player) => {
      player.occupationPlayed = [dealer]
      player.minorPlayed = [bench]
      player.resources.wood = 0
      state.actionSpaces.find(space => space.id === 'forest')!.resources.wood = wood
    })
    const offer = session.takeAction(0, 'forest')
    expect(offer.ok, offer.error).toBe(true)
    expect(sessionOptions(offer).some(option => option.sourceCard === bench)).toBe(wood === 3)
    if (wood === 1) {
      expect(offer.state.players[0]!.fenceSegments).toHaveLength(0)
      return
    }
    const pending = resolveNonSkipChoice(session, offer)
    expect(pending.ok, pending.error).toBe(true)
    const built = session.commitSelectionChoice(0, { edges: four })
    expect(built.ok, built.error).toBe(true)
    expect(built.state.players[0]!.fenceSegments).toHaveLength(4)
    expect(built.state.players[0]!.resources.wood).toBe(1)
  })
})
