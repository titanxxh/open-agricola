export type ReviewSnapshot = {
  decision: 'approved' | 'changes_requested' | 'review_required' | 'unknown'
  approvedCommitSha: string | null
  headCommitSha: string | null
}

export type ReviewDecisionProvider = {
  getSnapshot(input: { cardDbId: string; prUrl: string | null }): ReviewSnapshot
}

let provider: ReviewDecisionProvider | null = null

export const setReviewDecisionProvider = (next: ReviewDecisionProvider | null): void => {
  provider = next
}

export const getReviewDecisionProvider = (): ReviewDecisionProvider | null => provider
