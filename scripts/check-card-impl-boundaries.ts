#!/usr/bin/env tsx
import { checkFarmWriteBoundaries } from './farm-write-boundaries'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { execFileSync } from 'node:child_process'
import ts from 'typescript'
import { walkSourceFiles, parseSource } from './source-files'
import { isTestFile } from './architecture-policy.mjs'
import { collectListenerMutationFindings, parseListenerFunction } from './listener-mutation-scan'
import { isCardListenerAction } from '../shared/cards/listener-contract'
import { getRegisteredPlayerActionSpaceIds } from '../shared/cards/player-action-space'
import { auditCardListeners, auditListenerContractError, collectBoardActionSpaceIds, renderCardListenerAudit } from './card-listener-audit'
import { anytimeTurnTokenMessage, findAnytimeTurnTokenCalls } from '../shared/custom-code/card-source-admission'
import { sourceFingerprint } from './verify'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const NON_MAJOR_CARD_ID_RE = /^(?:[A-E]|M|C[A-Z]+)\d+_[A-Z]\w*$/

export type CardImplBoundaryViolation = {
  file: string
  line?: number
  cardId: string
  referencedCardId?: string
  kind?: 'cross-card-reference' | 'trailing-live-played-count' | 'direct-field-storage' | 'manual-farmyard-usage' | 'feeding-food-gate' | 'anytime-turn-token' | 'listener-state-mutation' | 'farm-layout-write' | 'listener-subscription-contract'
  message?: string
  listenerId?: string
  phases?: unknown
  targets?: unknown
}

const FARMYARD_FIELD_OWNER = path.join('shared', 'cards', 'helpers', 'card-field.ts')

const isFarmyardFieldOwner = (file: string): boolean => {
  const normalized = path.normalize(file)
  return normalized === FARMYARD_FIELD_OWNER || normalized.endsWith(`${path.sep}${FARMYARD_FIELD_OWNER}`)
}

const isFieldsAccess = (node: ts.Node): node is ts.PropertyAccessExpression | ts.ElementAccessExpression => {
  if (ts.isPropertyAccessExpression(node)) return node.name.text === 'fields'
  if (!ts.isElementAccessExpression(node) || !node.argumentExpression) return false
  const argument = unwrapExpression(node.argumentExpression)
  return (
    ts.isStringLiteral(argument)
    || ts.isNoSubstitutionTemplateLiteral(argument)
  ) && argument.text === 'fields'
}

export function checkFieldStorageBoundaries(files: string[]): CardImplBoundaryViolation[] {
  const violations: CardImplBoundaryViolation[] = []
  for (const file of files) {
    if (isFarmyardFieldOwner(file)) continue
    const sourceFile = parseSource(file)
    const visit = (node: ts.Node): void => {
      if (isFieldsAccess(node)) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
        violations.push({
          file,
          line: line + 1,
          cardId: cardIdFromFile(file),
          kind: 'direct-field-storage',
          message: 'direct fields access bypasses the Logical/Farmyard Field boundary',
        })
      }
      ts.forEachChild(node, visit)
    }
    visit(sourceFile)
  }
  return violations
}

