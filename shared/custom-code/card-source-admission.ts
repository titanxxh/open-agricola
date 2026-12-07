import ts from 'typescript'

export const CARD_SOURCE_DIRECTORY = 'shared/cards/community'
const DEFINERS = { defineMinorCard: 'minor', defineOccupationCard: 'occupation' } as const
const IMPORTABLE_DIRECTORIES = new Set(['actions', 'contract', 'domain', 'engine', 'events', 'moor', 'parents', 'seasons', 'session', 'utils'])
const FORBIDDEN_ANYTIME_TURN_TOKEN_CALLS = new Set(['readTurnScopeToken', 'isUsedThisTurn', 'markUsedThisTurnLeaf'])

export type AnytimeTurnTokenFinding = { line: number; callee: string }

export const anytimeTurnTokenMessage = (callee: string): string =>
  `anytime listener must not call ${callee}(): Turn Scope is closed while the session is idle on a player's turn; check state.roundPhase === 'work' && state.players[state.currentPlayerIndex]?.id === player.id (or use isUsedThisTurnOrGap for once-per-turn limits)`

const unwrapExpr = (expr: ts.Expression): ts.Expression => {
  let current = expr
  while (ts.isParenthesizedExpression(current) || ts.isAsExpression(current) || ts.isSatisfiesExpression(current) || ts.isTypeAssertionExpression(current)) {
    current = current.expression
  }
  return current
}

const propNameText = (name: ts.PropertyName): string | null =>
  ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name) ? name.text : null

const arrayIncludesAnytime = (expr: ts.Expression, moduleDecls: ReadonlyMap<string, ts.Node>, seen = new Set<string>()): boolean => {
  const unwrapped = unwrapExpr(expr)
  if (ts.isArrayLiteralExpression(unwrapped)) {
    return unwrapped.elements.some(element => {
      if (ts.isSpreadElement(element)) return false
      const item = unwrapExpr(element)
      return (ts.isStringLiteral(item) || ts.isNoSubstitutionTemplateLiteral(item)) && item.text === 'anytime'
    })
  }
  if (ts.isIdentifier(unwrapped) && !seen.has(unwrapped.text)) {
    const decl = moduleDecls.get(unwrapped.text)
    if (decl && ts.isVariableDeclaration(decl) && decl.initializer) {
      return arrayIncludesAnytime(decl.initializer, moduleDecls, new Set([...seen, unwrapped.text]))
    }
  }
  return false
}

export function findAnytimeTurnTokenCalls(source: ts.SourceFile): AnytimeTurnTokenFinding[] {
  const moduleDecls = new Map<string, ts.Node>()
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name) moduleDecls.set(statement.name.text, statement)
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) moduleDecls.set(declaration.name.text, declaration)
      }
    }
  }

  const findings: AnytimeTurnTokenFinding[] = []
  const reported = new Set<string>()
  const inspectTree = (root: ts.Node, visited: Set<ts.Node>): void => {
    if (visited.has(root)) return
    visited.add(root)
    const walk = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        const callee = ts.isIdentifier(node.expression) ? node.expression.text
          : ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text
            : null
        if (callee && FORBIDDEN_ANYTIME_TURN_TOKEN_CALLS.has(callee)) {
          const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1
          const key = `${line}:${callee}`
          if (!reported.has(key)) {
            reported.add(key)
            findings.push({ line, callee })
          }
        }
      }
      if (ts.isIdentifier(node)) {
        const helper = moduleDecls.get(node.text)
        if (helper && !(helper.pos <= root.pos && root.end <= helper.end)) {
          inspectTree(helper, visited)
        }
      }
      ts.forEachChild(node, walk)
    }
    walk(root)
  }

  const visit = (node: ts.Node): void => {
    if (ts.isObjectLiteralExpression(node)) {
      let hasAnytimePhase = false
      let handlerNode: ts.Node | undefined
      for (const prop of node.properties) {
        const name = prop.name ? propNameText(prop.name) : null
        if (name === 'phases' && ts.isPropertyAssignment(prop) && arrayIncludesAnytime(prop.initializer, moduleDecls)) {
          hasAnytimePhase = true
        } else if (name === 'handler') {
          if (ts.isPropertyAssignment(prop)) handlerNode = prop.initializer
          else if (ts.isMethodDeclaration(prop)) handlerNode = prop
          else if (ts.isShorthandPropertyAssignment(prop)) handlerNode = moduleDecls.get(prop.name.text)
        }
      }
      if (hasAnytimePhase && handlerNode) {
        const visited = new Set<ts.Node>()
        const resolved = ts.isIdentifier(handlerNode) ? (moduleDecls.get(handlerNode.text) ?? handlerNode) : handlerNode
        inspectTree(resolved, visited)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return findings
}

export type NativeCardSourceAdmission =
  | { valid: true; errors: []; cardType: 'minor' | 'occupation'; meta: Record<string, unknown> }
  | { valid: false; errors: string[] }

const definerOf = (call: ts.Expression): keyof typeof DEFINERS | undefined => {
  if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression)) return undefined
  return call.expression.text in DEFINERS ? call.expression.text as keyof typeof DEFINERS : undefined
}

