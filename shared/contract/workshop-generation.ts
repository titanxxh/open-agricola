import type { WorkshopAbilityCandidateContract } from './workshop'

export type GenerationUsage = {
  inputTokens: number | null
  outputTokens: number | null
  cachedInputTokens: number | null
  reasoningTokens: number | null
}

export type GenerationReference = {
  path: string
  startLine: number
  endLine: number
  url: string
}

export type GenerationProvenance = {
  attemptId: string
  inputFingerprint: string
  sourceFingerprint?: string
  referenceCommit?: string
  sandboxContractId?: string
  promptVersion: string
  toolVersion: string
  provider: string
  endpoint: string
  model: string
  returnedModel?: string
  modelRequests: number
  referenceCalls: number
  elapsedMs: number
  usage: GenerationUsage
  references: GenerationReference[]
}

export const FEASIBILITY_VERDICTS = ['feasible', 'needs-info', 'needs-platform'] as const
export type FeasibilityVerdict = typeof FEASIBILITY_VERDICTS[number]

export type GenerationFeasibility = {
  verdict: FeasibilityVerdict
  summary: string
  evidence: { path: string; finding: string }[]
  gaps: string[]
  questions: string[]
}

export type GenerationResult = {
  kind: 'candidate' | 'failed-source' | 'answer' | 'needs-info' | 'needs-platform' | 'failure' | 'interrupted'
  attemptId: string
  createdAt: number
  message: string
  provenance?: GenerationProvenance
  candidateId?: string
  sourceFingerprint?: string
  failedCandidate?: WorkshopAbilityCandidateContract
  feasibility?: GenerationFeasibility
}

export type WorkshopVisibleMessage = {
  role: 'user' | 'assistant'
  content: string
  attemptId?: string
  streaming?: boolean
  isError?: boolean
  interrupted?: boolean
}

export type WorkshopSandboxContract = {
  format: 2
  id: string
  runtime: 'browser-card-source'
}
