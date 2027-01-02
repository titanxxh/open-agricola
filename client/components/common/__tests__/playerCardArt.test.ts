import { describe, expect, it } from 'vitest'
import requiredPublicAssetList from '../../../../public-assets.required.json'
import { irrigationMajorImprovementIds, irrigationMillIds } from '../../../../shared/cards/major/supply'
import { classicCardArtPath, millTileArtPath, officialCardArtPath } from '../playerCardArt'

const requiredPublicAssets = new Set(requiredPublicAssetList.files)

const classicCardIds = Object.keys(import.meta.glob('/shared/cards/classic/*/*.ts'))
  .map((path) => path.slice(path.lastIndexOf('/') + 1, -'.ts'.length))

const fghCardIds = Object.keys(import.meta.glob('/shared/cards/{F,G,H}/*.ts'))
  .map((path) => path.slice(path.lastIndexOf('/') + 1, -'.ts'.length))

const irrigationMinorIds = Object.keys(import.meta.glob('/shared/cards/W/*.ts'))
  .map((path) => path.slice(path.lastIndexOf('/') + 1, -'.ts'.length))

describe('classic card art', () => {
  it.each([
    ['CE203_Shepherd', 'occupation', '/assets/classic/CE/CE203.png'],
    ['CI097_Slaughterhouse', 'minor', '/assets/classic/CI/CI097.png'],
    ['CWM001_Example', 'minor', '/assets/classic/CWM/CWM001.png'],
    ['CC024_Example', 'occupation', '/assets/classic/CC/CC024.png'],
  ] as const)('maps %s to its classic face', (cardId, cardType, path) => {
    expect(classicCardArtPath(cardId)).toBe(path)
    expect(officialCardArtPath(cardId, cardType)).toBe(path)
  })

  it('keeps revised and Moor card art unchanged', () => {
    expect(classicCardArtPath('C112_Thresher')).toBeUndefined()
    expect(officialCardArtPath('C112_Thresher', 'occupation')).toBe('/assets/revised/deckC/C112.png')
    expect(officialCardArtPath('E001_PoleBarns', 'minor')).toBe('/assets/revised/deckE/E001.png')
    expect(officialCardArtPath('M068_Church', 'minor')).toBe('/assets/moor/minor/M068.png')
    expect(officialCardArtPath('A169_OffSiter', 'occupation')).toBe('/assets/player56/A169.png')
  })

  it('requires the face of every classic card in the pinned public assets', () => {
    expect(classicCardIds.length).toBeGreaterThan(0)
    const missing = classicCardIds
      .map((id) => classicCardArtPath(id)?.slice(1))
      .filter((path) => !path || !requiredPublicAssets.has(path))
    expect(missing).toEqual([])
  })
})

describe('Farmers of the Moor and Irrigation card art', () => {
  it.each([
    ['Major_Moor_BiogasPlant', 'major', '/assets/moor/major/M000.png'],
    ['Major_Moor_HeatingOven', 'major', '/assets/moor/major/M006.png'],
    ['Major_Irrigation_FoodPress', 'major', '/assets/irrigation/major/W001.png'],
    ['Major_Irrigation_PugMill', 'major', '/assets/irrigation/major/W006.png'],
    ['W021_DredgingRights', 'minor', '/assets/irrigation/minor/W021.png'],
    ['Major_Well', 'major', '/assets/revised/majors_icons.jpg'],
  ] as const)('maps %s to its face', (cardId, cardType, path) => {
    expect(officialCardArtPath(cardId, cardType)).toBe(path)
  })

  it('requires the face of all 134 Irrigation cards and the 12 mill tiles in the pinned public assets', () => {
    const pictures = [
      ...irrigationMinorIds.map(id => officialCardArtPath(id, 'minor')),
      ...[...irrigationMajorImprovementIds, ...irrigationMillIds].map(id => officialCardArtPath(id, 'major')),
      ...irrigationMillIds.map(millTileArtPath),
    ]
    expect(new Set(pictures).size).toBe(146)
    expect(pictures.filter(path => !path || !requiredPublicAssets.has(path.slice(1)))).toEqual([])
  })
})

describe('F, G and H card art', () => {
  it.each([
    ['F002_PigWallow', 'minor', '/assets/revised/deckF/F002.png'],
    ['G117_BarrelMaker', 'occupation', '/assets/revised/deckG/G117.png'],
    ['H168_Smallholder', 'occupation', '/assets/revised/deckH/H168.png'],
  ] as const)('maps %s to its face', (cardId, cardType, path) => {
    expect(officialCardArtPath(cardId, cardType)).toBe(path)
  })

  it('requires the face of all 504 cards in the pinned public assets', () => {
    expect(fghCardIds).toHaveLength(504)
    const missing = fghCardIds
      .map((id) => officialCardArtPath(id, Number(id.slice(1, 4)) > 84 ? 'occupation' : 'minor')?.slice(1))
      .filter((path) => !path || !requiredPublicAssets.has(path))
    expect(missing).toEqual([])
  })
})
