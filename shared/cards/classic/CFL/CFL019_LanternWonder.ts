import { defineMinorCard } from '../../card-source'

const CARD_ID = 'CFL019_LanternWonder'

export const CFL019_LanternWonder = defineMinorCard({
  meta: {
    id: CARD_ID,
    name: 'Lantern Wonder',
    deck: 'CFL',
    number: 19,
    vp: 8,
    extraVp: true,
    prerequisite: 'No Occupations',
    occupationPrerequisites: { max: 0 },
    preventsHandDiscard: true,
    desc: ['At the end of the game, you receive 1 negative <SCORE> for each card in your hand. (Cards must be played and cannot be discarded.)'],
    artUrl: 'assets/classic/CFL/CFL019.png',
    implemented: true,
  },
  impl: {
    effect: {
      id: CARD_ID,
      computeBonusScore: (_state, player) => -(player.minorHand.length + player.occupationHand.length),
    },
  },
})
