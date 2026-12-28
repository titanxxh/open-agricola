import { describe, expect, it } from 'vitest'

import {
  bakeCountLimit,
  bakePaidTotals,
  buildBakeExchangeInfo,
  buildBakeBulkChoice,
  hasSelectedBakeGrain,
  isGrainOnlyBake,
} from '../bake-exchange-ui'

describe('bake exchange UI helpers', () => {
  it('treats empty and zero-count selections as no selected grain', () => {
    expect(hasSelectedBakeGrain({})).toBe(false)
    expect(
      hasSelectedBakeGrain({
        Major_Fireplace1: 0,
        Major_ClayOven: 0,
      }),
    ).toBe(false)
    expect(
      buildBakeBulkChoice({
        Major_Fireplace1: 0,
        Major_ClayOven: 0,
      }),
    ).toBeNull()
  })

  it('builds a bulk choice from positive grain counts only', () => {
    const counts = {
      Major_Fireplace1: 2,
      Major_Fireplace2: 0,
      Major_ClayOven: 1,
    }

    expect(hasSelectedBakeGrain(counts)).toBe(true)
    expect(buildBakeBulkChoice(counts)).toBe(
      'bulk:Major_Fireplace1=2,Major_ClayOven=1',
    )
  })

  it('displays the offered exchange and quantity limit without card price tables', () => {
    expect(buildBakeExchangeInfo([
      { value: 'Major_ClayOven', labelKey: 'oven', quantityLimit: 1,
        effectPreview: { kind: 'resourceExchange', resourcesPaid: { grain: 1 }, resourcesGained: { food: 7 } } },
      { value: 'custom', labelKey: 'custom', quantityLimit: 3,
        effectPreview: { kind: 'resourceExchange', resourcesPaid: { grain: 2 }, resourcesGained: { food: 10 } } },
      { value: 'skip', labelKey: 'skip' },
    ])).toEqual({
      Major_ClayOven: { food: 7, max: 1, paid: { grain: 1 } },
      custom: { food: 10, max: 3, paid: { grain: 2 } },
    })
  })

  it('limits each recipe by every good it pays, after the goods other selected recipes take', () => {
    const info = buildBakeExchangeInfo([
      { value: 'Major_Fireplace1', labelKey: 'fireplace', quantityLimit: 3,
        effectPreview: { kind: 'resourceExchange', resourcesPaid: { grain: 1 }, resourcesGained: { food: 2 } } },
      { value: 'reedOven', labelKey: 'reed oven', quantityLimit: 2,
        effectPreview: { kind: 'resourceExchange', resourcesPaid: { reed: 1, grain: 1 }, resourcesGained: { food: 6 } } },
    ])
    expect(isGrainOnlyBake(info.Major_Fireplace1!)).toBe(true)
    expect(isGrainOnlyBake(info.reedOven!)).toBe(false)
    const resources = { grain: 3, reed: 1 }
    const totals = bakePaidTotals(info, { Major_Fireplace1: 1, reedOven: 1 })
    expect(totals).toEqual({ grain: 2, reed: 1 })
    expect(bakeCountLimit(info.reedOven, 1, resources, totals)).toBe(1)
    expect(bakeCountLimit(info.Major_Fireplace1, 1, resources, totals)).toBe(2)
    expect(bakeCountLimit(info.reedOven, 0, resources, bakePaidTotals(info, { Major_Fireplace1: 3 }))).toBe(0)
  })
})
