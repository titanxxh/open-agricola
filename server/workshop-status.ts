import type { WorkshopReviewStatus } from '../shared/contract/workshop'

export type ReviewStatus = WorkshopReviewStatus

export const REVIEW_STATUSES: readonly ReviewStatus[] = [
  'unsubmitted',
  'in_review',
  'approved',
  'stale',
  'merged',
]

export const isReviewStatus = (value: unknown): value is ReviewStatus =>
  typeof value === 'string' && (REVIEW_STATUSES as readonly string[]).includes(value)

export const canGoLive = (reviewStatus: string): boolean => reviewStatus === 'approved'

export const isLoadableLive = (
  row: { review_status: string; live: number; built_in?: number },
): boolean => row.live === 1 && (
  row.review_status === 'approved'
  || (row.review_status === 'merged' && row.built_in === 0)
)
