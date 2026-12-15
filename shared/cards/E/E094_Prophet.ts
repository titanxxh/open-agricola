import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { GameState, PlayerState } from '../../contract/types'
import { canRenovate, getRenovation } from '../../actions/effects/renovation'
import { getCardExchanges } from '../../actions/helpers/exchange-recipes'

const CARD_ID = 'E094_Prophet'

const RENOVATION_RESOURCES = ['clay', 'reed', 'stone'] as const

const hasOtherCardInPlay = (player: PlayerState): boolean =>
  [...player.occupationPlayed, ...player.minorPlayed].some((cardId) => cardId !== CARD_ID)

const hasAnytimeRenovationResourceExchange = (player: PlayerState, state: GameState | undefined): boolean =>
  player.improvements.some((cardId) => getCardExchanges(cardId, state).some((exchange) =>
    (exchange.triggers ?? []).includes('anytime')
    && RENOVATION_RESOURCES.some((resource) => (exchange.to[resource] ?? 0) > 0)))

const mayRenovateAfterPlay = (player: PlayerState, state?: GameState): boolean => {
  if (!getRenovation(player)) return false
  if (hasOtherCardInPlay(player) || hasAnytimeRenovationResourceExchange(player, state)) return true
  return canRenovate(player)
}

const cardImpl = {
  prerequisiteCheck: mayRenovateAfterPlay,
  effect: {
    id: CARD_ID,
    onBuy: () => ({
      type: 'seq' as const,
      children: [
        {
          type: 'leaf' as const,
          actionId: 'renovate-house',
          sourceCard: CARD_ID,
        },
        {
          type: 'leaf' as const,
          actionId: 'fence',
          sourceCard: CARD_ID,
          optional: true,
        },
      ],
    }),
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const E094_Prophet = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Prophet',
    deck: 'E',
    number: 94,
    category: 'ACTIONS_BOOSTER',
    desc: ['When you play this card, immediately take a __Renovation__ action. Afterward, you can take a __Build Fences__ action. (Both actions require their usual cost.)'],
    players: '1+',
  },
  impl: cardImpl,
})

export const E094_Prophet_impl = E094_Prophet.impl