function manualFarmyardUsageFindings(source: ts.SourceFile, cardId: string): CardImplBoundaryViolation[] {
  const findings: CardImplBoundaryViolation[] = []
  const walk = (node: ts.Node, inspect: (node: ts.Node) => void): void => {
    inspect(node)
    ts.forEachChild(node, child => walk(child, inspect))
  }
  walk(source, node => {
    if (!ts.isVariableDeclaration(node) || !ts.isIdentifier(node.name)
      || !node.initializer || !ts.isNewExpression(node.initializer)
      || !ts.isIdentifier(node.initializer.expression) || node.initializer.expression.text !== 'Set') return
    const setName = node.name.text
    let scope: ts.Node = node.parent
    while (!ts.isFunctionLike(scope) && !ts.isSourceFile(scope)) scope = scope.parent
    if (ts.isSourceFile(scope)) return
    if (!ts.isPropertyAssignment(scope.parent) || propertyNameText(scope.parent.name) !== 'computeBonusScore') return
    const sources = new Set<string>()
    walk(scope, candidate => {
      if (!ts.isCallExpression(candidate) || !ts.isPropertyAccessExpression(candidate.expression)
        || candidate.expression.name.text !== 'forEach') return
      let writesSet = false
      for (const callback of candidate.arguments) {
        walk(callback, call => {
          if (ts.isCallExpression(call) && ts.isPropertyAccessExpression(call.expression)
            && ts.isIdentifier(call.expression.expression)
            && call.expression.expression.text === setName && call.expression.name.text === 'add') {
            writesSet = true
          }
        })
      }
      if (!writesSet) return
      walk(candidate.expression.expression, receiver => {
        if (ts.isPropertyAccessExpression(receiver)
          && ['roomTiles', 'stableTiles', 'pastures'].includes(receiver.name.text)) {
          sources.add(receiver.name.text)
        }
      })
    })
    if (sources.size !== 3) return
    findings.push({
      file: source.fileName,
      line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
      cardId,
      kind: 'manual-farmyard-usage',
      message: 'manual farmyard occupancy union bypasses terrain, blocked spaces and extensions; use getUsedFarmyardTileKeys / countUnusedFarmyardSpaces / hasNoUnusedFarmyardSpaces',
    })
  })
  return findings
}

const COMPARISON_OPERATORS = new Set([
  ts.SyntaxKind.LessThanToken, ts.SyntaxKind.LessThanEqualsToken,
  ts.SyntaxKind.GreaterThanToken, ts.SyntaxKind.GreaterThanEqualsToken,
  ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken,
])

const isResourcesFood = (node: ts.Expression): boolean => {
  let expression = unwrapExpression(node)
  while (ts.isBinaryExpression(expression)
    && [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken].includes(expression.operatorToken.kind)) {
    expression = unwrapExpression(expression.left)
  }
  const name = ts.isPropertyAccessExpression(expression) ? expression.name.text
    : ts.isElementAccessExpression(expression) && ts.isStringLiteralLike(expression.argumentExpression) ? expression.argumentExpression.text
      : null
  if (name !== 'food') return false
  const owner = unwrapExpression((expression as ts.PropertyAccessExpression | ts.ElementAccessExpression).expression)
  return ts.isPropertyAccessExpression(owner) && owner.name.text === 'resources'
}

// A Feeding-phase fee can be funded by cooking or by converting crops, so the food on hand is not
// whether the player can pay. feedingFeeFlow owns that decision.
function feedingFoodGateFindings(source: ts.SourceFile, cardId: string): CardImplBoundaryViolation[] {
  const findings: CardImplBoundaryViolation[] = []
  const inspect = (node: ts.Node): void => {
    if (ts.isBinaryExpression(node) && COMPARISON_OPERATORS.has(node.operatorToken.kind)
      && (isResourcesFood(node.left) || isResourcesFood(node.right))) {
      findings.push({
        file: source.fileName,
        line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
        cardId,
        kind: 'feeding-food-gate',
        message: 'onHarvestFeedingPhase compares food on hand, which ignores cooking and crop conversion; build the fee with feedingFeeFlow from shared/cards/helpers/feeding-fee.ts',
      })
    }
    ts.forEachChild(node, inspect)
  }
  // Module-level helpers the hook names are inspected too, one hop deep.
  const moduleDeclarations = new Map<string, ts.Node>()
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name) moduleDeclarations.set(statement.name.text, statement)
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) moduleDeclarations.set(declaration.name.text, declaration)
      }
    }
  }
  const inspected = new Set<ts.Node>()
  const inspectWithHelpers = (hook: ts.Node): void => {
    const targets = [hook]
    const collect = (node: ts.Node): void => {
      const helper = ts.isIdentifier(node) ? moduleDeclarations.get(node.text) : undefined
      if (helper && !(helper.pos <= hook.pos && hook.end <= helper.end)) targets.push(helper)
      ts.forEachChild(node, collect)
    }
    collect(hook)
    for (const target of targets) {
      if (inspected.has(target)) continue
      inspected.add(target)
      inspect(target)
    }
  }
  const visit = (node: ts.Node): void => {
    if ((ts.isPropertyAssignment(node) || ts.isMethodDeclaration(node))
      && propertyNameText(node.name) === 'onHarvestFeedingPhase') {
      inspectWithHelpers(node)
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return findings
}

export type CardImplBoundaryResult = {
  violations: CardImplBoundaryViolation[]
  filesChecked: number
  cardSourcesChecked: number
  listenerHandlersChecked: number
  trailingListenerHandlersChecked: number
  listenerFunctionsMutationScanned: number
  scopeErrors: string[]
}

export type CardImplBoundaryExitOptions = {
  warnOnly?: boolean
}

export type RuntimeCardImpl = {
  cardId: string
  file: string
  listeners?: readonly {
    id: string
    actions?: unknown
    actionSpaces?: unknown
    events?: unknown
    globalQuery?: unknown
    phases?: unknown
    handler?: unknown
    deriveCardCostCandidate?: unknown
  }[]
}

export function cardImplBoundaryExitCode(
  result: CardImplBoundaryResult,
  options: CardImplBoundaryExitOptions = {},
): 0 | 1 {
  if (result.scopeErrors.length > 0) return 1
  if (result.violations.length === 0) return 0
  return options.warnOnly ? 0 : 1
}

function cardIdFromFile(file: string): string {
  return path.basename(file, '.ts')
}

function isForbiddenReference(cardId: string, referencedCardId: string): boolean {
  if (!NON_MAJOR_CARD_ID_RE.test(referencedCardId)) return false
  return referencedCardId !== cardId
}

function propertyNameText(name: ts.PropertyName): string | null {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) return name.text
  return null
}

