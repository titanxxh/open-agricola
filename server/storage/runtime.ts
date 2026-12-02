import { getDb } from '../db'
import { ResourceStore } from './resource-store'
import { S3ObjectStore } from './s3-store'

let resources: ResourceStore | undefined
let lifecycle = new AbortController()
export function getResources(): ResourceStore {
  return resources ??= new ResourceStore(getDb(), S3ObjectStore.fromEnv(process.env, undefined, lifecycle.signal))
}
export function abortResources(): void { lifecycle.abort(); resources?.objects.close() }
export function closeResources(): void {
  abortResources()
  resources = undefined
  lifecycle = new AbortController()
}
