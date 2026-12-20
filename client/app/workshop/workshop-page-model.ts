import { t as translateMessage } from '../../../shared/i18n'
import { exposedRevisedDeckIds } from '../../../shared/contract/fgh-decks'
import { extractPrNumber } from '../../services/workshop-pr'
import type { SandboxStartResult } from './sandbox-playtest'

export type WorkshopCard = {
  id: string
  card_id: string
  card_type: 'minor' | 'occupation'
  name: string
  description: string
  card_json: Record<string, unknown>
  effect_code: string | null
  compiled_code?: string | null
  code_manifest?: Record<string, unknown> | null
  art_url: string | null
  review_status: 'unsubmitted' | 'in_review' | 'approved' | 'stale' | 'merged'
  live: boolean
  author_id?: string
  author_name: string
  like_count: number
  liked_by_me: boolean
  featured?: number
  created_at: number
  updated_at: number
  github_pr_url?: string | null
  github_pr_status?: 'open' | 'merged' | 'closed' | null
  github_pr_last_synced_at?: number | null
}

export type SandboxSettings = {
  player_count: number
  deck_ids: string[]
  card_edition?: 'classic'
  classic_deck_ids?: string[]
  enable_through_the_seasons: boolean
  enable_farmers_of_the_moor: boolean
  allow_incomplete_farmers_of_the_moor_minor_deal: boolean
  enable_snake_opening: boolean
}

export const DEFAULT_SANDBOX_SETTINGS: SandboxSettings = {
  player_count: 2,
  deck_ids: exposedRevisedDeckIds(),
  enable_through_the_seasons: false,
  enable_farmers_of_the_moor: false,
  allow_incomplete_farmers_of_the_moor_minor_deal: false,
  enable_snake_opening: false,
}

export const SANDBOX_PLAYER_COUNTS = [2, 3, 4, 5, 6] as const

export function getWorkshopCardIdFromSearch(search: string): string | null {
  const value = new URLSearchParams(search).get('card')?.trim()
  return value || null
}

export type WorkshopUrlView = 'sandbox' | 'editor'

export function getWorkshopViewFromSearch(search: string): WorkshopUrlView | null {
  const value = new URLSearchParams(search).get('view')?.trim()
  if (value === 'sandbox' || value === 'editor') return value
  return null
}

export function buildWorkshopCardUrl(
  pathname: string,
  search: string,
  cardDbId: string | null,
): string {
  return buildWorkshopUrl(pathname, search, { card: cardDbId })
}

export function buildWorkshopUrl(
  pathname: string,
  search: string,
  opts: { view?: WorkshopUrlView | null; card?: string | null } = {},
): string {
  const params = new URLSearchParams(search)
  params.set('page', 'workshop')
  if ('view' in opts) {
    if (opts.view === 'sandbox' || opts.view === 'editor') {
      params.set('view', opts.view)
    } else {
      params.delete('view')
    }
  }
  if ('card' in opts) {
    if (opts.card) {
      params.set('card', opts.card)
    } else {
      params.delete('card')
    }
  }
  const nextSearch = params.toString()
  return `${pathname}${nextSearch ? `?${nextSearch}` : ''}`
}

export type WorkshopPrActionInput = {
  enabled: boolean
  isAuthor: boolean
  reviewStatus: WorkshopCard['review_status']
  githubPrUrl?: string | null
  githubPrStatus?: WorkshopCard['github_pr_status']
  handoffReady?: boolean
  localesComplete: boolean
}