const CARD_SOURCE_FACTORIES = new Set([
  'defineMajorCard',
  'defineMinorCard',
  'defineOccupationCard',
  'definePlayerActionCard',
])

const TRAILING_PHASES = new Set(['immediatelyAfter', 'after'])

function cardSourceDeclarationCall(node: ts.Node, cardId: string): ts.CallExpression | null {
  if (!ts.isVariableDeclaration(node) || !ts.isIdentifier(node.name) || node.name.text !== cardId) return null
  const initializer = node.initializer && unwrapExpression(node.initializer)
  return (
    initializer
    && ts.isCallExpression(initializer)
    && ts.isIdentifier(initializer.expression)
    && CARD_SOURCE_FACTORIES.has(initializer.expression.text)
  ) ? initializer : null
}

function isCardSourceDeclaration(node: ts.Node, cardId: string): boolean {
  return cardSourceDeclarationCall(node, cardId) !== null
}

function isCardImplSourceDeclaration(node: ts.Node, cardId: string): boolean {
  const call = cardSourceDeclarationCall(node, cardId)
  const config = call?.arguments[0] && unwrapExpression(call.arguments[0])
  return Boolean(
    config
    && ts.isObjectLiteralExpression(config)
    && config.properties.some((property) =>
      !ts.isSpreadAssignment(property) && propertyNameText(property.name) === 'impl',
    ),
  )
}

function unwrapExpression(node: ts.Expression): ts.Expression {
  let cur = node
  while (
    ts.isAsExpression(cur) ||
    ts.isSatisfiesExpression(cur) ||
    ts.isTypeAssertionExpression(cur) ||
    ts.isParenthesizedExpression(cur) ||
    ts.isNonNullExpression(cur)
  ) {
    cur = cur.expression
  }
  return cur
}

function isAllowedPropertyName(name: string): boolean {
  if (name === 'reaches' || name === 'allowedPurchases') return true
  const lower = name.toLowerCase()
  return lower.includes('prerequisite') && lower.includes('candidate')
}

function isInsideAllowedProperty(node: ts.Node): boolean {
  let cur: ts.Node | undefined = node.parent
  while (cur) {
    if (ts.isPropertyAssignment(cur)) {
      const name = propertyNameText(cur.name)
      if (name && isAllowedPropertyName(name)) return true
    }
    cur = cur.parent
  }
  return false
}

function isInsideConstAliasDeclaration(node: ts.Node, aliases: Map<string, string[]>): boolean {
  let cur: ts.Node | undefined = node.parent
  while (cur) {
    if (ts.isVariableDeclaration(cur)) {
      return ts.isIdentifier(cur.name) && aliases.has(cur.name.text)
    }
    cur = cur.parent
  }
  return false
}

