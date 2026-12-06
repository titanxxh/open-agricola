export function allowAnonymousAccess(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.ALLOW_ANONYMOUS_WS !== undefined) return env.ALLOW_ANONYMOUS_WS === 'true'
  return env.NODE_ENV !== 'production'
}
