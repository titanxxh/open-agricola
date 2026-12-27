import { expect, it } from 'vitest'
import { normalizeCardStatePresentation } from '../card-state-presentation'

const between = { kind: 'betweenSpaces', spaceIds: ['fishing', 'reed-bank'] }

it('keeps complete board markers', () => {
  const boardMarkers = [
    { anchor: between, resources: { stable: 2 } },
    { anchor: { kind: 'harvest', round: 9 }, resources: { stone: 1 } },
  ]
  expect(normalizeCardStatePresentation({ boardMarkers })).toEqual({ boardMarkers })
})

it('drops markers with an unknown place, an incomplete place or no goods', () => {
  expect(normalizeCardStatePresentation({ boardMarkers: [
    { anchor: { kind: 'roundSpace', round: 3 }, resources: { wood: 1 } },
    { anchor: { kind: 'harvest' }, resources: { wood: 1 } },
    { anchor: { kind: 'betweenSpaces', spaceIds: ['fishing'] }, resources: { stable: 1 } },
    { anchor: between, resources: { stable: 0, secret: 4 } },
    null,
  ] })).toEqual({ boardMarkers: [] })
})

it('leaves the field out of snapshots recorded without it', () => {
  expect(normalizeCardStatePresentation({ counters: { wood: 1 } })).toEqual({ counters: { wood: 1 } })
})
