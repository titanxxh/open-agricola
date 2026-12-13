import { getLanguagePack, type Locale } from '../../../shared/i18n'
import { getCardMetadataSnapshot } from '../../services/card-meta'

export const boardContent = (locale: Locale) => ({
  language: getLanguagePack(locale),
  ...getCardMetadataSnapshot(),
})

type BoardInput = { content: ReturnType<typeof boardContent> }

const isRecord = (value: object): value is Record<string, unknown> =>
  Object.getPrototypeOf(value) === Object.prototype

const sameSnapshotValue = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) {
      if (!sameSnapshotValue(a[i], b[i])) return false
    }
    return true
  }
  if (!isRecord(a) || !isRecord(b)) return false
  const keys = Object.keys(a)
  const other = Object.keys(b)
  if (keys.length !== other.length) return false
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]!
    if (key !== other[i] || !sameSnapshotValue(a[key], b[key])) return false
  }
  return true
}

export const sameBoardInput = <T extends BoardInput>(a: T, b: T): boolean =>
  a.content.language === b.content.language &&
  a.content.manifest === b.content.manifest &&
  sameSnapshotValue(a, b)
