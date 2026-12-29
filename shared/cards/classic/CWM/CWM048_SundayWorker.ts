import { defineOccupationCard } from '../../card-source'
import { sundayWorkerImpl } from '../../helpers/sunday-worker'

const CARD_ID = 'CWM048_SundayWorker'

export const CWM048_SundayWorker = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Sunday Worker',
    deck: 'CWM',
    number: 48,
    players: '3+',
    cost: {},
    vp: 0,
    desc: [
      "Once during rounds 7 and 14, you may pay 1 <FOOD> to take one of your peoples' actions twice. If you use an accumulation space with that action, you get double the amount of goods and/or <FOOD>.",
    ],
    artUrl: 'assets/classic/CWM/CWM048.png',
    implemented: true,
  },
  impl: sundayWorkerImpl(CARD_ID),
})

export const CWM048_SundayWorker_impl = CWM048_SundayWorker.impl