function isAliasDeclarationName(node: ts.Identifier, aliases: Map<string, string[]>): boolean {
  return ts.isVariableDeclaration(node.parent) && node.parent.name === node && aliases.has(node.text)
}

function collectConstCardAliases(sourceFile: ts.SourceFile, cardId: string): Map<string, string[]> {
  const aliases = new Map<string, string[]>()
  for (const statement of sourceFile.statements) {
    if (!ts.isVariableStatement(statement)) continue
    if ((statement.declarationList.flags & ts.NodeFlags.Const) === 0) continue
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || !declaration.initializer) continue
      const initializer = unwrapExpression(declaration.initializer)
      if (ts.isStringLiteral(initializer) || ts.isNoSubstitutionTemplateLiteral(initializer)) {
        if (isForbiddenReference(cardId, initializer.text)) aliases.set(declaration.name.text, [initializer.text])
      } else if (ts.isArrayLiteralExpression(initializer)) {
        const referencedCardIds = initializer.elements
          .map((element) => unwrapExpression(element as ts.Expression))
          .filter((element): element is ts.StringLiteral | ts.NoSubstitutionTemplateLiteral =>
            ts.isStringLiteral(element) || ts.isNoSubstitutionTemplateLiteral(element),
          )
          .map((element) => element.text)
          .filter((value) => isForbiddenReference(cardId, value))
        if (referencedCardIds.length > 0) aliases.set(declaration.name.text, referencedCardIds)
      }
    }
  }
  return aliases
}

function cardIdsFromExpression(expr: ts.Expression, aliases: Map<string, string[]>): string[] {
  const value = unwrapExpression(expr)
  if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) return [value.text]
  if (ts.isIdentifier(value)) return aliases.get(value.text) ?? []
  if (ts.isArrayLiteralExpression(value)) {
    return value.elements.flatMap((element) => cardIdsFromExpression(element as ts.Expression, aliases))
  }
  return []
}

function collectReachCardIds(sourceFile: ts.SourceFile, aliases: Map<string, string[]>): Set<string> {
  const reaches = new Set<string>()
  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAssignment(node) && propertyNameText(node.name) === 'reaches') {
      for (const cardId of cardIdsFromExpression(node.initializer, aliases)) reaches.add(cardId)
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return reaches
}

function propertyAccessName(node: ts.Expression): string | null {
  const value = unwrapExpression(node)
  if (ts.isPropertyAccessExpression(value)) return value.name.text
  if (ts.isElementAccessExpression(value)) {
    const arg = value.argumentExpression && unwrapExpression(value.argumentExpression)
    if (arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))) return arg.text
  }
  return null
}

function isPublicPlayedCardListExpression(node: ts.Expression): boolean {
  const name = propertyAccessName(node)
  return name === 'improvements' || name === 'minorPlayed' || name === 'occupationPlayed'
}

function parseRuntimeHandler(handler: unknown, file: string): ts.SourceFile | null {
  const source = Function.prototype.toString.call(handler)
  for (const text of [`const handler = (${source})`, `const holder = { ${source} }`]) {
    const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
    const diagnostics = (sourceFile as ts.SourceFile & { parseDiagnostics?: readonly ts.Diagnostic[] })
      .parseDiagnostics ?? []
    if (diagnostics.length === 0) return sourceFile
  }
  return null
}