const exportedCards = (file: ts.SourceFile) => file.statements.flatMap(statement =>
  ts.isVariableStatement(statement) && statement.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword)
    ? statement.declarationList.declarations.flatMap(declaration =>
      ts.isIdentifier(declaration.name) && declaration.initializer && definerOf(declaration.initializer)
        ? [{ name: declaration.name.text, call: declaration.initializer as ts.CallExpression }] : [])
    : [])

export function nativeCardId(source: string): string | undefined {
  return exportedCards(ts.createSourceFile('card.ts', source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS))[0]?.name
}

export const LEGACY_CARD_SOURCE_MESSAGE = 'This ability uses the retired CARD_DEF / CARD_IMPL sandbox format. Regenerate it as a Card Source module: export const <CARD_ID> = defineMinorCard({ meta, impl }) or defineOccupationCard({ meta, impl }).'

export function isNativeCardSource(source: string): boolean {
  return nativeCardId(source) !== undefined
}

export function resolveCardImportPath(specifier: string): string | null {
  if (!specifier.startsWith('.')) return null
  const parts: string[] = []
  for (const part of `${CARD_SOURCE_DIRECTORY}/${specifier}`.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') { if (!parts.length) return null; parts.pop() } else parts.push(part)
  }
  const path = parts.join('/')
  if (/(?:^|\/)(?:__tests__|__stubs__|__fixtures__|fixtures)(?:\/|$)/.test(path)) return null
  const [, top, ...rest] = path.split('/')
  if (path.split('/')[0] !== 'shared' || !top) return null
  if (top === 'cards') return rest.length === 1 || ['helpers', 'action'].includes(rest[0]!) ? path : null
  return IMPORTABLE_DIRECTORIES.has(top) && rest.length > 0 ? path : null
}

function staticValue(expr: ts.Expression, constants: Map<string, ts.Expression>, at: string, seen: ReadonlySet<string> = new Set()): unknown {
  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) return expr.text
  if (ts.isNumericLiteral(expr)) return Number(expr.text)
  if (ts.isPrefixUnaryExpression(expr) && expr.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(expr.operand)) return -Number(expr.operand.text)
  if (expr.kind === ts.SyntaxKind.TrueKeyword) return true
  if (expr.kind === ts.SyntaxKind.FalseKeyword) return false
  if (expr.kind === ts.SyntaxKind.NullKeyword) return null
  if (ts.isParenthesizedExpression(expr) || ts.isAsExpression(expr) || ts.isSatisfiesExpression(expr) || ts.isTypeAssertionExpression(expr)) {
    return staticValue(expr.expression, constants, at, seen)
  }
  if (ts.isIdentifier(expr)) {
    const initializer = constants.get(expr.text)
    if (!initializer || seen.has(expr.text)) throw new Error(`${at}: '${expr.text}' must be a top-level constant with a literal value`)
    return staticValue(initializer, constants, at, new Set([...seen, expr.text]))
  }
  if (ts.isArrayLiteralExpression(expr)) {
    return expr.elements.map((element, index) => {
      if (ts.isSpreadElement(element)) throw new Error(`${at}[${index}]: spread is not statically readable`)
      return staticValue(element, constants, `${at}[${index}]`, seen)
    })
  }
  if (ts.isObjectLiteralExpression(expr)) {
    const value: Record<string, unknown> = {}
    for (const property of expr.properties) {
      if (!ts.isPropertyAssignment(property) || ts.isComputedPropertyName(property.name)) {
        throw new Error(`${at}: only plain properties are statically readable`)
      }
      const key = ts.isIdentifier(property.name) || ts.isStringLiteral(property.name) || ts.isNumericLiteral(property.name)
        ? property.name.text : property.name.getText()
      value[key] = staticValue(property.initializer, constants, `${at}.${key}`, seen)
    }
    return value
  }
  throw new Error(`${at}: must be a literal value (strings, numbers, booleans, arrays and objects)`)
}

