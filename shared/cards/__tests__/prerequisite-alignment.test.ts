import { describe, expect, it } from 'vitest'
import { getMinorImprovementCard, getOccupationCard } from '../catalog'

type Case = { id: string; prerequisite: string; kind: 'minor' | 'occupation' }

const forwardAdded: Case[] = [
  { id: 'D030_ArtisanDistrict', prerequisite: '3 Occupations', kind: 'minor' },
  { id: 'D050_ForeignAid', prerequisite: 'Play in Round 11 or Before', kind: 'minor' },
  { id: 'E038_RodCollection', prerequisite: '3 Occupations', kind: 'minor' },
]

const wordingFixed: Case[] = [
  { id: 'A020_DoubleTurnPlow', prerequisite: 'Play in Round 3 (5) or Before', kind: 'minor' },
  { id: 'B018_GrasslandHarrow', prerequisite: '2 Occ., 1 Resource After Payment', kind: 'minor' },
  { id: 'C035_LanternHouse', prerequisite: 'No occupation', kind: 'minor' },
  { id: 'D001_ZigzagHarrow', prerequisite: '3 Fields in an "L" Shape', kind: 'minor' },
  { id: 'E037_OxSkull', prerequisite: '1 cattle', kind: 'minor' },
  { id: 'E039_Paintbrush', prerequisite: '1 pig', kind: 'minor' },
]

const oaExtraKept: Case[] = [
  { id: 'A003_PaperKnife', prerequisite: '3 Occupations In Hand', kind: 'minor' },
  { id: 'B154_SheepKeeper', prerequisite: 'Less Than 7 Sheep', kind: 'occupation' },
  { id: 'B056_Brook', prerequisite: 'Farmer on Fishing Space', kind: 'minor' },
  { id: 'B074_ThickForest', prerequisite: '5 Clay in Your Supply', kind: 'minor' },
]

const allCases: Case[] = [...forwardAdded, ...wordingFixed, ...oaExtraKept]

describe('prerequisite reference alignment', () => {
  it.each(allCases)(
    '$id has prerequisite: $prerequisite',
    ({ id, prerequisite, kind }) => {
      const card = kind === 'occupation' ? getOccupationCard(id) : getMinorImprovementCard(id)
      expect(card, `card not found in catalog: ${id}`).toBeDefined()
      expect(card!.prerequisite).toBe(prerequisite)
    },
  )
})
