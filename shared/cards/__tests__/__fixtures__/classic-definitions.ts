import type { ClassicCardDefinition } from '../../classic-catalog'

type FixtureKind = 'occupation' | 'minor'

export const classicFixtureCards = (
  deck: string,
  kind: FixtureKind,
  count: number,
  options: { from?: number; players?: string; implemented?: false } = {},
): ClassicCardDefinition[] =>
  Array.from({ length: count }, (_, index) => {
    const number = (options.from ?? (kind === 'occupation' ? 900 : 950)) + index
    const name = `Fixture${kind === 'occupation' ? 'Occupation' : 'Minor'}${number}`
    return {
      id: `${deck}${number}_${name}`,
      name,
      deck,
      number,
      desc: [],
      kind,
      ...(options.players ? { players: options.players } : {}),
      ...(options.implemented === false ? { implemented: false } : {}),
    }
  })
