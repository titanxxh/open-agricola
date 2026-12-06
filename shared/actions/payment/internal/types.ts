import type { PaymentResourceCoverUsage, PaymentResourceMap, TradeUsage } from '../../../contract/types'

export type InternalSolution = {
  resourcesRemaining: PaymentResourceMap
  tradesUsed: TradeUsage[]
  bonusUsed?: string
  bonusChoiceIndex?: Record<string, number>
  bonusChoiceAffectsState?: Record<string, boolean>
  bonusReductions?: Record<string, PaymentResourceMap>
  feeIndex?: number
  feeIdentity?: number
  paymentResourceCovers?: PaymentResourceCoverUsage[]
}
