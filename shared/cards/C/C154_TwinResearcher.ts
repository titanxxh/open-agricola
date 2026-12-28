import { defineOccupationCard } from '../card-source'
import type { CardListenerContext, CardListenerRegistration } from '../card-listeners'
import type { ActionHookResult } from '../../actions/hooks'
import { HOLLOW_SPACE_IDS, TRAVELING_PLAYERS_SPACE_IDS } from '../helpers/action-space-categories'
import { payGainNode } from '../helpers/pay-gain-node'
import type { CardImpl } from '../registry'

const CARD_ID = 'C154_TwinResearcher'

type ResourceKey = 'wood' | 'clay' | 'food' | 'stone'

const SAME_GOOD_SPACES: readonly { resource: ResourceKey; ids: readonly string[] }[] = [
  { resource: 'wood', ids: ['forest', 'grove', 'copse', 'grove-56', 'copse-56', 'riverbank-forest-56'] },
  { resource: 'clay', ids: ['clay-pit', ...HOLLOW_SPACE_IDS] },
  { resource: 'food', ids: ['fishing', ...TRAVELING_PLAYERS_SPACE_IDS] },
  { resource: 'stone', ids: ['eastern-quarry', 'western-quarry'] },
]

const listener: CardListenerRegistration = {
  id: 'C154-twin-researcher-before-place-farmer',
  cardIds: [CARD_ID],
  phases: ['before'],
  actionSpaces: 'all',
  handler: (context: CardListenerContext): ActionHookResult | void => {
    const { state, space } = context
    const group = SAME_GOOD_SPACES.find(({ ids }) => ids.includes(space.id))
    if (!group) return
    const amount = (candidate: typeof space) => candidate.resources[group.resource] ?? 0
    if (!state.actionSpaces.some((other) =>
      other.id !== space.id && group.ids.includes(other.id) && amount(other) === amount(space))) return
    if ((context.player.resources.food ?? 0) < 1) return
    return payGainNode({
      cardId: CARD_ID,
      cost: { food: 1 },
      gain: { score: 1 },
    })
  },
}

const cardImpl = {
  listeners: [listener],
  reaches: [] as readonly string[],
} satisfies CardImpl

export const C154_TwinResearcher = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Twin Researcher',
    deck: 'C',
    number: 154,
    category: 'POINTS_PROVIDER',
    desc: [
        'Each time you use one of the two accumulation spaces for the same type of good containing exactly the same number of goods, you can also buy 1 bonus <SCORE> for 1 <FOOD>.',
      ],
    cost: {},
    players: '4+',
    evenMoreSet: true,
    extraVp: true,
  },
  impl: cardImpl,
})

export const C154_TwinResearcher_impl = C154_TwinResearcher.impl
