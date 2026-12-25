import { defineMinorCard } from '../card-source'
import type { CardImpl } from '../registry'
import { readCardExtraData } from '../helpers/card-state'
import { bonusVpLeaf } from '../helpers/pay-gain-node'
import { readImprovementTypes } from '../../actions/effects/improvement'
import { parseImprovementChoice } from '../../actions/helpers/improvement-helpers'
import { isMinorCardId } from '../helpers/card-type'

const CARD_ID = 'G038_CustomImprovements'

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: (_state, player) => readCardExtraData(player, CARD_ID, 'major') ? bonusVpLeaf(CARD_ID) : undefined,
  },
  listeners: [{
    id: CARD_ID + '-entry', cardIds: [CARD_ID], zones: ['hand'], actions: ['improvement'], phases: ['before'],
    mandatory: true, beforeAdmission: 'triggerOnly',
    handler: ctx => {
      const major = ctx.trueAction !== false && readImprovementTypes(ctx).includes('major')
      if (Boolean(readCardExtraData(ctx.player, CARD_ID, 'major')) === major) return
      return { sourceCard: CARD_ID, flow: {
        type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-extra-data', key: 'major', value: major },
      } }
    },
  }, {
    id: CARD_ID + '-minor', cardIds: [CARD_ID], actions: ['improvement'], phases: ['after'],
    mandatory: true, requiresTrueAction: true,
    handler: ctx => {
      if (!readImprovementTypes(ctx).includes('major')) return
      const choice = parseImprovementChoice(ctx.choice ?? '')
      if (!isMinorCardId(choice.id)) return
      return { sourceCard: CARD_ID, flow: bonusVpLeaf(CARD_ID) }
    },
  }],
} satisfies CardImpl

export const G038_CustomImprovements = defineMinorCard({
  meta: {
    id: "G038_CustomImprovements",
    name: "Custom Improvements",
    deck: "G",
    number: 38,
    category: "POINTS_PROVIDER",
    desc: ["Each time you use a __Major Improvement__ action to play a Minor Improvement, including this one (if applicable), you also get 1 <SCORE>."],
    cost: {},
    extraVp: true,
    prerequisite: "2 Occupations",
    occupationPrerequisites: { min: 2 },
    implemented: true,
  },
  impl: cardImpl,
})

export const G038_CustomImprovements_impl = G038_CustomImprovements.impl
