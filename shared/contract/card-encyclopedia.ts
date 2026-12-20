import type { CardCategory } from './cards'
import type { PaymentResource } from './types'
import type { MoorSpecialActionId } from '../moor/types'
import type { ParentCardId } from '../parents/types'
import type { SeasonId } from '../seasons/types'

export type EncyclopediaSourceKind = 'card' | 'major' | 'parent' | 'moorSpecialAction' | 'moorStart' | 'season' | 'scan'

export type EncyclopediaPublicType =
  | 'occupation'
  | 'minor'
  | 'major'
  | 'mother'
  | 'father'
  | 'moorSpecialAction'
  | 'moorStart'
  | 'season'
  | 'illustratedAction'
  | 'spaceMerchant'
  | 'alienArtifact'
  | 'alienEvent'
  | 'event'
  | 'globalEvent'
  | 'offspring'
  | 'guest'
  | 'expansionRules'

export const ENCYCLOPEDIA_GROUPS = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'M', 'majorStandard', 'major56', 'majorMoor', 'parents', 'moor', 'seasons',
  'L', 'X', 'legendairyForest', 'LE', 'changelings', 'newdale', 'classic',
] as const

export type EncyclopediaGroup = typeof ENCYCLOPEDIA_GROUPS[number]

export type EncyclopediaTextPart =
  | { readonly key: string; readonly params?: Readonly<Record<string, string | number>>; readonly fallback?: string }
  | { readonly literal: string }

export type EncyclopediaText = readonly EncyclopediaTextPart[]

export type EncyclopediaTextField = 'name' | 'body' | 'rules' | 'prerequisite'

export type EncyclopediaTexts = {
  readonly name: EncyclopediaText
  readonly body?: EncyclopediaText
  readonly rules?: EncyclopediaText
  readonly prerequisite?: EncyclopediaText
}

export type EncyclopediaTerrainTile = { readonly row: number; readonly col: number; readonly kind: 'forest' | 'moor' }

export type EncyclopediaFace =
  | { readonly kind: 'card'; readonly cardId: string; readonly cardType: 'occupation' | 'minor' | 'major' }
  | { readonly kind: 'parent'; readonly parentId: ParentCardId }
  | { readonly kind: 'moorSpecialAction'; readonly image: string; readonly actions: readonly MoorSpecialActionId[] }
  | { readonly kind: 'moorStart'; readonly tiles: readonly EncyclopediaTerrainTile[] }
  | { readonly kind: 'season'; readonly season: SeasonId }
  | { readonly kind: 'scan'; readonly cardId: string }

export type EncyclopediaCostPath = Readonly<Partial<Record<keyof PaymentResource, number>>>

type EncyclopediaUpgrade = {
  readonly returnCards?: readonly string[]
  readonly removeCards?: readonly string[]
}

export type EncyclopediaCost =
  | ({ readonly kind: 'printed'; readonly paths: readonly EncyclopediaCostPath[] } & EncyclopediaUpgrade)
  | ({ readonly kind: 'unlisted' } & EncyclopediaUpgrade)
  | { readonly kind: 'notApplicable' }

export type EncyclopediaScore = { readonly fixed: number | null; readonly extraVp: boolean }

export type EncyclopediaPlayers = { readonly minimum: number } | { readonly counts: readonly number[] }

export type EncyclopediaEntry = {
  readonly key: string
  readonly sourceKind: EncyclopediaSourceKind
  readonly sourceId: string
  readonly group: EncyclopediaGroup
  readonly classicDeck?: string
  readonly publicType: EncyclopediaPublicType
  readonly category?: CardCategory
  readonly displayNumber: string | null
  readonly players: EncyclopediaPlayers | null
  readonly face: EncyclopediaFace
  readonly text: EncyclopediaTexts
  readonly cost: EncyclopediaCost
  readonly score: EncyclopediaScore
}

export type EncyclopediaTextStatus = 'localized' | 'fallback' | 'missing'

export type EncyclopediaSearchText = { readonly text: string; readonly status: EncyclopediaTextStatus }

export type EncyclopediaSearchDocument = {
  readonly key: string
  readonly identifiers: readonly string[]
  readonly locales: Readonly<Record<string, Readonly<Partial<Record<EncyclopediaTextField, EncyclopediaSearchText>>>>>
  readonly extraTerms: readonly string[]
}

export type CardEncyclopediaCatalogFile = {
  readonly version: 1
  readonly entries: readonly EncyclopediaEntry[]
}

export type CardEncyclopediaSearchFile = {
  readonly version: 1
  readonly languages: readonly string[]
  readonly documents: readonly EncyclopediaSearchDocument[]
}

export type CardEncyclopediaFileRef = { readonly file: string; readonly sha256: string }

export type CardEncyclopediaManifest = {
  readonly version: 1
  readonly entryCount: number
  readonly languages: readonly string[]
  readonly catalog: CardEncyclopediaFileRef
  readonly search: CardEncyclopediaFileRef
}
