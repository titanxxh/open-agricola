#!/usr/bin/env tsx

import fs from 'node:fs'
import path from 'node:path'

const roots = [
  'server/__tests__',
  'tests',
]

const cwd = process.cwd()
const files: string[] = []

for (const root of roots) {
  const fullRoot = path.join(cwd, root)
  if (!fs.existsSync(fullRoot)) continue
  const found = fs.readdirSync(fullRoot, { recursive: true }) as string[]
  for (const f of found) {
    if (f.endsWith('.ts') && !f.endsWith('.d.ts')) {
      files.push(path.join(fullRoot, f))
    }
  }
}

let totalCallSites = 0
let totalAssertions = 0
let totalConditions = 0
let filesModified = 0

for (const filePath of files) {
  let content = fs.readFileSync(filePath, 'utf8')
  const original = content

  const callRegex = /\.confirmAnimalReorg\(([^,)]+),/g
  const newContent1 = content.replace(callRegex, (_match, arg1) => {
    totalCallSites++
    return `.resolveChoice(${arg1}, 'confirm',`
  })

  content = newContent1

  const condRegex = /(\w+)\.pending\.type\s*===\s*'animalReorg'/g
  const newContent2 = content.replace(condRegex, (_match, varName) => {
    totalConditions++
    return `${varName}.pending.type === 'choice' && (${varName}.pending as any).promptKey === 'ui.interactionAnimalReorg'`
  })
  content = newContent2

  const condNeqRegex = /(\w+)\.pending\.type\s*!==\s*'animalReorg'/g
  content = content.replace(condNeqRegex, (_match, varName) => {
    totalConditions++
    return `(${varName}.pending.type !== 'choice' || (${varName}.pending as any).promptKey !== 'ui.interactionAnimalReorg')`
  })

  const toBeRegex = /\.toBe\('animalReorg'\)/g
  const newContent3 = content.replace(toBeRegex, () => {
    totalAssertions++
    return `.toBe('choice')`
  })
  content = newContent3

  if (content !== original) {
    fs.writeFileSync(filePath, content, 'utf8')
    filesModified++
    console.log(`  Modified: ${path.relative(cwd, filePath)}`)
  }
}

console.log(`\nSummary:`)
console.log(`  ${totalCallSites} call sites migrated (confirmAnimalReorg → resolveChoice)`)
console.log(`  ${totalConditions} conditions migrated (pending.type === 'animalReorg')`)
console.log(`  ${totalAssertions} assertions migrated (.toBe('animalReorg') → .toBe('choice'))`)
console.log(`  ${filesModified} files modified`)
console.log(`\nNOTE: 'interaction.zones' pass-through patterns need manual fix.`)
console.log(`      Search: resolveChoice.*interaction.zones`)
