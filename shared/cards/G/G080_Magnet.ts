import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { createPartialTakeFromSpaceLeaf } from '../helpers/partial-take'
import { openRoundForSpace } from '../../actions/helpers/placement-availability'

const CARD_ID = 'G080_Magnet'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onRoundEnd: (state, player) => {
      if (player.resources.stone) return
      const choices = state.actionSpaces
        .filter(s => openRoundForSpace(state, s) <= state.round && s.gainPerRound.stone && s.resources.stone)
        .map(s => createPartialTakeFromSpaceLeaf({
          sourceCard: CARD_ID, targetSpaceId: s.id, spaceName: s.nameKey, resource: 'stone',
        }))
      if (!choices.length) return
      return choices.length === 1 ? { ...choices[0]!, optional: true } : { type: 'xor', optional: true, children: choices }
    },
  },
} satisfies CardImpl

export const G080_Magnet = defineMinorCard({
  meta: {
    id: "G080_Magnet",
    name: "Magnet",
    deck: "G",
    number: 80,
    category: "BUILDING_RESOURCE_PROVIDER",
    desc: ["At the end of each Round, if you have no <STONE> in your supply, you can take 1 <STONE> from a <STONE> accumulation space."],
    cost: { stone: 1 },
    vp: 1,
    implemented: true,
  },
  impl: cardImpl,
})

export const G080_Magnet_impl = G080_Magnet.impl
