import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { getAvailableStableSupplyCount } from '../../domain/supply-tokens'
import { candidateBuildFarmPlayers } from '../../actions/helpers/target-farm'

const CARD_ID = 'C089_StableMaster'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (state, player) => {
      if (!candidateBuildFarmPlayers({ state, player }).some(farmOwner => getAvailableStableSupplyCount(state, farmOwner) > 0)) return
      return {
        type: 'leaf',
        actionId: 'stables',
        optional: true,
        sourceCard: CARD_ID,
        actionContext: { max: 1, exactCost: { wood: 1 }, trueAction: false },
      }
    },
    onComputeAnimalZones: (_player, zones, _state) => {
      const stableZone = zones.find(z => z.zoneType === 'stable')
      if (stableZone) {
        stableZone.capacity += 2
        delete stableZone.reservedCapacity
      }
    },
  },
  reaches: [] as readonly string[],
} satisfies CardImpl

export const C089_StableMaster = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Stable Master',
    deck: 'C',
    number: 89,
    category: 'FARM_PLANNER',
    desc: ['When you play this card, you can immediately build exactly 1 <STABLE> for 1 <WOOD>. Exactly one of your unfenced <STABLE> can hold up to 3 animals of one type.'],
    cost: {},
    players: '1+',
  },
  impl: cardImpl,
})

export const C089_StableMaster_impl = C089_StableMaster.impl
