import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import ts from 'typescript'
import { FIELD_CROP_SCAN_ROOTS, checkFieldCropLiterals, scanFieldCropLiterals } from '../check-field-crop-literals'

const scan = (code: string, file = 'shared/domain/example.ts') =>
  scanFieldCropLiterals(ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true), file)

const dirs: string[] = []
afterEach(() => { dirs.splice(0).forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })) })
const fixture = (files: Record<string, string>) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'field-crop-literals-')); dirs.push(root)
  for (const name of FIELD_CROP_SCAN_ROOTS) {
    fs.mkdirSync(path.join(root, name), { recursive: true })
    fs.writeFileSync(path.join(root, name, 'index.ts'), 'export const valid = true')
  }
  for (const [file, code] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    fs.writeFileSync(path.join(root, file), code)
  }
  return root
}

describe('hand-written field crop lists', () => {
  it.each([
    ["type Crop = 'grain' | 'vegetable' | 'wood' | 'stone'", ['grain', 'vegetable', 'wood', 'stone']],
    ["const crops = ['grain', 'vegetable', 'wood', 'stone'] as const", ['grain', 'vegetable', 'wood', 'stone']],
    ["if (value !== 'grain' && value !== 'vegetable' && value !== 'wood' && value !== 'stone') return", ['grain', 'vegetable', 'wood', 'stone']],
    ["const ok = kind === 'grain' || kind === 'vegetable' || kind === 'wood' || kind === 'stone'", ['grain', 'vegetable', 'wood', 'stone']],
    ["const ok = (kind === 'wood' || kind === 'stone')", ['wood', 'stone']],
  ])('flags %s', (code, literals) => {
    expect(scan(code)).toEqual([{ file: 'shared/domain/example.ts', line: 1, literals }])
  })

  it.each([
    "type Crop = 'grain' | 'vegetable'",
    "const ok = kind === 'grain' || kind === 'vegetable'",
    "const goods = ['wood', 'clay', 'reed', 'stone', 'grain', 'vegetable']",
    "const ok = isFieldCrop(kind) && remaining > 0",
    "const one = kind === 'wood'",
  ])('allows %s', (code) => {
    expect(scan(code)).toEqual([])
  })

  it('skips the source of truth, Card Sources and generated catalogs, but scans card helpers', () => {
    const list = "export const crops = ['grain', 'vegetable', 'wood', 'stone']"
    const result = checkFieldCropLiterals(fixture({
      'shared/contract/field-crops.ts': list,
      'shared/cards/B/B113_PatchCaregiver.ts': list,
      'shared/cards/catalog.generated.ts': list,
      'shared/cards/helpers/state-presentation.ts': list,
      'client/hooks/useFarmSelection.ts': "if (value !== 'grain' && value !== 'stone') return",
      'shared/domain/__tests__/crops.test.ts': list,
    }))
    expect(result.scopeErrors).toEqual([])
    expect(result.findings.map((finding) => finding.file)).toEqual([
      'client/hooks/useFarmSelection.ts',
      'shared/cards/helpers/state-presentation.ts',
    ])
  })

  it('reports an empty required root', () => {
    const root = fixture({})
    fs.rmSync(path.join(root, 'server'), { recursive: true, force: true })
    fs.mkdirSync(path.join(root, 'server'))
    expect(checkFieldCropLiterals(root).scopeErrors).toEqual(['server: required production root is empty'])
  })

  it('finds no hand-written lists in this repository', () => {
    expect(checkFieldCropLiterals(path.resolve(__dirname, '../..'))).toMatchObject({ findings: [], scopeErrors: [] })
  })
})
