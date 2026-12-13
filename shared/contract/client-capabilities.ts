export const GAME_CLIENT_CAPABILITIES = ['history-reuse-v1'] as const
export type ClientCapability = typeof GAME_CLIENT_CAPABILITIES[number]
export const HTTP_CLIENT_CAPABILITIES: readonly ClientCapability[] = []
export const CLIENT_CAPABILITIES_HEADER = 'X-Open-Agricola-Client-Capabilities'
export const CLIENT_REFRESH_MESSAGE = 'Please refresh this page to continue.'

export const parseClientCapabilities = (input: unknown): ReadonlySet<ClientCapability> =>
  new Set(GAME_CLIENT_CAPABILITIES.filter(token => Array.isArray(input) && input.includes(token)))
