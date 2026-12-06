import { useSyncExternalStore } from 'react'
import { API_BASE } from '../config'

export type ServerAvailability = 'unknown' | 'up' | 'unavailable' | 'offline'

export const SERVER_RETRY_MS = 15_000
const PROBE_TIMEOUT_MS = 5_000
const UNAVAILABLE_STATUSES = new Set([502, 503, 504])
const UNAVAILABLE_CODES = new Set(['server_unavailable', 'prerelease_maintenance'])

export const isServerUnavailableCode = (code: unknown): boolean => typeof code === 'string' && UNAVAILABLE_CODES.has(code)
export const isServerUnavailableStatus = (status: number): boolean => UNAVAILABLE_STATUSES.has(status)

let status: ServerAvailability = 'unknown'
let probe: Promise<ServerAvailability> | null = null
let retry: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()
const recoveries = new Set<() => void>()
let leaving = false
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => { leaving = true })
  window.addEventListener('pageshow', () => { leaving = false })
}

function publish(next: ServerAvailability) {
  const recovered = (status === 'unavailable' || status === 'offline') && next === 'up'
  status = next
  listeners.forEach(listener => listener())
  if (recovered) recoveries.forEach(recovery => recovery())
}

async function timedFetch(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)
  try { return await fetch(url, { ...init, signal: controller.signal }) } finally { clearTimeout(timer) }
}

export async function probeServer(): Promise<ServerAvailability> {
  try {
    const response = await timedFetch(`${API_BASE}/api/health`, { credentials: 'omit', cache: 'no-store' })
    return isServerUnavailableStatus(response.status) ? 'unavailable' : 'up'
  } catch {
    try {
      await timedFetch(`${import.meta.env.BASE_URL}frontend-build.json?availability=${Date.now()}`, { cache: 'no-store' })
      return 'unavailable'
    } catch { return 'offline' }
  }
}

function scheduleRetry() {
  if (retry) return
  retry = setTimeout(() => { retry = null; void checkServerAvailability() }, SERVER_RETRY_MS)
}

export function checkServerAvailability(): Promise<ServerAvailability> {
  if (leaving) return Promise.resolve(status)
  probe ??= probeServer().then(result => {
    probe = null
    publish(result)
    if (result === 'up') { if (retry) clearTimeout(retry); retry = null }
    else scheduleRetry()
    return result
  })
  return probe
}

export function retryServerNow(): Promise<ServerAvailability> {
  if (retry) { clearTimeout(retry); retry = null }
  return checkServerAvailability()
}

export function onServerRecovered(recovery: () => void): () => void {
  recoveries.add(recovery)
  return () => { recoveries.delete(recovery) }
}

export const getServerAvailability = (): ServerAvailability => status

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useServerAvailability(): ServerAvailability {
  return useSyncExternalStore(subscribe, getServerAvailability, getServerAvailability)
}
