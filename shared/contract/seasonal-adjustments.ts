import type { SeasonId } from '../seasons/types'
import type { Resource } from './types'

export type SeasonalAdjustment = {
  season: SeasonId
  resources: Partial<Resource>
}
