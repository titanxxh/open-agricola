const OFFICIAL_CARD_ID = /^([A-H]|M|W)(\d{3})(?:_|$)/
const CLASSIC_CARD_ID = /^(C[A-Z]+)(\d{3})(?:_|$)/

const EXPANSION_MAJOR_DISPLAY_NUMBERS: Readonly<Record<string, string>> = {
  Major_Moor_BiogasPlant: 'M000',
  Major_Moor_HorseSlaughterhouse1: 'M001',
  Major_Moor_HorseSlaughterhouse2: 'M002',
  Major_Moor_Cookhouse1: 'M003',
  Major_Moor_Cookhouse2: 'M004',
  Major_Moor_VillageChurch: 'M005',
  Major_Moor_HeatingOven: 'M006',
  Major_Moor_TiledOven: 'M007',
  Major_Moor_FurnitureStall: 'M008',
  Major_Moor_CeramicsStall: 'M009',
  Major_Moor_BasketStall: 'M010',
  Major_Moor_PeatCharcoalKiln: 'M011',
  Major_Moor_ForestersLodge: 'M012',
  Major_Moor_MuseumOfTheMoors: 'M013',
  Major_Moor_RidingStables: 'M014',
  Major_Irrigation_FoodPress: 'W001',
  Major_Irrigation_FermentationVat: 'W002',
  Major_Irrigation_BrineMill: 'W003',
  Major_Irrigation_GrainMill: 'W004',
  Major_Irrigation_CommonMill: 'W005',
  Major_Irrigation_PugMill: 'W006',
  Major_Irrigation_WoodMill: 'W007',
  Major_Irrigation_FiberMill: 'W008',
  Major_Irrigation_CouncilMill: 'W009',
  Major_Irrigation_FurrowMill: 'W010',
  Major_Irrigation_GuildMill: 'W011',
  Major_Irrigation_OrchardMill: 'W012',
  Major_Irrigation_CiderMill: 'W013',
  Major_Irrigation_DrainageMill: 'W014',
}

export const expansionMajorDisplayNumber = (cardId: string): string | undefined =>
  Object.hasOwn(EXPANSION_MAJOR_DISPLAY_NUMBERS, cardId) ? EXPANSION_MAJOR_DISPLAY_NUMBERS[cardId] : undefined

export const officialCardDisplayNumber = (cardId: string): string | undefined => {
  const expansionMajor = expansionMajorDisplayNumber(cardId)
  if (expansionMajor) return expansionMajor
  const match = OFFICIAL_CARD_ID.exec(cardId) ?? CLASSIC_CARD_ID.exec(cardId)
  return match ? `${match[1]}${match[2]}` : undefined
}

export const officialCardDeck = (cardId: string): string | undefined =>
  expansionMajorDisplayNumber(cardId)?.[0] ?? OFFICIAL_CARD_ID.exec(cardId)?.[1]

export const classicCardDeck = (cardId: string): string | undefined => CLASSIC_CARD_ID.exec(cardId)?.[1]
