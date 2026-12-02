import { installOfficialCardRegistry } from '../../../cards/__tests__/card-environment'

installOfficialCardRegistry()

import { describe, expect, it } from 'vitest'
import type { PlayerState } from '../../../contract/types'
import { settleFenceContributions } from '../fence-contributions'

const CARD = 'E074_AshTrees'
const ashTreesOwner = (stored: number) =>
  ({ id: 'p1', minorPlayed: [CARD], improvements: [], occupationPlayed: [], cardStates: { [CARD]: { counters: { fences: stored } } } }) as unknown as PlayerState
const reserveOne = { fenceSupplyReservations: { [CARD]: { counterKey: 'fences', selectedCount: 1 } } }

describe('settleFenceContributions with a card-held fallback', () => {
  it('takes reserved fences first, then the ordinary supply, then the fallback for free', () => {
    // Four new fences: one reserved, one from the ordinary supply, two from the rest of the card.
    expect(settleFenceContributions(ashTreesOwner(5), reserveOne, 4, 1, 1)).toEqual({
      supplyUsage: [
        { sourceCard: CARD, counterKey: 'fences', usedCount: 1 },
        { sourceCard: CARD, counterKey: 'fences', usedCount: 2 },
      ],
      costAttribution: [
        { sourceCard: CARD, costs: { wood: -1 } },
        { sourceCard: CARD, costs: { wood: -2 } },
      ],
    })
  })

  it('leaves the card alone while the ordinary supply covers the build', () => {
    expect(settleFenceContributions(ashTreesOwner(5), undefined, 3, 1, 3)).toEqual({ supplyUsage: [], costAttribution: [] })
  })

  it('takes no fallback for builds that do not allow it', () => {
    expect(settleFenceContributions(ashTreesOwner(5), undefined, 3, 1)).toEqual({ supplyUsage: [], costAttribution: [] })
    expect(settleFenceContributions(ashTreesOwner(5), { targetFarmPlayerId: 'p3' }, 3, 1, 0))
      .toEqual({ supplyUsage: [], costAttribution: [] })
  })

  it('never takes more than the card holds beyond its reservation', () => {
    const settled = settleFenceContributions(ashTreesOwner(2), reserveOne, 4, 1, 0)
    expect(settled.supplyUsage).toEqual([
      { sourceCard: CARD, counterKey: 'fences', usedCount: 1 },
      { sourceCard: CARD, counterKey: 'fences', usedCount: 1 },
    ])
  })
})
