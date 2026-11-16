import { prereleaseStorageKey } from '../services/prerelease-runtime'
import { LOCAL_SANDBOX_SCHEMA_VERSION, type PersistedLocalGame } from './protocol.ts'

const DB_NAME = 'open-agricola-local-sandbox'
const DB_VERSION = 1
const STORE_NAME = 'games'

export interface LocalGameStore {
  save(persisted: PersistedLocalGame): Promise<void>
  load(): Promise<PersistedLocalGame | null>
  clear(): Promise<void>
}

export class MemoryGameStore implements LocalGameStore {
  private slot: PersistedLocalGame | null = null

  save(persisted: PersistedLocalGame): Promise<void> {
    this.slot = persisted
    return Promise.resolve()
  }

  load(): Promise<PersistedLocalGame | null> {
    return Promise.resolve(this.slot)
  }

  clear(): Promise<void> {
    this.slot = null
    return Promise.resolve()
  }
}

export class IndexedDbGameStore implements LocalGameStore {
  private readonly slotKey: string

  constructor(slotKey: string) {
    this.slotKey = slotKey
  }

  private openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE_NAME)) {
          request.result.createObjectStore(STORE_NAME)
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('indexedDB open failed'))
    })
  }

  private async transact<T>(
    mode: IDBTransactionMode,
    run: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    const db = await this.openDb()
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, mode)
        const request = run(tx.objectStore(STORE_NAME))
        let result: T
        request.onsuccess = () => { result = request.result }
        request.onerror = () => reject(request.error ?? new Error('indexedDB request failed'))
        tx.oncomplete = () => resolve(result)
        tx.onabort = () => reject(tx.error ?? new Error('indexedDB transaction aborted'))
        tx.onerror = () => reject(tx.error ?? new Error('indexedDB transaction failed'))
      })
    } finally {
      db.close()
    }
  }

  async save(persisted: PersistedLocalGame): Promise<void> {
    await this.transact('readwrite', (store) => store.put(persisted, this.slotKey))
  }

  async load(): Promise<PersistedLocalGame | null> {
    const value = await this.transact<unknown>('readonly', (store) => store.get(this.slotKey))
    return (value as PersistedLocalGame | undefined) ?? null
  }

  async clear(): Promise<void> {
    await this.transact('readwrite', (store) => store.delete(this.slotKey))
  }
}

export const openLocalGameStore = (ownerKey = 'anon'): LocalGameStore => {
  const slotKey = prereleaseStorageKey(`current:${ownerKey}`)
  return typeof indexedDB === 'undefined' ? new MemoryGameStore() : new IndexedDbGameStore(slotKey)
}

export const loadResumable = async (store: LocalGameStore): Promise<PersistedLocalGame | null> => {
  const persisted = await store.load().catch(() => undefined)
  if (persisted === null) return null
  if (persisted?.schemaVersion === LOCAL_SANDBOX_SCHEMA_VERSION) return persisted
  await store.clear().catch((error: unknown) => {
    console.warn('[local-sandbox] could not discard an unusable saved game', error)
  })
  return null
}

export type DebouncedSaver = {
  push: (persisted: PersistedLocalGame) => void
  flush: () => Promise<void>
  cancel: () => void
}

export const createDebouncedSaver = (store: LocalGameStore, delayMs = 500): DebouncedSaver => {
  let timer: ReturnType<typeof setTimeout> | null = null
  let latest: PersistedLocalGame | null = null
  let inflight: Promise<void> = Promise.resolve()

  const flushLatest = (): Promise<void> => {
    const pending = latest
    latest = null
    if (!pending) return inflight
    inflight = inflight.then(() => store.save(pending)).catch((error) => {
      console.warn('[local-sandbox] failed to persist game:', error)
    })
    return inflight
  }

  return {
    push: (persisted) => {
      latest = persisted
      if (timer === null) {
        timer = setTimeout(() => { timer = null; void flushLatest() }, delayMs)
      }
    },
    flush: () => {
      if (timer !== null) { clearTimeout(timer); timer = null }
      return flushLatest()
    },
    cancel: () => {
      if (timer !== null) clearTimeout(timer)
      timer = null
      latest = null
    },
  }
}
