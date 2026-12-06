import { uuidFromRandomBytes } from '../utils/uuid.ts'

export function ensureRandomUUID(): void {
  if (typeof crypto.randomUUID === 'function') return
  Object.defineProperty(crypto, 'randomUUID', { value: uuidFromRandomBytes })
}
