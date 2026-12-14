import { defineOccupationCard } from '../card-source'
import type { CardListenerRegistration, CardListenerContext } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { getPlayerActionSpaceConfig } from '../player-action-space'
import { payLeaf, gainLeaf } from '../helpers/pay-gain-node'
import { cardCountsAs } from '../helpers/card-type'
import type { ActionFlow, PlayerState } from '../../contract/types'
import type { CardImpl } from '../registry'

const CARD_ID = 'D161_CabbageBuyer'
const buildOfferFlow = (owner: PlayerState, cost: number): ActionFlow | undefined => {
  if ((owner.resources.food ?? 0) < cost) return undefined
  return {
    type: 'seq',
    optional: true,
    children: [
      payLeaf({ cardId: CARD_ID, cost: { food: cost } }),
      gainLeaf(CARD_ID, { vegetable: 1 }),
    ],
  }
}

const isSpaceRenovation = (context: CardListenerContext, sourceCardId: string | undefined) => {
  const spaceId = context.space.id
  if (spaceId === 'house-redevelopment' || spaceId === 'farm-redevelopment') {
    return sourceCardId === context.sourceCard
  }
  return sourceCardId !== undefined && sourceCardId === getPlayerActionSpaceConfig(spaceId)?.cardId
}

const redevelopmentListener: CardListenerRegistration = {
  id: 'D161-cabbage-buyer-after-redevelopment',
  cardIds: [CARD_ID],
  actionSpaces: 'all',
  phases: ['after'],
  scope: 'any',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const owner = context.ownerPlayer
    const events = (context.actionEvents ?? []).filter(event => 'schemaVersion' in event)
    const renovation = events.find(event =>
      event.type === 'farm.renovated' && event.playerId === context.player.id &&
      isSpaceRenovation(context, event.sourceCardId),
    )
    if (!owner || !renovation) return
    let cost = 3
    for (const event of events) {
      if (event.seq <= renovation.seq) continue
      if (event.type === 'actionSpace.useStarted') break
      if (event.sourceActionId !== 'improvement') continue
      if ((event.type === 'card.played' && event.actorPlayerId === context.player.id) ||
          (event.type === 'card.passed' && event.fromPlayerId === context.player.id)) {
        cost = cardCountsAs(event.cardId, 'major') ? 1 : 2
        break
      }
    }
    const flow = buildOfferFlow(owner, cost)
    if (flow) return { flow, sourceCard: CARD_ID }
  },
}

const standaloneRenovationListener: CardListenerRegistration = {
  id: 'D161-cabbage-buyer-after-standalone-renovation',
  cardIds: [CARD_ID],
  actions: ['renovate-house'],
  phases: ['after'],
  scope: 'any',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const owner = context.ownerPlayer
    if (!owner) return
    if (context.actionContext?.targetSpaceId === context.space.id && isSpaceRenovation(context, context.sourceCard)) return
    const flow = buildOfferFlow(owner, 3)
    if (flow) return { flow, sourceCard: CARD_ID }
  },
}

const cardImpl = {
  listeners: [redevelopmentListener, standaloneRenovationListener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const D161_CabbageBuyer = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Cabbage Buyer',
    deck: 'D',
    number: 161,
    category: 'CROP_PROVIDER',
    desc: [
        'Each time any player (including you) renovates and then builds no/1 minor/1 major improvement, you can buy 1 <VEGETABLE> for 3/2/1 <FOOD>.',
      ],
    cost: {},
    players: '4+',
  },
  impl: cardImpl,
})

export const D161_CabbageBuyer_impl = D161_CabbageBuyer.impl
