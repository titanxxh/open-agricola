export function pickLocalizationCurrentContent(args: {
  cardLocales: Record<string, { name: string; desc: string[]; prerequisite?: string }>
  cardName: string
  prerequisite: string
  extractedName: string | undefined
  extractedDesc: string[] | undefined
  extractedPrerequisite: string | undefined
}): { name: string; desc: string[]; prerequisite?: string } {
  const localeEntry = args.cardLocales.en
  return {
    name: args.cardName || args.extractedName || localeEntry?.name || '',
    desc: args.extractedDesc ?? localeEntry?.desc ?? [],
    prerequisite: args.prerequisite
      || args.extractedPrerequisite
      || localeEntry?.prerequisite,
  }
}

const CARD_ART_ICON_BOX = {
  occupation: { width: 180.95, height: 189.645 },
  minor: { width: 182.125, height: 189.9975 },
} as const

export const CARD_ART_BADGE_RATIO = {
  occupation: 383 / 512,
  minor: 441 / 512,
} as const

export function cardArtCanvasSize(cardType: 'minor' | 'occupation'): {
  width: number
  height: number
} {
  const width = 512
  const box = CARD_ART_ICON_BOX[cardType]
  return { width, height: Math.round((width * box.height) / box.width) }
}
