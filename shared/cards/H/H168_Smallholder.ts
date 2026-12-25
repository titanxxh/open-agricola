import { defineOccupationCard } from '../card-source'
import type { CardImpl } from '../registry'
import { gainLeaf, payLeaf } from '../helpers/pay-gain-node'
import { sumSelectedScoringReserve } from '../../domain/scoring-reserve'
import { readCardExtraData } from '../helpers/card-state'
import type { ActionFlow } from '../../contract/types'

const CARD_ID = 'H168_Smallholder'

const animals = ['sheep', 'boar', 'cattle'] as const

const cardImpl = {
  effect: {
    id: CARD_ID,
    onBuy: () => gainLeaf(CARD_ID, { sheep: 1, boar: 1, cattle: 1 }),
    beforeEndGameMandatory: true,
    onBeforeEndGame: (_s, p) => {
      const reserved = sumSelectedScoringReserve(p)
      const available = animals.filter(key => p.resources[key] > (reserved[key] ?? 0))
      const children = Array.from({ length: 2 ** available.length }, (_, mask): ActionFlow => {
        const keys = available.filter((_, i) => mask & (1 << i))
        const cost = Object.fromEntries(keys.map(key => [key, 1]))
        return {
          type: 'seq',
          children: [
            ...(keys.length ? [payLeaf({ cardId: CARD_ID, cost })] : []),
            { type: 'leaf', actionId: 'special-effect', sourceCard: CARD_ID, params: { kind: 'set-extra-data', key: 'missing', value: 3 - keys.length } },
          ],
        }
      })
      return children.length === 1 ? children[0] : { type: 'xor', children }
    },
    computeBonusScore: (_s, p) => -(readCardExtraData<number>(p, CARD_ID, 'missing') ?? 0),
  },
} satisfies CardImpl

export const H168_Smallholder = defineOccupationCard({
  meta: {
    id: "H168_Smallholder",
    name: "Smallholder",
    deck: "H",
    number: 168,
    category: "LIVESTOCK_PROVIDER",
    desc: ["You immediately get a loan of 1 <SHEEP>, 1 <PIG>, and 1 <CATTLE>. You can return these Animals before scoring or score 1 negative <SCORE> for each that you do not return."],
    cost: {},
    extraVp: true,
    players: "4+",
    implemented: true,
  },
  impl: cardImpl,
})

export const H168_Smallholder_impl = H168_Smallholder.impl
