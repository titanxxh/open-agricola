#!/usr/bin/env tsx
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { FIELD_CROPS } from '../shared/contract/field-crops'
import { isSourceFile, isTestFile } from './architecture-policy.mjs'
import { parseSource, walkSourceFiles } from './source-files'

/**
 * A hand-written list of field crops goes stale when FIELD_CROPS grows (#2059: reed was
 * rejected by the client sow draft and by farm-choice prevalidation). Production code
 * reads FIELD_CROPS / isFieldCrop instead. Grain-and-vegetable sets are the crop concept
 * and stay allowed; Card Sources keep their printed crop data.
 */
export const FIELD_CROP_SCAN_ROOTS = ['shared', 'server', 'client', 'replay-viewer/src'] as const
const SOURCE_OF_TRUTH = 'shared/contract/field-crops.ts'
const fieldCrops: ReadonlySet<string> = new Set(FIELD_CROPS)
const nonCropGoods = new Set(FIELD_CROPS.filter((crop) => crop !== 'grain' && crop !== 'vegetable'))

export type FieldCropLiteralFinding = { file: string; line: number; literals: string[] }
export type FieldCropLiteralResult = { findings: FieldCropLiteralFinding[]; scopeErrors: string[]; filesChecked: number }

/** Card Sources and the catalogs generated from them carry printed crop data. */
const isCardData = (file: string) =>
  (/^shared\/cards\/(?!helpers\/)[^/]+\//.test(file) && !/^shared\/cards\/(?:major|action)\//.test(file))
  || /^shared\/cards\/[^/]+\.generated\.ts$/.test(file)

const stringLiteral = (node: ts.Node): string | undefined =>
  ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text : undefined

const unwrap = (node: ts.Expression): ts.Expression => {
  while (ts.isParenthesizedExpression(node)) node = node.expression
  return node
}

/** The string literals compared in an `a === 'x' || a === 'y'` / `a !== 'x' && …` chain, if it is one. */
const comparisonChain = (node: ts.Expression, operator: ts.SyntaxKind): string[] | undefined => {
  node = unwrap(node)
  if (!ts.isBinaryExpression(node)) return
  if (node.operatorToken.kind === operator) {
    const left = comparisonChain(node.left, operator)
    const right = comparisonChain(node.right, operator)
    return left && right ? [...left, ...right] : undefined
  }
  const kind = node.operatorToken.kind
  const equality = kind === ts.SyntaxKind.EqualsEqualsEqualsToken || kind === ts.SyntaxKind.ExclamationEqualsEqualsToken
  if (!equality) return
  const literal = stringLiteral(node.right) ?? stringLiteral(node.left)
  return literal === undefined ? undefined : [literal]
}

const isStaleCropSet = (literals: readonly string[]) =>
  literals.length >= 2
  && literals.every((literal) => fieldCrops.has(literal))
  && literals.some((literal) => nonCropGoods.has(literal))

export const scanFieldCropLiterals = (source: ts.SourceFile, file: string): FieldCropLiteralFinding[] => {
  const findings: FieldCropLiteralFinding[] = []
  const report = (node: ts.Node, literals: string[]) => {
    if (!isStaleCropSet(literals)) return
    findings.push({ file, line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1, literals: [...new Set(literals)] })
  }
  const visit = (node: ts.Node): void => {
    if (ts.isArrayLiteralExpression(node)) {
      const literals = node.elements.map(stringLiteral)
      if (literals.length && literals.every((literal) => literal !== undefined)) report(node, literals as string[])
    } else if (ts.isUnionTypeNode(node) && !ts.isUnionTypeNode(node.parent)) {
      const literals = node.types.map((type) => ts.isLiteralTypeNode(type) ? stringLiteral(type.literal) : undefined)
      if (literals.every((literal) => literal !== undefined)) report(node, literals as string[])
    } else if (ts.isBinaryExpression(node)
      && (node.operatorToken.kind === ts.SyntaxKind.BarBarToken || node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken)
      && !(ts.isBinaryExpression(unwrap(node.parent as ts.Expression)) && (node.parent as ts.BinaryExpression).operatorToken?.kind === node.operatorToken.kind)) {
      const literals = comparisonChain(node, node.operatorToken.kind)
      if (literals) report(node, literals)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return findings
}

export const checkFieldCropLiterals = (repoRoot: string): FieldCropLiteralResult => {
  const result: FieldCropLiteralResult = { findings: [], scopeErrors: [], filesChecked: 0 }
  for (const root of FIELD_CROP_SCAN_ROOTS) {
    let files: string[]
    try { files = walkSourceFiles(path.join(repoRoot, root)).filter((file) => isSourceFile(file) && !isTestFile(file)) }
    catch (error) { result.scopeErrors.push(`${root}: ${String(error)}`); continue }
    if (!files.length) { result.scopeErrors.push(`${root}: required production root is empty`); continue }
    for (const file of files) {
      const relative = path.relative(repoRoot, file).split(path.sep).join('/')
      if (relative === SOURCE_OF_TRUTH || isCardData(relative)) continue
      try { result.findings.push(...scanFieldCropLiterals(parseSource(file), relative)); result.filesChecked++ }
      catch (error) { result.scopeErrors.push(`${relative}: ${String(error)}`) }
    }
  }
  result.findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
  return result
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = checkFieldCropLiterals(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'))
  for (const error of result.scopeErrors) console.error(`[field-crop-literals] ${error}`)
  for (const finding of result.findings) {
    console.error(`${finding.file}:${finding.line} lists field crops by hand (${finding.literals.join(', ')}); use FIELD_CROPS / isFieldCrop from ${SOURCE_OF_TRUTH}`)
  }
  console.log(`[field-crop-literals] checked ${result.filesChecked} production files; ${result.findings.length} violation(s)`)
  process.exitCode = result.scopeErrors.length || result.findings.length ? 1 : 0
}
