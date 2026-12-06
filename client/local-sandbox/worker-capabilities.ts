export const DANGEROUS_WORKER_GLOBALS = [
  'fetch', 'XMLHttpRequest', 'WebSocket', 'importScripts', 'indexedDB',
  'caches', 'navigator', 'Request', 'Response', 'Headers', 'EventSource',
  'Worker', 'SharedWorker', 'Blob', 'URL', 'MessageChannel', 'BroadcastChannel',
]

export function stripWorkerCapabilities(scope: Record<string, unknown>): string[] {
  const failures: string[] = []
  for (const key of DANGEROUS_WORKER_GLOBALS) {
    try {
      Object.defineProperty(scope, key, { value: undefined, writable: false, configurable: false })
    } catch {
      try { scope[key] = undefined } catch {}
    }
    if (scope[key] !== undefined) failures.push(key)
  }
  return failures
}
