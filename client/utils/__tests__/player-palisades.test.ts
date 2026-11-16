import { expect, it } from 'vitest'
import { loadCardsManifest } from '../../services/card-meta'
import { cardsManifestFixture } from '../../__tests__/cards-manifest-fixture'
import { playerCanBuildPalisades } from '../player-palisades'

it('uses the player card capability from the public manifest', async () => {
  await loadCardsManifest(cardsManifestFixture({
    B030_WoodPalisades: { meta: { id: 'B030_WoodPalisades', name: 'Wood Palisades', deck: 'B', number: 30,
      desc: [], cost: {}, enablesPalisades: true, palisadeTargetFarmPolicy: 'own' }, module: 'shared/cards/B/B030_WoodPalisades', reaches: [] },
  }))
  const builder = { id: 'p1', minorPlayed: ['B030_WoodPalisades'], occupationPlayed: [], improvements: [] }
  const otherPlayer = { id: 'p2', minorPlayed: [], occupationPlayed: [], improvements: [] }
  expect(playerCanBuildPalisades(builder,builder)).toBe(true)
  expect(playerCanBuildPalisades(otherPlayer,otherPlayer)).toBe(false)
  expect(playerCanBuildPalisades(builder,otherPlayer)).toBe(false)
})