function collectTrailingPlayedCountViolations(
  handler: unknown,
  file: string,
  cardId: string,
  listenerId: string,
): CardImplBoundaryViolation[] | null {
  const sourceFile = parseRuntimeHandler(handler, file)
  if (!sourceFile) return null
  const violations: CardImplBoundaryViolation[] = []
  const visit = (node: ts.Node): void => {
    if (
      (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node))
      && propertyAccessName(node) === 'length'
      && isPublicPlayedCardListExpression(node.expression)
    ) {
      violations.push({
        file,
        cardId,
        kind: 'trailing-live-played-count',
        message: `trailing listener ${listenerId} reads a live played-card count`,
      })
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return violations
}

function collectListenerStateMutationViolations(
  fn: unknown,
  file: string,
  cardId: string,
  listenerId: string,
  role: 'handler' | 'deriveCardCostCandidate',
): CardImplBoundaryViolation[] | null {
  const parsed = parseListenerFunction(fn, file)
  if (!parsed) return null
  return collectListenerMutationFindings(parsed).map((finding) => ({
    file,
    cardId,
    kind: 'listener-state-mutation' as const,
    message: `listener ${listenerId} ${role} writes authoritative state (${finding.kind}): ${finding.text}`,
  }))
}

function isInsidePublicPlayedMembershipCheck(node: ts.Node): boolean {
  let cur: ts.Node | undefined = node.parent
  while (cur) {
    if (
      ts.isCallExpression(cur) &&
      cur.arguments.length > 0 &&
      unwrapExpression(cur.arguments[0] as ts.Expression) === node
    ) {
      const expr = unwrapExpression(cur.expression)
      if (
        ts.isPropertyAccessExpression(expr) &&
        expr.name.text === 'includes' &&
        isPublicPlayedCardListExpression(expr.expression)
      ) {
        return true
      }
    }
    cur = cur.parent
  }
  return false
}

function isAllowedNamedPrintedTargetReference(
  node: ts.Node,
  cardId: string,
  referencedCardId: string,
  reaches: Set<string>,
): boolean {
  if (!reaches.has(referencedCardId)) return false
  if (isInsidePublicPlayedMembershipCheck(node)) return true
  return cardId === 'CFL016_JannekenPis' && referencedCardId === 'CWM062_BackyardWell'
    && ts.isBinaryExpression(node.parent) && node.parent.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken
}

export function checkCardImplBoundaries(
  files: string[],
  runtimeCards?: readonly RuntimeCardImpl[],
  boardIds: ReadonlySet<string> = new Set(collectBoardActionSpaceIds()),
): CardImplBoundaryResult {
  const violations: CardImplBoundaryViolation[] = []
  const scopeErrors: string[] = []
  let cardSourcesChecked = 0
  let listenerHandlersChecked = 0
  let trailingListenerHandlersChecked = 0
  let listenerFunctionsMutationScanned = 0
  const cardImplSourceIds = new Set<string>()
  for (const file of files) {
    const sourceFile = parseSource(file)
    const cardId = cardIdFromFile(file)
    violations.push(...manualFarmyardUsageFindings(sourceFile, cardId))
    violations.push(...feedingFoodGateFindings(sourceFile, cardId))
    for (const finding of findAnytimeTurnTokenCalls(sourceFile)) {
      violations.push({
        file: sourceFile.fileName,
        line: finding.line,
        cardId,
        kind: 'anytime-turn-token',
        message: anytimeTurnTokenMessage(finding.callee),
      })
    }
    const aliases = collectConstCardAliases(sourceFile, cardId)
    const reaches = collectReachCardIds(sourceFile, aliases)

    let sourcesInFile = 0
    const countScope = (node: ts.Node): void => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
        const id = node.name.text
        if (isCardSourceDeclaration(node, id)) {
          sourcesInFile += 1
          cardSourcesChecked += 1
        }
        if (isCardImplSourceDeclaration(node, id)) {
          if (cardImplSourceIds.has(id)) scopeErrors.push('duplicate Card Source: ' + id)
          cardImplSourceIds.add(id)
        }
      }
      ts.forEachChild(node, countScope)
    }
    countScope(sourceFile)
    if (sourcesInFile === 0) scopeErrors.push('found 0 Card Sources for 1 production card files')

    const visit = (node: ts.Node): void => {
      if (
        (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
        isForbiddenReference(cardId, node.text) &&
        !isInsideAllowedProperty(node) &&
        !isInsideConstAliasDeclaration(node, aliases) &&
        !isAllowedNamedPrintedTargetReference(node, cardId, node.text, reaches)
      ) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
        violations.push({
          file,
          line: line + 1,
          cardId,
          referencedCardId: node.text,
          kind: 'cross-card-reference',
          message: `runtime reference to ${node.text}`,
        })
      }
      if (
        ts.isIdentifier(node) &&
        aliases.has(node.text) &&
        !isInsideAllowedProperty(node) &&
        !isAliasDeclarationName(node, aliases)
      ) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
        for (const referencedCardId of aliases.get(node.text)!) {
          if (isAllowedNamedPrintedTargetReference(node, cardId, referencedCardId, reaches)) continue
          violations.push({
            file,
            line: line + 1,
            cardId,
            referencedCardId,
            kind: 'cross-card-reference',
            message: `runtime reference to ${referencedCardId}`,
          })
        }
      }
      ts.forEachChild(node, visit)
    }

    visit(sourceFile)
  }
  if (files.length === 0) scopeErrors.push('no production card files scanned')
  if (runtimeCards !== undefined) {
    if (runtimeCards.length === 0) scopeErrors.push('no production card implementations scanned')
    const runtimeCardIds = new Set(runtimeCards.map((card) => card.cardId))
    const missingRuntimeCards = [...cardImplSourceIds].filter((cardId) => !runtimeCardIds.has(cardId))
    const unexpectedRuntimeCards = [...runtimeCardIds].filter((cardId) => !cardImplSourceIds.has(cardId))
    if (missingRuntimeCards.length > 0 || unexpectedRuntimeCards.length > 0) {
      scopeErrors.push(
        `runtime Card Impl scope mismatch: missing ${missingRuntimeCards.join(', ') || 'none'}; `
        + `unexpected ${unexpectedRuntimeCards.join(', ') || 'none'}`,
      )
    }
    for (const card of runtimeCards) {
      for (const listener of card.listeners ?? []) {
        const contractError = auditListenerContractError(listener, boardIds)
        if (contractError) violations.push({
          file: card.file, cardId: card.cardId, kind: 'listener-subscription-contract', message: contractError,
          listenerId: listener.id, phases: listener.phases, targets: listener.actions ?? listener.actionSpaces ?? listener.events,
        })
        for (const [role, fn] of [['handler', listener.handler], ['deriveCardCostCandidate', listener.deriveCardCostCandidate]] as const) {
          if (typeof fn !== 'function') continue
          const mutationViolations = collectListenerStateMutationViolations(fn, card.file, card.cardId, listener.id, role)
          if (!mutationViolations) {
            scopeErrors.push(`cannot parse listener ${role} ${card.cardId}:${listener.id}`)
            continue
          }
          listenerFunctionsMutationScanned += 1
          violations.push(...mutationViolations)
        }
        if (typeof listener.handler !== 'function') continue
        listenerHandlersChecked += 1
        if (!Array.isArray(listener.phases) || !listener.phases.some((phase) => TRAILING_PHASES.has(phase))) continue
        trailingListenerHandlersChecked += 1
        const handlerViolations = collectTrailingPlayedCountViolations(
          listener.handler,
          card.file,
          card.cardId,
          listener.id,
        )
        if (!handlerViolations) {
          scopeErrors.push(`cannot parse trailing listener ${card.cardId}:${listener.id}`)
          continue
        }
        violations.push(...handlerViolations)
      }
    }
    if (runtimeCards.length > 0 && listenerHandlersChecked === 0) {
      scopeErrors.push('no card listener handlers scanned')
    }
    if (runtimeCards.length > 0 && trailingListenerHandlersChecked === 0) {
      scopeErrors.push('no trailing card listener handlers scanned')
    }
    if (runtimeCards.length > 0 && listenerFunctionsMutationScanned === 0) {
      scopeErrors.push('no card listener functions scanned for state mutation')
    }
  }
  return {
    violations,
    filesChecked: files.length,
    cardSourcesChecked,
    listenerHandlersChecked,
    trailingListenerHandlersChecked,
    listenerFunctionsMutationScanned,
    scopeErrors,
  }
}

