import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { hasNoUnusedFarmyardSpaces } from '../../domain/farmyard-usage'
import { getActionNewlyUsedTiles } from '../helpers/farmyard-events'
import { gainLeaf } from '../helpers/pay-gain-node'
import { readCardExtraData, writeCardExtraData } from '../helpers/card-state'

const CARD_ID = 'F135_HeadOfTheRevolution'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (s, p) => {
      writeCardExtraData(p, CARD_ID, 'eligible', s.players.filter(q => !hasNoUnusedFarmyardSpaces(q)).map(q => q.id))
      const wood = [1, 3, 6, 9].filter(n => 14 - s.round >= n).length
      if (wood) return gainLeaf(CARD_ID, { wood })
    },
    computeSharedPostScore: (_, p) => (readCardExtraData<string[]>(p, CARD_ID, 'winners') ?? [])
      .map(playerId => ({ playerId, score: 3 })),
  },
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], events: ['farm.spacesUsed'], scope: 'any', phases: ['after'], mandatory: true,
    handler: ctx => {
      const p = ctx.ownerPlayer ?? ctx.player
      const eligible = readCardExtraData<string[]>(p, CARD_ID, 'eligible')
      if (!eligible?.length || readCardExtraData(p, CARD_ID, 'winners')) return
      const changed = new Set(getActionNewlyUsedTiles(ctx, 'host').map(t => t.playerId))
      const winners = ctx.state.players.filter(q => eligible.includes(q.id) && changed.has(q.id) && hasNoUnusedFarmyardSpaces(q))
      if (!winners.length) return
      return { sourceCard: CARD_ID, flow: {
        type: 'leaf', sourceCard: CARD_ID, actionId: 'special-effect', targetPlayerId: p.id,
        params: { kind: 'set-extra-data', key: 'winners', value: winners.map(q => q.id) },
      } }
    },
  }],
} satisfies CardImpl

export const F135_HeadOfTheRevolution = defineOccupationCard({
  meta: {
    id: "F135_HeadOfTheRevolution",
    name: "Head of the Revolution",
    deck: "F",
    number: 135,
    category: "POINTS_PROVIDER",
    desc: ["If there are 1/3/6/9 complete Rounds left to play, you immediately get 1/2/3/4 <WOOD>. The next player to have no unused Farmyard spaces who has them now gets 3 <SCORE>."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})

export const F135_HeadOfTheRevolution_impl = F135_HeadOfTheRevolution.impl
