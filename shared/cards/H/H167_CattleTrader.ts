import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { ActionFlow } from '../../contract/types'
import { fieldAndBreedSkipSources } from '../helpers/harvest-skip'
import { gainLeaf } from '../helpers/pay-gain-node'

const CARD_ID = 'H167_CattleTrader'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { sheep: 1 }),
    onEndHarvestFeedingPhase: (s, p) => {
      if (fieldAndBreedSkipSources(s, p).length) return
      const children = (['sheep', 'boar'] as const).filter(key => p.resources[key] > 0).map((key): ActionFlow => ({
        type: 'leaf', actionId: 'exchange', sourceCard: CARD_ID,
        actionContext: { directTrade: { sourceId: CARD_ID, from: { [key]: 1 }, to: key === 'sheep' ? { boar: 1 } : { cattle: 1 } } },
      }))
      if (children.length) return children.length === 1 ? { ...children[0]!, optional: true }
        : { type: 'xor', optional: true, children }
    },
  },
} satisfies CardImpl

export const H167_CattleTrader = defineOccupationCard({
  meta: {
    id: "H167_CattleTrader",
    name: "Cattle Trader",
    deck: "H",
    number: 167,
    category: "LIVESTOCK_PROVIDER",
    desc: ["You immediately get 1 <SHEEP>. Immediately before the Breeding Phase of each Harvest, you can exchange either 1 <SHEEP> for 1 <PIG> or 1 <PIG> for 1 <CATTLE>."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H167_CattleTrader_impl = H167_CattleTrader.impl