const cardDirectories = ['A', 'B', 'C', 'D', 'E', 'M', 'major', 'community', 'helpers', '__stubs__']

export function walkProductionCardFiles(repoRoot: string): string[] {
  const cardsRoot = path.join(repoRoot, 'shared/cards')
  for (const directory of cardDirectories) {
    const root = path.join(cardsRoot, directory)
    if (!walkSourceFiles(root).some(file => !isTestFile(file))) throw new Error(`empty production source root: ${root}`)
  }
  return walkSourceFiles(cardsRoot).filter(file => {
    if (isTestFile(file)) return false
    const source = parseSource(file)
    let hasSource = false
    const visit = (node: ts.Node): void => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && isCardSourceDeclaration(node, node.name.text)) hasSource = true
      ts.forEachChild(node, visit)
    }
    visit(source)
    if (hasSource && !file.endsWith('.ts')) throw new Error('unsupported Card Source extension: ' + file)
    return hasSource || NON_MAJOR_CARD_ID_RE.test(cardIdFromFile(file))
  })
}

export function walkProductionFieldBoundaryFiles(repoRoot: string): string[] {
  const cardsRoot = path.join(repoRoot, 'shared/cards')
  for (const directory of cardDirectories) {
    const root = path.join(cardsRoot, directory)
    if (!walkSourceFiles(root).some(file => !isTestFile(file))) throw new Error(`empty production source root: ${root}`)
  }
  return walkSourceFiles(cardsRoot).filter(file => !isTestFile(file) && !path.relative(cardsRoot, file).startsWith('__stubs__/'))

}

