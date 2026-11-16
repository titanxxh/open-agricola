import { selectTargetFarmAction } from './effects/internal/select-target-farm'
import { marketplaceAction } from './effects/marketplace'
import { ruleOperationAction } from './effects/internal/rule-operation'
import { createResolveTimedRuleAction } from './effects/internal/resolve-timed-rule'
import { ruleConditionAction } from './effects/internal/rule-condition'
import { ruleGainAction } from './effects/internal/rule-gain'
import type { ActionDefinition } from '../contract/types'
import { futureMeeplesAction } from './effects/internal/future-meeples'
import { completePreparationAction } from './effects/internal/complete-preparation'
import { collectAction } from './effects/collect'
import { gainAction, bonusWoodAction, bonusFoodAction, bonusGrainAction } from './effects/gain'
import { receiveAction } from './effects/receive'
import { familyGrowthAction } from './effects/family-growth'
import { improvementAction } from './effects/improvement'
import { playOccupationAction } from './effects/occupation'
import { renovateHouseAction } from './effects/renovation'
import { constructAction } from './effects/construct'
import { fenceAction } from './effects/fencing'
import { stablesAction } from './effects/stables'
import { plowAction } from './effects/plow'
import { buildCanalsAction } from './effects/build-canals'
import { cutFruitTreesAction, plantFruitTreesAction, pressFruitAction } from './effects/fruit'
import { sowAction } from './effects/sow'
import { bakeBreadAction } from './effects/bake-bread'
import { rearrangeAnimalsAction, reorganizeAction } from './effects/reorganize'
import { anytimeExchangeAction } from './effects/exchange'
import { discardGoodsAction } from './effects/discard-goods'
import { placeFarmerAction } from './effects/place-farmer'
import { setFirstPlayerAction } from './effects/first-player'
import { payAction } from './effects/pay'
import { individualFoodCostAction } from './effects/individual-food-cost'
import { returnToSpaceAction } from './effects/internal/return-to-space'
import { bonusVpAction } from './effects/bonus-vp'
import { breedAction } from './effects/breed'
import { takeFromCardAction } from './effects/internal/take-from-card'
import { emitChoiceAction } from './effects/internal/emit-choice'
import { useLinkedSpaceAction } from './effects/internal/use-linked-space'
import { recallPlacedWorkerAction } from './effects/internal/recall-placed-worker'
import { reserveFenceSupplyAction } from './effects/internal/reserve-fence-supply'
import { occupationGateAction } from './effects/internal/occupation-gate'
import { storeOnCardAction } from './effects/internal/store-on-card'
import { moveFarmerToSpaceAction } from './effects/internal/move-farmer-to-space'
import { popCardStackAction } from './effects/internal/pop-card-stack'
import { claimFarmyardGoodsTokensAction } from './effects/internal/claim-farmyard-goods-tokens'
import { claimFieldGoodsTokensAction } from './effects/internal/claim-field-goods-tokens'
import { pushCardStackAction } from './effects/internal/push-to-card-stack'
import { buildFarmhandRoomAction } from './effects/internal/build-farmhand-room'
import { consumeCardCounterAction } from './effects/internal/consume-card-counter'
import { lieAnimalAction } from './effects/internal/lie-animal'
import { addAnimalCapacityAction } from './effects/internal/add-animal-capacity'
import { discardCardStackAction } from './effects/internal/discard-card-stack'
import { repeatAction } from './effects/internal/repeat-action'
import { fieldOperationAction } from './effects/internal/field-operation'
import { selectionAction } from './effects/internal/selection'
import { spendWorkerAction } from './effects/internal/spend-worker'
import { activateCardEffectAction } from './effects/internal/activate-card-effect'
import { activateExtraTurnAction } from './effects/internal/activate-extra-turn'
import { guestAction } from './effects/internal/guest'
import { drawOrdinaryCardsAction } from './effects/internal/draw-ordinary-cards'
import { placeFarmerOnSpaceAction } from './effects/internal/place-farmer-on-space'
import { turnScopeAction } from './effects/internal/turn-scope'
import { scheduledOfferAction } from './effects/internal/scheduled-offers'
import { scheduleOffersAction } from './effects/internal/schedule-offers'
import { passMinorCardToLeftAction } from './effects/internal/pass-minor-card-to-left'
import { specialEffectAction } from './effects/special-effect'
import { reapAction } from './effects/reap'
import { completeParentFatherAction } from '../parents/father-completion'
import { createSummerBreadOrSellAction, summerSellGrainAction } from '../seasons/internal-actions'
import { moorSpecialActionApplyAction, moorSpecialActionChoiceAction } from '../moor/special-action-flow'
import { moorSoloPreparationAction } from './effects/internal/moor-solo-preparation'
import { moorSoloRetentionAction } from './effects/internal/moor-solo-retention'

import type { FlowActionResolver } from './flow'

export const createInternalActionDefinitions = (resolveAction: FlowActionResolver): ActionDefinition[] => [
  selectTargetFarmAction,
  marketplaceAction,
  futureMeeplesAction,
  completePreparationAction,
  collectAction,
  createResolveTimedRuleAction(resolveAction),
  ruleConditionAction,
  ruleGainAction,
  ruleOperationAction,
  gainAction,
  receiveAction,
  bonusWoodAction,
  bonusFoodAction,
  bonusGrainAction,
  familyGrowthAction,
  improvementAction,
  playOccupationAction,
  renovateHouseAction,
  fenceAction,
  stablesAction,
  plowAction,
  buildCanalsAction,
  plantFruitTreesAction,
  cutFruitTreesAction,
  pressFruitAction,
  sowAction,
  bakeBreadAction,
  reorganizeAction,
  rearrangeAnimalsAction,
  anytimeExchangeAction,
  discardGoodsAction,
  payAction,
  individualFoodCostAction,
  returnToSpaceAction,
  bonusVpAction,
  breedAction,
  takeFromCardAction,
  emitChoiceAction,
  recallPlacedWorkerAction,
  useLinkedSpaceAction,
  reserveFenceSupplyAction,
  occupationGateAction,
  storeOnCardAction,
  moveFarmerToSpaceAction,
  constructAction,
  placeFarmerAction,
  spendWorkerAction,
  setFirstPlayerAction,
  popCardStackAction,
  claimFarmyardGoodsTokensAction,
  claimFieldGoodsTokensAction,
  pushCardStackAction,
  buildFarmhandRoomAction,
  selectionAction,
  fieldOperationAction,
  repeatAction,
  discardCardStackAction,
  addAnimalCapacityAction,
  lieAnimalAction,
  consumeCardCounterAction,
  activateCardEffectAction,
  activateExtraTurnAction,
  guestAction,
  drawOrdinaryCardsAction,
  placeFarmerOnSpaceAction,
  turnScopeAction,
  scheduledOfferAction,
  scheduleOffersAction,
  passMinorCardToLeftAction,
  specialEffectAction,
  reapAction,
  completeParentFatherAction,
  summerSellGrainAction,
  createSummerBreadOrSellAction(resolveAction),
  moorSpecialActionApplyAction,
  moorSpecialActionChoiceAction,
  moorSoloPreparationAction,
  moorSoloRetentionAction,
]
