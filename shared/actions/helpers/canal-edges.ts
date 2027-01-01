export const readStringEdges = (value: unknown): string[] | undefined => {
  const edges = (value as { edges?: unknown } | undefined)?.edges
  return Array.isArray(edges) && edges.every(edge => typeof edge === 'string') ? edges : undefined
}