async function scanCardImplBoundaries(repoRoot: string, options: { report?: string; warnOnly?: boolean }): Promise<void> {
  const values = options
  const warnOnly = options.warnOnly === true
  const files = walkProductionCardFiles(repoRoot)
  const fieldBoundaryFiles = walkProductionFieldBoundaryFiles(repoRoot)
  const { ALL_CARD_IMPLS }: typeof import('../shared/cards/register-all') = await import(pathToFileURL(path.join(repoRoot, 'shared/cards/register-all.ts')).href)
  const sourceFilesById = new Map<string, string>()
  for (const file of files) {
    const visit = (node: ts.Node): void => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && isCardSourceDeclaration(node, node.name.text)) sourceFilesById.set(node.name.text, file)
      ts.forEachChild(node, visit)
    }
    visit(parseSource(file))
  }
  const runtimeCards = Object.entries(ALL_CARD_IMPLS).map(([cardId, impl]): RuntimeCardImpl => ({
    cardId,
    file: sourceFilesById.get(cardId) ?? cardId,
    listeners: impl.listeners?.map((listener) => ({
      id: listener.id,
      actions: listener.actions,
      actionSpaces: listener.actionSpaces,
      events: listener.events,
      globalQuery: listener.globalQuery,
      phases: listener.phases,
      handler: listener.handler,
      deriveCardCostCandidate: listener.deriveCardCostCandidate,
    })),
  }))
  const boardIds = new Set(collectBoardActionSpaceIds())
  const result = checkCardImplBoundaries(files, runtimeCards, boardIds)
  for (const id of boardIds) {
    if (isCardListenerAction(id)) result.scopeErrors.push(`board action space '${id}' grants actions subscription permission`)
  }
  const implIds = new Set(runtimeCards.map(card => card.cardId))
  for (const id of getRegisteredPlayerActionSpaceIds()) {
    if (!implIds.has(id)) result.scopeErrors.push(`player action space '${id}' has no scanned Card Impl`)
  }
  const farmWrites = checkFarmWriteBoundaries(repoRoot)
  result.violations.push(...farmWrites.violations.map(violation => ({ ...violation, cardId: '<farm-write-boundary>', kind: 'farm-layout-write' as const })))
  if (fieldBoundaryFiles.length === 0) result.scopeErrors.push('no production field-boundary files scanned')
  result.violations.push(...checkFieldStorageBoundaries(fieldBoundaryFiles))
  if (values.report !== undefined) {
    const { allMinorImprovementCards, allOccupationCards }: typeof import('../shared/cards/catalog') = await import(pathToFileURL(path.join(repoRoot, 'shared/cards/catalog.ts')).href)
    const { majorCardDefinitionsList }: typeof import('../shared/cards/major/generated') = await import(pathToFileURL(path.join(repoRoot, 'shared/cards/major/generated.ts')).href)
    const metadata = new Map([...allMinorImprovementCards, ...allOccupationCards, ...majorCardDefinitionsList]
      .map(card => [card.id, { name: card.name, description: card.desc.join(' ') }]))
    const audit = auditCardListeners(runtimeCards, boardIds, metadata)
    const directory = path.resolve(repoRoot, values.report)
    const excludedFiles = auditReportExcludedFiles(repoRoot, directory)
    const source = { head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim(),
      fingerprint: sourceFingerprint(repoRoot, { excludeFiles: excludedFiles }), excludedFiles }
    writeAuditReport(directory, { status: cardImplBoundaryExitCode(result) === 0 ? 'passed' : 'failed', source, ...result, ...audit }, renderCardListenerAudit(result, audit, source, repoRoot))
    console.log(`[check-card-impl-boundaries] full audit report: ${directory}`)
  }
  if (result.scopeErrors.length > 0) {
    console.warn('[check-card-impl-boundaries] invalid scan scope:')
    for (const error of result.scopeErrors) console.warn(`  ${error}`)
    process.exitCode = 1
    return
  }
  if (result.violations.length === 0) {
    console.log(
      `[check-card-impl-boundaries] checked ${result.cardSourcesChecked} Card Sources in ${result.filesChecked} files, `
      + `${fieldBoundaryFiles.length} field-boundary files, ${farmWrites.filesChecked} farm-write files, ${result.listenerHandlersChecked} listeners, `
      + `${result.trailingListenerHandlersChecked} trailing listeners, `
      + `${result.listenerFunctionsMutationScanned} listener functions for state mutation; `
      + 'no boundary violations found',
    )
    process.exitCode = 0
    return
  }

  console.warn(`[check-card-impl-boundaries] ${result.violations.length} boundary violation(s):`)
  for (const violation of result.violations) {
    const file = path.relative(repoRoot, violation.file)
    const location = violation.line === undefined ? file : `${file}:${violation.line}`
    console.warn(
      `  ${location} ${violation.cardId}: ${violation.message}`,
    )
  }
  if (warnOnly) console.warn('[check-card-impl-boundaries] warn-only mode enabled')
  process.exitCode = cardImplBoundaryExitCode(result, { warnOnly })
}

