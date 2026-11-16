import { resourceFetch } from './resource-fetch'
import { assertPrereleaseAccess, isPrereleaseClient } from './prerelease-runtime'
import {
  getCustomCardMetadata,
  getCustomCardMetadataRevision,
  type CustomCardMetadata,
} from '../../shared/cards/custom-card-metadata'
import type { CardExchange } from '../../shared/contract/cards'
import { fetchVerifiedResource } from './fetch-verified-resource'

export type CardMeta = {
  authored?: true
  id: string
  name: string
  deck: string
  number: number
  type?: 'occupation' | 'minor' | 'major' | 'playerAction'
  playerActionCardType?: 'minor' | 'occupation'
  category?: string
  desc?: string[]
  rules?: string[]
  cost?: Record<string, number>
  altCosts?: Record<string, number>[]
  exchanges?: CardExchange[]
  players?: string
  prerequisite?: unknown
  vp?: number
  isCookery?: boolean
  isBaking?: boolean
  passing?: boolean
  returnCards?: string[]
  removesPaidCard?: boolean
  alsoCountsAs?: string[]
  enablesPalisades?: boolean
  implemented?: boolean
  palisadeTargetFarmPolicy?: 'own'
  artUrl?: string
  scanDeck?: 'L' | 'X' | 'legendairy-forest'
  scanNumber?: string
  scanArt?: string
  scanOverlay?: string
  locales?: Record<string, {
    name: string
    desc: string[]
    rules?: string[]
    prerequisite?: string
  }>
}

export type CardManifestEntry = {
  meta: CardMeta
  module: string
  reaches: string[]
}

export type CardsManifestPayload = Record<string, CardManifestEntry>

export type CardsManifestSource = () => Promise<Response>

const fetchCardsManifest: CardsManifestSource = () => {
  const base =
    (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/'
  const normalised = base.endsWith('/') ? base : `${base}/`
  const sha256: string | undefined = import.meta.env.VITE_CARDS_MANIFEST_SHA256
  if (!sha256) return resourceFetch(`${normalised}cards-manifest.json`, { cache: 'no-cache' })
  if (!/^[a-f0-9]{64}$/.test(sha256)) return Promise.reject(new Error('Invalid cards manifest fingerprint'))
  return fetchVerifiedResource(`${normalised}cards-manifest.${sha256}.json`, sha256, {}, resourceFetch)
}

type ManifestLoad = {
  source: CardsManifestSource
  promise: Promise<Record<string, CardMeta>>
  value: Record<string, CardMeta> | null
}

let current: ManifestLoad | null = null

const assertManifestReadable = (): void => {
  if (isPrereleaseClient()) assertPrereleaseAccess()
}

export const getCardMetadataSnapshot = () => ({
  manifest: current?.value,
  customRevision: getCustomCardMetadataRevision(),
})

export const hasCardsManifest = (): boolean => current?.value != null

export const loadCardsManifest = (source?: CardsManifestSource): Promise<Record<string, CardMeta>> => {
  if (current && (source === undefined || current.source === source)) {
    const cached = current.value
    if (cached) return Promise.resolve().then(() => {
      assertManifestReadable()
      return cached
    })
    return current.promise
  }
  const load: ManifestLoad = { source: source ?? fetchCardsManifest, value: null, promise: Promise.resolve({}) }
  current = load
  load.promise = load.source()
    .then((res) => {
      if (!res.ok) {
        throw new Error(
          `[card-meta] manifest fetch failed ${res.status} ${res.statusText}`,
        )
      }
      return res.json() as Promise<CardsManifestPayload>
    })
    .then((payload) => {
      const flat: Record<string, CardMeta> = {}
      for (const [id, entry] of Object.entries(payload)) {
        if (entry?.meta) flat[id] = entry.meta
      }
      assertManifestReadable()
      load.value = flat
      return flat
    })
    .catch((err) => {
      if (current === load) current = null
      throw err
    })
  return load.promise
}

const customCardToMeta = ({ cardJson: card, cardType }: CustomCardMetadata): CardMeta => ({
  authored: true,
  id: card.id,
  name: card.name,
  deck: card.deck,
  number: card.number,
  type: cardType,
  category: card.category,
  desc: card.desc,
  rules: card.rules,
  cost: card.cost as Record<string, number> | undefined,
  altCosts: card.altCosts as Record<string, number>[] | undefined,
  exchanges: card.exchanges,
  players: card.players,
  prerequisite: card.prerequisite,
  vp: card.vp,
  isCookery: card.isCookery,
  isBaking: card.isBaking,
  passing: card.passing,
  returnCards: card.returnCards,
  removesPaidCard: card.removesPaidCard,
  alsoCountsAs: card.alsoCountsAs,
  locales: card.locales,
})

const getCustomCardMeta = (id: string): CardMeta | undefined => {
  if (!id.startsWith('CUSTOM_')) return undefined
  const custom = getCustomCardMetadata(id)
  return custom ? customCardToMeta(custom) : undefined
}

export const getCardMeta = (id: string): CardMeta | undefined =>
  current?.value?.[id] ?? getCustomCardMeta(id)
