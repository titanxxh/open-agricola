const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi

export const normalizeRandomIds = <T>(value: T): T => {
  const names = new Map<string, string>()
  const rename = (text: string): string => text.replace(UUID, (id) => {
    const key = id.toLowerCase()
    let name = names.get(key)
    if (!name) {
      name = `random-id-${names.size + 1}`
      names.set(key, name)
    }
    return name
  })
  const masked = (key: string): string => key.replace(UUID, '')
  const byMaskedKey = (left: string, right: string): number => {
    const a = masked(left)
    const b = masked(right)
    return a < b ? -1 : a > b ? 1 : 0
  }
  const walk = (entry: unknown): unknown => {
    if (typeof entry === 'string') return rename(entry)
    if (Array.isArray(entry)) return entry.map(walk)
    if (!entry || typeof entry !== 'object') return entry
    const copied: Record<string, unknown> = {}
    for (const key of Object.keys(entry).sort(byMaskedKey)) copied[rename(key)] = walk((entry as Record<string, unknown>)[key])
    return copied
  }
  return walk(value) as T
}
