export type ActionFrameBand = readonly [number, number, number, number]

export const actionFrameRow = (bands: readonly ActionFrameBand[], row: number) => {
  const band = [...bands].reverse().find(([top, bottom]) => top <= row && row <= bottom)
  if (!band) throw new Error(`action frame row ${row} is not in a band`)
  const [top, bottom, y, end] = band
  return y + ((row - top) * (end - y)) / (bottom - top)
}
