import { loadCardsManifest } from '../services/card-meta'
import { cardsManifestFixture } from './cards-manifest-fixture'

const nodeFs = 'node:fs'
const nodePath = 'node:path'
const fs = await import(nodeFs) as {
  existsSync(path: string | URL): boolean
  readFileSync(path: string | URL, encoding: 'utf8'): string
}
const path = await import(nodePath) as {
  resolve(...paths: string[]): string
}
const manifestPath = path.resolve('public/cards-manifest.json')

if (fs.existsSync(manifestPath)) {
  await loadCardsManifest(cardsManifestFixture(JSON.parse(fs.readFileSync(manifestPath, 'utf8'))))
}
