import { afterEach } from 'vitest'
import { setActiveCardRegistry } from '../active-registry'
import { ensureCatalogLookupsInstalled } from '../install-catalog-lookups'
import { guardCardImplListeners } from './listener-purity-guard'

ensureCatalogLookupsInstalled()

const { ALL_CARD_IMPLS } = await import('../register-all')

guardCardImplListeners(ALL_CARD_IMPLS)

afterEach(() => setActiveCardRegistry(null))
