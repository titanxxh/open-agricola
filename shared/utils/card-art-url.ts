export function cardArtKey(url: string | null | undefined): string | null {
  return url?.match(/^(?:https?:\/\/[A-Za-z0-9.-]+(?::[0-9]+)?)?(?:\/(?!\.{1,2}\/)[A-Za-z0-9._~-]+)*\/(card-art\/[A-Za-z0-9._-]+\.(?:png|jpg|jpeg|webp))$/i)?.[1] ?? null
}

export function resolveCardArtUrl(url: string, apiBase: string): string {
  const key = cardArtKey(url)
  const path = key ? `/${key}` : url
  return path.startsWith('/') && !path.startsWith('//') ? `${apiBase.replace(/\/$/, '')}${path}` : path
}
