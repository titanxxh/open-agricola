import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration } from '../card-listeners'
import { isTravelingPlayersSpaceId } from '../helpers/action-space-categories'
import { payGainActionFlow } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'H154_WoodcarvingArtist'
const WARES = ['grain', 'reed', 'score'] as const
const BUNDLES = Array.from({ length: 2 ** WARES.length - 1 }, (_, mask) =>
  WARES.filter((_ware, index) => ((mask + 1) >> index) % 2 === 1))

const listener: CardListenerRegistration = {
  id: 'H154-woodcarving-artist-before-traveling-players',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: ({ player, space }) => {
    if (!isTravelingPlayersSpaceId(space.id)) return
    const bundles = BUNDLES.filter(bundle => bundle.length <= player.resources.wood)
    if (bundles.length === 0) return
    return {
      flow: {
        type: 'xor',
        optional: true,
        children: bundles.map(bundle => payGainActionFlow({
          cardId: CARD_ID,
          cost: { wood: bundle.length },
          gain: Object.fromEntries(bundle.map(ware => [ware, 1])),
        })),
      },
      sourceCard: CARD_ID,
    }
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const H154_WoodcarvingArtist = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Woodcarving Artist",
    deck: "H",
    number: 154,
    category: "POINTS_PROVIDER",
    desc: ["Each time you use the __Traveling Players__ accumulation space, you can also buy up to 1 <GRAIN>, 1 <REED>, and 1 <SCORE> for 1 <WOOD> each."],
    cost: {},
    extraVp: true,
    players: "4+",
  },
  presentation: { counters: ['bonusVp'] },
  impl: cardImpl,
})

export const H154_WoodcarvingArtist_impl = H154_WoodcarvingArtist.impl
