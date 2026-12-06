export const cardAllowedForPlayerCount = (
  playersField: string | undefined,
  playerCount: number,
): boolean => {
  if (!playersField) return true
  const s = playersField.trim()
  if (s === '') return true

  const plus = /^(\d+)\+$/.exec(s)
  if (plus) return playerCount >= Number(plus[1])

  const range = /^(\d+)-(\d+)$/.exec(s)
  if (range) {
    const lo = Number(range[1])
    const hi = Number(range[2])
    return playerCount >= lo && playerCount <= hi
  }

  const exact = /^(\d+)$/.exec(s)
  if (exact) return playerCount === Number(exact[1])

  return true
}
