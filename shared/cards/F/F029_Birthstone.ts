import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import type { GameState, PlayerState } from '../../contract/types'
import { bonusVpLeaf, payGainFlow } from '../helpers/pay-gain-node'
import { keepRoundRecord, readRoundRecord } from '../helpers/round-record'

const CARD_ID = 'F029_Birthstone'

const buyPoint = () => payGainFlow({ cardId: CARD_ID, cost: { stone: 1 }, followUp: [bonusVpLeaf(CARD_ID)] })
const familyRecord = (s: GameState) => readRoundRecord<string[]>(s, CARD_ID)
const keepFamily = (s: GameState, p: PlayerState) =>
  keepRoundRecord(s, CARD_ID, p, p.workers.filter(w => w.isActive).map(w => w.id))

const cardImpl = {
  effect: {
    id: CARD_ID,
    handHooks: ['onPreparation'],
    stageEligibility: { onPreparation: (_, p) => p.minorHand.includes(CARD_ID) },
    onPreparation: keepFamily,
    onBuy: (s, p) => {
      const familyBefore = familyRecord(s)
      const gained = p.workers.filter(w => w.isActive && (w.isNewborn || familyBefore && !familyBefore.includes(w.id)))
      const count = Math.min(gained.length, p.resources.stone)
      if (count) return count === 1 ? buyPoint() : { type: 'seq', children: Array.from({ length: count }, buyPoint) }
    },
  },
  listeners: [{
    id: CARD_ID + '-family', cardIds: [CARD_ID], zones: ['hand'], actions: ['family-growth'], phases: ['before'],
    mandatory: true, beforeAdmission: 'triggerOnly',
    handler: ({ state, player }) => familyRecord(state) ? undefined
      : { sourceCard: CARD_ID, countCardUse: false, flow: keepFamily(state, player) },
  }, {
    id: CARD_ID, cardIds: [CARD_ID], actions: ['family-growth'], phases: ['after'],
    handler: ({ player }) => player.resources.stone ? { sourceCard: CARD_ID, flow: buyPoint() } : undefined,
  }],
} satisfies CardImpl

export const F029_Birthstone = defineMinorCard({
  meta: {
    id: "F029_Birthstone",
    name: "Birthstone",
    deck: "F",
    number: 29,
    category: "POINTS_PROVIDER",
    desc: ["Each time you grow your Family, you can pay 1 <STONE> for 1 <SCORE>, even retroactively for all People that you gained this Round."],
    cost: {},
    extraVp: true,
    implemented: true,
  },
  presentation: { counters: ['bonusVp'] },
  impl: cardImpl,
})

export const F029_Birthstone_impl = F029_Birthstone.impl
