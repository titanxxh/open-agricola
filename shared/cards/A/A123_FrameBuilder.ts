import { defineOccupationCard } from '../card-source'
import type { BonusModifier, TradeModifier } from '../../contract/types'
import type { CardImpl } from '../registry'

const CARD_ID = 'A123_FrameBuilder'

export const A123_FrameBuilder = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Frame Builder',
    deck: 'A',
    number: 123,
    category: 'BUILDING_RESOURCE_PROVIDER',
    desc: [
        'Each time you build a room/renovate, but only once per room/action, you can replace exactly 2 <CLAY> or 2 <STONE> with 1 <WOOD>.',
      ],
    cost: {},
    players: '1+',
  },
  impl: {
  modifiers: [
    ...([
        {
          type: 'trade',
          cardId: CARD_ID,
          appliesTo: ['construct'],
          scope: 'unit',
          from: { wood: 1 },
          to: { clay: 2 },
          conditions: { roomMaterialClay: 1 },
        },
        {
          type: 'trade',
          cardId: CARD_ID,
          appliesTo: ['construct'],
          scope: 'unit',
          from: { wood: 1 },
          to: { stone: 2 },
          conditions: { roomMaterialStone: 1 },
        },
        {
          type: 'bonus',
          cardId: CARD_ID,
          appliesTo: ['renovation'],
          optional: true,
          choices: [
            { discount: { wood: -1, clay: 2 }, sources: [CARD_ID] },
            { discount: { wood: -1, stone: 2 }, sources: [CARD_ID] },
          ],
        },
      ] as (TradeModifier | BonusModifier)[]),
  ],
} satisfies CardImpl,
})

export const A123_FrameBuilder_impl = A123_FrameBuilder.impl
