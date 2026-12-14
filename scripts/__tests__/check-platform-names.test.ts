import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkPlatformNames, hasPlatformName } from '../check-platform-names'

const shortName = ['B', 'G', 'A'].join('')
const slug = shortName.toLowerCase()
const fullName = ['Board', 'Game', 'Arena']

describe('platform name lint', () => {
  it.each([
    `参考${shortName}裁定`, `${slug}-devs`, `${shortName}_CDN_BASE_URL`, `${slug}AssetUrls`,
    `import${shortName}Cards`, fullName.join(' '), fullName.join('-'), `x.${fullName.join('').toLowerCase()}.net`,
  ])('flags reference %s', value => expect(hasPlatformName(value)).toBe(true))

  it.each(['IndexedDbGameStore', 'CK130_HerbGarden', 'nbGain', 'subgame', 'background'])(
    'allows unrelated identifier %s', value => expect(hasPlatformName(value)).toBe(false),
  )

  it('checks tracked and new files plus PR wording, without diagnosing binary or encoded payloads', () => {
    const root = mkdtempSync(join(tmpdir(), 'platform-names-'))
    try {
      const git = (...args: string[]) => execFileSync('git', args, { cwd: root })
      git('init', '--quiet')
      writeFileSync(join(root, 'rules.md'), 'Rules')
      git('add', 'rules.md')
      writeFileSync(join(root, 'rules.md'), `Rules\n${shortName}`)
      writeFileSync(join(root, `${slug}-order.spec.ts`), 'test')
      writeFileSync(join(root, 'image.bin'), Buffer.from([0, 66, 71, 65]))
      writeFileSync(join(root, 'fixture.json'), JSON.stringify({ data: 'A'.repeat(180) + '/' + shortName + '/' }))
      writeFileSync(join(root, '.gitignore'), 'output.log')
      writeFileSync(join(root, 'output.log'), shortName)
      writeFileSync(join(root, 'lock.yaml'), `integrity: sha512-${'A'.repeat(80)}${shortName}Z==`)
      const findings = checkPlatformNames(root, { title: shortName, body: `Notes\n${fullName.join(' ')}` })
      expect(findings.sort()).toEqual(['PR title:1', 'PR body:2', 'rules.md:2', `${slug}-order.spec.ts (path)`].sort())
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
