import { defineOccupationCard } from '../card-source'
import { sundayWorkerImpl } from '../helpers/sunday-worker'

const CARD_ID = 'F151_SundayWorker'

export const F151_SundayWorker = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: "Sunday Worker",
    deck: "F",
    number: 151,
    category: "ACTIONS_BOOSTER",
    desc: ["Once each in Rounds 7 and 14, you can pay 1 <FOOD> to take one of your People's actions twice. If you apply this to an accumulation space, you get double the amount of Goods."],
    cost: {},
    players: "4+",
    implemented: true,
  },
  impl: sundayWorkerImpl(CARD_ID),
})

export const F151_SundayWorker_impl = F151_SundayWorker.impl
