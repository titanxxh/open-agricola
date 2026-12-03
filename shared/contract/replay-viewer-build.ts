export const REPLAY_BRIDGE_PROTOCOL_VERSION = 1
export const REPLAY_BRIDGE_SCHEMA_VERSIONS = [1]

export type ReplayViewerManifest = {
  entrypoint: 'index.html'
  files: Record<string, string>
  /** The package version this build reads. Builds without it read the v1 Replay. */
  replayPackageVersion?: number
  bridge?: { protocolVersion: number; replaySchemaVersions: number[]; replayPackageVersions?: number[] }
}

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
const positiveInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0
const versions = (value: unknown): value is number[] =>
  Array.isArray(value) && value.length > 0 && value.every(positiveInteger)

export function validViewerPath(path: string): boolean {
  return !!path && !path.includes('\\') && path.split('/').every(part => !!part && part !== '.' && part !== '..')
}

export function readReplayViewerManifest(value: unknown): ReplayViewerManifest | null {
  if (!object(value) || value.entrypoint !== 'index.html' || !object(value.files)
    || !Object.hasOwn(value.files, 'index.html')) return null
  const entries: Array<[string, string]> = []
  for (const [path, hash] of Object.entries(value.files)) {
    if (path === 'manifest.json' || !validViewerPath(path) || typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) return null
    entries.push([path, hash])
  }
  if (value.replayPackageVersion !== undefined && !positiveInteger(value.replayPackageVersion)) return null
  const manifest: ReplayViewerManifest = { entrypoint: 'index.html', files: Object.fromEntries(entries),
    ...(value.replayPackageVersion === undefined ? {} : { replayPackageVersion: value.replayPackageVersion }) }
  if (value.bridge === undefined) return manifest
  if (!object(value.bridge) || !positiveInteger(value.bridge.protocolVersion)
    || !versions(value.bridge.replaySchemaVersions)
    || value.bridge.replayPackageVersions !== undefined && !versions(value.bridge.replayPackageVersions)) return null
  return { ...manifest, bridge: {
    protocolVersion: value.bridge.protocolVersion,
    replaySchemaVersions: value.bridge.replaySchemaVersions,
    ...(value.bridge.replayPackageVersions === undefined ? {} : { replayPackageVersions: value.bridge.replayPackageVersions }),
  } }
}

/** A Replay with a locked package version also needs a build that reads that version through the bridge. */
export function supportsReplayBridge(manifest: ReplayViewerManifest, schemaVersion: number, packageVersion?: number): boolean {
  return manifest.bridge?.protocolVersion === REPLAY_BRIDGE_PROTOCOL_VERSION
    && manifest.bridge.replaySchemaVersions.includes(schemaVersion)
    && (packageVersion === undefined || (manifest.bridge.replayPackageVersions?.includes(packageVersion) ?? false))
}
