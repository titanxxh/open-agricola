import { defineOccupationCard } from '../../card-source'
import { getPrintedImprovementVp } from '../../helpers/card-type'

const CARD_ID = 'CFL058_GoldWeigher'
const taxableImprovement = (id?: string) => id !== undefined && getPrintedImprovementVp(id) >= 2

export const CFL058_GoldWeigher = defineOccupationCard({
  meta: {
    id: CARD_ID,
    name: 'Gold Weigher',
    deck: 'CFL',
    number: 58,
    players: '4+',
    desc: ['Whenever another player plays an improvement with 2 or more printed <SCORE> (excluding bonus <SCORE>), they must first pay you 1 <FOOD>.'],
    rules: ['The buyer must have 1 <FOOD> in their supply before choosing the improvement. They may use an anytime conversion beforehand.'],
    artUrl: 'assets/classic/CFL/CFL058.png',
    implemented: true,
  },
  impl: {
    listeners: [
      {
        id: CARD_ID + '-reserve-food',
        cardIds: [CARD_ID], actions: ['improvement'], phases: ['isDoable'], scope: 'opponent',
        handler: ({ choice }) => taxableImprovement(choice) ? { reserveResources: { food: 1 } } : undefined,
      },
      {
        id: CARD_ID + '-transfer-food',
        cardIds: [CARD_ID], actions: ['pay'], phases: ['before'], scope: 'opponent', mandatory: true,
        handler: ({ actionContext, sourceCard, ownerPlayer, triggerPlayer }) => {
          if (actionContext?.improvementKind !== 'major' && actionContext?.improvementKind !== 'minor') return
          if (!ownerPlayer || !triggerPlayer || !taxableImprovement(sourceCard)) return
          return {
            flow: {
              type: 'leaf', actionId: 'gain', sourceCard: CARD_ID,
              params: { food: 1, recipientPlayerId: ownerPlayer.id, payerId: triggerPlayer.id },
            },
          }
        },
      },
    ],
  },
})
