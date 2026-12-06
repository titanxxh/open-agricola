import { afterAll } from 'vitest'
import { enableTestSchemaReuse } from './postgres'

const dropSchemas = enableTestSchemaReuse()
afterAll(dropSchemas)
