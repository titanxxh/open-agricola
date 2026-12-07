import type { CardsManifestSource } from '../services/card-meta'

export const cardsManifestFixture = (payload: unknown): CardsManifestSource =>
  () => Promise.resolve(new Response(JSON.stringify(payload)))