function auditReportExcludedFiles(repoRoot: string, directory: string): string[] {
  return ['audit.json', 'audit.md', 'audit.json.tmp', 'audit.md.tmp'].map(file =>
    path.relative(repoRoot, path.join(directory, file)).split(path.sep).join('/'))
}

function writeAuditReport(directory: string, report: object, markdown: string): void {
  fs.mkdirSync(directory, { recursive: true })
  for (const [file, content] of [['audit.json', JSON.stringify(report, null, 2) + '\n'], ['audit.md', markdown]] satisfies [string, string][]) {
    const temporary = path.join(directory, `${file}.tmp`)
    fs.writeFileSync(temporary, content)
    fs.renameSync(temporary, path.join(directory, file))
  }
}

export async function runCardImplBoundaryCheck(repoRoot: string, options: { report?: string; warnOnly?: boolean } = {}): Promise<void> {
  const directory = options.report === undefined ? undefined : path.resolve(repoRoot, options.report)
  let source: { head?: string; fingerprint?: string; excludedFiles?: string[] } | undefined
  if (directory) {
    writeAuditReport(directory, { status: 'running' }, 'Card listener audit is running.\n')
  }
  try {
    if (directory) {
      source = {}
      source.head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
      source.excludedFiles = auditReportExcludedFiles(repoRoot, directory)
      source.fingerprint = sourceFingerprint(repoRoot, { excludeFiles: source.excludedFiles })
    }
    await scanCardImplBoundaries(repoRoot, options)
  } catch (error) {
    if (directory) {
      const message = error instanceof Error ? error.message : String(error)
      writeAuditReport(directory, { status: 'failed', source, error: message }, `Card listener audit failed before completion.\n\n${message}\n`)
    }
    throw error
  }
}

async function runCli(): Promise<void> {
  const repoRoot = path.resolve(__dirname, '..')
  const args = process.argv.slice(2).filter((arg, index) => !(index === 0 && arg === '--'))
  const { values } = parseArgs({ args, options: { 'warn-only': { type: 'boolean' }, report: { type: 'string' } } })
  await runCardImplBoundaryCheck(repoRoot, { report: values.report, warnOnly: values['warn-only'] })
}

if (process.argv[1] && process.argv[1].endsWith('check-card-impl-boundaries.ts')) {
  void runCli().catch((error: unknown) => {
    console.error(error)
    process.exit(1)
  })
}
