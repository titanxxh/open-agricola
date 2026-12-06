import { getDb } from '../server/db'
import { WorkshopGitHubApp } from '../server/workshop-pr/github-app'
import { workshopSubmissionInventory } from '../server/workshop-pr/inventory'

const db = getDb()
try { console.log(JSON.stringify(await workshopSubmissionInventory(db,WorkshopGitHubApp.fromEnv()),null,2)) }
catch { console.error('Workshop inventory failed; verify database access and App configuration.'); process.exitCode = 1 }
finally { await db.close() }