export function getWorkshopPrActionState(input: WorkshopPrActionInput, locale = 'zh'): {
  visible: boolean
  disabled: boolean
  buttonLabel: string
  secondary: string | null
} {
  if (!input.isAuthor) {
    return { visible: false, disabled: true, buttonLabel: '', secondary: null }
  }
  if (!input.enabled) {
    return { visible: true, disabled: true, buttonLabel: translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.pr_submission_is_disabled_59ff0f"), secondary: null }
  }
  if (input.reviewStatus === 'merged') {
    const prNum = extractPrNumber(input.githubPrUrl)
    return {
      visible: true,
      disabled: true,
      buttonLabel: translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.merged_36ab93"),
      secondary: prNum ? translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.pr_community_card_included_b59d7f", { value0: String(prNum) }) : translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.community_card_included_508e16"),
    }
  }
  if (input.reviewStatus === 'approved') {
    return {
      visible: true,
      disabled: true,
      buttonLabel: translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.review_approved_a57c77"),
      secondary: translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.ready_to_publish_editing_the_draft_requires_c7e46c"),
    }
  }
  if (input.handoffReady === false) {
    return {
      visible: true,
      disabled: true,
      buttonLabel: translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.confirm_the_current_version_in_sandbox_first_4963f8"),
      secondary: translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.validation_sandbox_approval_and_the_current_draft_d47d3c"),
    }
  }
  if (!input.localesComplete) {
    return {
      visible: true,
      disabled: true,
      buttonLabel: translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.complete_chinese_localization_first_1af740"),
      secondary: translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.complete_the_chinese_card_name_and_description_13ceef"),
    }
  }

  const prNum = extractPrNumber(input.githubPrUrl)
  if (input.reviewStatus === 'in_review' && input.githubPrUrl) {
    if (input.githubPrStatus === 'merged') {
      return {
        visible: true,
        disabled: true,
        buttonLabel: translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.merged_36ab93"),
        secondary: translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.pr_waiting_for_inclusion_0cbc20", { value0: String(prNum) }),
      }
    }
    if (input.githubPrStatus === 'closed') {
      return {
        visible: true,
        disabled: false,
        buttonLabel: translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.submit_for_review_again_6ddd67"),
        secondary: translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.previous_pr_was_closed_a_new_review_0eec2a", { value0: String(prNum) }),
      }
    }
    return {
      visible: true,
      disabled: false,
      buttonLabel: translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.update_review_pr_c42259"),
      secondary: translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.awaiting_review_resubmit_the_latest_version_resets_f54511", { value0: String(prNum) }),
    }
  }
  return { visible: true, disabled: false, buttonLabel: translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.submit_for_review_open_pr_2ff051"), secondary: translateMessage(locale, "ui.copy.client_app_WorkshopPage_tsx.publishing_to_rooms_requires_review_approval_a8d994") }
}

export function hasZhLocale(cardJson: Record<string, unknown> | null | undefined): boolean {
  if (!cardJson || typeof cardJson !== 'object') return false
  const locales = (cardJson as { locales?: unknown }).locales
  if (!locales || typeof locales !== 'object') return false
  const zh = (locales as Record<string, unknown>).zh
  if (!zh || typeof zh !== 'object') return false
  const entry = zh as { name?: unknown; desc?: unknown }
  const hasName = typeof entry.name === 'string' && entry.name.trim().length > 0
  const hasDesc = Array.isArray(entry.desc) && entry.desc.some(
    (line) => typeof line === 'string' && line.trim().length > 0,
  )
  return hasName && hasDesc
}

export function normalizeSandboxSettings(raw: unknown): SandboxSettings {
  const source = (raw ?? {}) as Partial<SandboxSettings>
  const playerCount = typeof source.player_count === 'number'
    ? Math.min(6, Math.max(2, Math.floor(source.player_count)))
    : DEFAULT_SANDBOX_SETTINGS.player_count
  const deckIds = Array.isArray(source.deck_ids)
    ? source.deck_ids
      .filter((deck): deck is string => typeof deck === 'string')
      .map((deck) => deck.trim().toUpperCase())
      .filter((deck) => DEFAULT_SANDBOX_SETTINGS.deck_ids.includes(deck))
    : []
  const enableFarmersOfTheMoor = source.enable_farmers_of_the_moor === true
  return {
    player_count: playerCount,
    deck_ids: deckIds.length > 0 ? Array.from(new Set(deckIds)) : [...DEFAULT_SANDBOX_SETTINGS.deck_ids],
    ...(source.card_edition === 'classic' ? {
      card_edition: 'classic',
      classic_deck_ids: Array.isArray(source.classic_deck_ids)
        ? source.classic_deck_ids.filter((deck): deck is string => typeof deck === 'string')
        : undefined,
    } : {}),
    enable_through_the_seasons: source.enable_through_the_seasons === true,
    enable_farmers_of_the_moor: enableFarmersOfTheMoor,
    allow_incomplete_farmers_of_the_moor_minor_deal: enableFarmersOfTheMoor && source.allow_incomplete_farmers_of_the_moor_minor_deal === true,
    enable_snake_opening: source.enable_snake_opening === true,
  }
}

export async function readSandboxStartResponse(
  response: Response,
  fallbackError: string,
): Promise<SandboxStartResult> {
  const contentType = response.headers.get('Content-Type') ?? ''
  if (contentType.includes('application/json')) {
    return response.json() as Promise<SandboxStartResult>
  }
  return {
    ok: false,
    error: fallbackError,
  }
}

export type WorkshopApiFetch = (path: string, init?: RequestInit) => Promise<Response>

export type CardListResult =
  | { status: 'loaded'; cards: WorkshopCard[]; hasMore: boolean }
  | { status: 'rejected' }
  | { status: 'failed' }

export async function requestCardList(apiFetch: WorkshopApiFetch, params: Record<string, string>): Promise<CardListResult> {
  try {
    const response = await apiFetch(`/api/workshop/cards?${new URLSearchParams(params)}`)
    const data = await response.json()
    return data.ok ? { status: 'loaded', cards: data.cards, hasMore: data.hasMore } : { status: 'rejected' }
  } catch {
    return { status: 'failed' }
  }
}

export async function requestCommunityCards(apiFetch: WorkshopApiFetch): Promise<WorkshopCard[] | null> {
  const cards: WorkshopCard[] = []
  for (let page = 1; ; page++) {
    const result = await requestCardList(apiFetch, { status: 'merged', sort: 'recent', page: String(page) })
    if (result.status !== 'loaded') return null
    cards.push(...result.cards)
    if (!result.hasMore) return cards
  }
}

export type SandboxDataResult =
  | { status: 'loaded'; cards: WorkshopCard[]; settings: SandboxSettings }
  | { status: 'rejected' }
  | { status: 'failed' }

export async function requestSandboxData(apiFetch: WorkshopApiFetch): Promise<SandboxDataResult> {
  try {
    const response = await apiFetch('/api/workshop/sandbox')
    const data = await response.json()
    return data.ok
      ? { status: 'loaded', cards: data.cards, settings: normalizeSandboxSettings(data.settings) }
      : { status: 'rejected' }
  } catch {
    return { status: 'failed' }
  }
}
