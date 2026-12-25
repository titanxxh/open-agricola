import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { createEventQuery } from '../../events/query'
import { getCardDefinitionById, getPlayedCardDefinitions } from '../helpers/card-type'

const CARD_ID = 'H133_OvenCleaner'

const cardImpl = {
  effect: {
    id: CARD_ID,
    computeSharedPostScore: state => state.players.flatMap(player => {
      const ovens = getPlayedCardDefinitions(player).filter(card => card.ovenIdentity).length
      return ovens ? [{ playerId: player.id, score: 2 * ovens }] : []
    }),
  },
  listeners: [{
    id: CARD_ID, cardIds: [CARD_ID], actions: ['bake-bread'], phases: ['after'], scope: 'opponent', mandatory: true,
    handler: ctx => {
      const baker = ctx.triggerPlayer ?? ctx.player
      const owner = ctx.ownerPlayer
      if (!owner || !baker.resources.food || !createEventQuery(ctx.actionEvents ?? []).filter('resource.exchanged')
        .some(event => event.paidFrom.kind === 'player' && event.paidFrom.playerId === baker.id
          && (event.gained.food ?? 0) > 0 && !!event.exchangeSource
          && getCardDefinitionById(event.exchangeSource)?.ovenIdentity === true)) return
      return { sourceCard: CARD_ID, flow: {
        type: 'leaf', actionId: 'gain', sourceCard: CARD_ID,
        params: { food: 1, payerId: baker.id, recipientPlayerId: owner.id },
      } }
    },
  }],
} satisfies CardImpl

export const H133_OvenCleaner = defineOccupationCard({
  meta: {
    id: "H133_OvenCleaner",
    name: "Oven Cleaner",
    deck: "H",
    number: 133,
    category: "POINTS_PROVIDER",
    desc: ["During scoring, each player scores 2 <SCORE> for each of their Ovens. Each time after another player bakes Bread with an Oven, you get 1 of that <FOOD>."],
    cost: {},
    extraVp: true,
    players: "3+",
    implemented: true,
  },
  impl: cardImpl,
})