export function admitNativeCardSource(source: string, cardId: string): NativeCardSourceAdmission {
  const file = ts.createSourceFile(`${CARD_SOURCE_DIRECTORY}/${cardId}.ts`, source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS)
  const errors: string[] = []
  const syntax = (file as ts.SourceFile & { parseDiagnostics?: ts.Diagnostic[] }).parseDiagnostics ?? []
  for (const diagnostic of syntax) errors.push(`Syntax error: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')}`)
  const constants = new Map<string, ts.Expression>()
  for (const statement of file.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      if (!resolveCardImportPath(statement.moduleSpecifier.text)) {
        errors.push(`Import '${statement.moduleSpecifier.text}' must be a relative path to a shared engine module or card helper, not another card or a test (the file lives at ${CARD_SOURCE_DIRECTORY}/${cardId}.ts)`)
      }
    } else if (ts.isExportDeclaration(statement) || ts.isExportAssignment(statement)) {
      errors.push('Export only the card: export const <CARD_ID> = defineMinorCard(...) or defineOccupationCard(...)')
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name) && declaration.initializer) constants.set(declaration.name.text, declaration.initializer)
      }
    }
  }
  const cards = exportedCards(file)
  const exportedNames = file.statements.flatMap(statement => ts.isVariableStatement(statement)
    && statement.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword)
    ? statement.declarationList.declarations.map(declaration => declaration.name.getText()) : [])
  if (cards.length !== 1 || exportedNames.length !== 1) {
    errors.push(`Declare exactly one export: export const ${cardId} = defineMinorCard({ meta, impl }) or defineOccupationCard({ meta, impl })`)
    return { valid: false, errors }
  }
  const [card] = cards
  if (card!.name !== cardId) errors.push(`The exported card must be named ${cardId}`)
  const input = card!.call.arguments[0]
  const metaProperty = input && ts.isObjectLiteralExpression(input)
    ? input.properties.find((property): property is ts.PropertyAssignment => ts.isPropertyAssignment(property) && property.name.getText() === 'meta')
    : undefined
  if (!metaProperty) {
    errors.push(`${cardId} must be defined with an object literal { meta, impl }`)
    return { valid: false, errors }
  }
  if (!ts.isObjectLiteralExpression(metaProperty.initializer)) {
    errors.push('meta must be written inline as an object literal')
    return { valid: false, errors }
  }
  let meta: Record<string, unknown> | undefined
  try {
    const value = staticValue(metaProperty.initializer, constants, 'meta')
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('meta: must be an object')
    meta = value as Record<string, unknown>
  } catch (error) { errors.push(error instanceof Error ? error.message : String(error)) }
  if (meta) {
    if (meta.id !== cardId) errors.push(`meta.id must be '${cardId}'`)
    if (typeof meta.name !== 'string' || !meta.name.trim()) errors.push('meta.name must be a non-empty string')
    if (meta.deck !== 'community') errors.push("meta.deck must be 'community'")
    if (!Array.isArray(meta.desc) || !meta.desc.every(line => typeof line === 'string')) errors.push('meta.desc must be an array of strings')
  }
  for (const finding of findAnytimeTurnTokenCalls(file)) {
    errors.push(`Line ${finding.line}: ${anytimeTurnTokenMessage(finding.callee)}`)
  }
  if (errors.length || !meta) return { valid: false, errors }
  return { valid: true, errors: [], cardType: DEFINERS[definerOf(card!.call)!], meta }
}
