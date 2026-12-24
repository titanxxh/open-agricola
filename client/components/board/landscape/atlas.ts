import { shadow, type Brush } from './drawing'

export function stampTile(
  c: Brush,
  sheet: HTMLImageElement,
  index: number,
  x: number,
  base: number,
  size: number,
  shadowWidth = 0.46,
  firstRowOffset = 0,
  bottomInset = 0,
) {
  const tile = sheet.naturalWidth / 4
  const originalSheetWidth = 1254
  const offset = Math.round(firstRowOffset * sheet.naturalWidth / originalSheetWidth)
  const row = Math.floor(index / 4)
  const left = Math.round((index % 4) * tile)
  const top = Math.round(row * tile) + (row === 1 ? offset : 0)
  const h = tile + (row === 0 ? offset : row === 1 ? -offset : 0)
  shadow(c, x, base - size * 0.092, size * shadowWidth)
  c.drawImage(sheet, left + 2, top + 2, tile - 4, h - 4, x - size / 2, base - size + bottomInset, size, size)
}
