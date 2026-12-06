import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { bannedComments } from './comment-policy.mjs'

export type CommentBlock = { file: string; startLine: number; endLine: number; ownLine: boolean; text: string }
type Comment = { pos: number; end: number; text: string; startLine: number; endLine: number; ownLine: boolean }

const SOURCE = /\.(?:[cm]?[jt]sx?)$/

function scriptKind(file: string): ts.ScriptKind {
  if (file.endsWith('.tsx')) return ts.ScriptKind.TSX
  if (file.endsWith('.jsx')) return ts.ScriptKind.JSX
  return /\.[cm]?js$/.test(file) ? ts.ScriptKind.JS : ts.ScriptKind.TS
}

function parse(file: string, text: string): ts.SourceFile {
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(file))
}

function comments(source: ts.SourceFile): Comment[] {
  const text = source.text
  const found = new Map<number, ts.CommentRange>()
  const visit = (node: ts.Node) => {
    if (isJsDoc(node)) return
    const children = node.getChildren(source)
    if (children.length && node.kind !== ts.SyntaxKind.EndOfFileToken) return children.forEach(visit)
    for (const range of [...ts.getTrailingCommentRanges(text, node.pos) ?? [], ...ts.getLeadingCommentRanges(text, node.pos) ?? []]) {
      if (!found.has(range.pos)) found.set(range.pos, range)
    }
  }
  visit(source)
  return [...found.values()].sort((a, b) => a.pos - b.pos).map(range => {
    const start = source.getLineAndCharacterOfPosition(range.pos)
    const lineStart = source.getPositionOfLineAndCharacter(start.line, 0)
    return {
      pos: range.pos,
      end: range.end,
      text: text.slice(range.pos, range.end),
      startLine: start.line + 1,
      endLine: source.getLineAndCharacterOfPosition(range.end).line + 1,
      ownLine: text.slice(lineStart, range.pos).trim() === '',
    }
  })
}

export function bannedCommentsIn(file: string, text: string): Comment[] {
  return bannedComments(comments(parse(file, text))) as Comment[]
}

export function commentBlocks(file: string, text: string): CommentBlock[] {
  const blocks: CommentBlock[] = []
  for (const comment of bannedCommentsIn(file, text)) {
    const last = blocks.at(-1)
    if (last && last.ownLine && comment.ownLine && last.text.startsWith('//') && comment.text.startsWith('//') && comment.startLine === last.endLine + 1) {
      last.endLine = comment.endLine
      last.text += `\n${comment.text}`
    } else {
      blocks.push({ file, startLine: comment.startLine, endLine: comment.endLine, ownLine: comment.ownLine, text: comment.text })
    }
  }
  return blocks
}

function emptyJsxContainer(source: ts.SourceFile, comment: Comment): ts.JsxExpression | undefined {
  let match: ts.JsxExpression | undefined
  const visit = (node: ts.Node) => {
    if (node.pos > comment.pos || node.end < comment.end) return
    if (ts.isJsxExpression(node) && !node.expression) match = node
    else ts.forEachChild(node, visit)
  }
  visit(source)
  return match
}

const isJsDoc = (node: ts.Node) => node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode
const insignificantJsx = (node: ts.Node) => (ts.isJsxExpression(node) && !node.expression)
  || (ts.isJsxText(node) && node.containsOnlyTriviaWhiteSpaces && node.text.includes('\n'))

function codeTokens(source: ts.SourceFile): string {
  const tokens: string[] = []
  const visit = (node: ts.Node) => {
    if (isJsDoc(node) || insignificantJsx(node)) return
    const children = node.getChildren(source)
    if (children.length) return children.forEach(visit)
    if (node.kind !== ts.SyntaxKind.EndOfFileToken) tokens.push(`${node.kind}:${node.getText(source)}`)
  }
  visit(source)
  return tokens.join('\n')
}

const isBlank = (line: string | undefined) => line !== undefined && line.trim() === ''
const opens = (line: string | undefined) => line === undefined || /[{([]\s*$/.test(line)
const closes = (line: string | undefined) => line === undefined || /^\s*[})\]]/.test(line)

export function stripComments(file: string, text: string): string {
  const source = parse(file, text)
  const targets = bannedComments(comments(source)) as Comment[]
  if (!targets.length) return text
  const spans: Array<[number, number]> = []
  for (const comment of targets) {
    const container = emptyJsxContainer(source, comment)
    let start = container ? container.getStart(source) : comment.pos
    let end = container ? container.end : comment.end
    const lineStart = text.lastIndexOf('\n', start - 1) + 1
    const nextBreak = text.indexOf('\n', end)
    const lineEnd = nextBreak === -1 ? text.length : nextBreak
    const before = text.slice(lineStart, start)
    const after = text.slice(end, lineEnd)
    if (before.trim() === '' && after.trim() === '') {
      start = lineStart
      end = nextBreak === -1 ? text.length : nextBreak + 1
    } else if (after.trim() === '') {
      start = lineStart + before.trimEnd().length
    } else {
      while (end < lineEnd && /[ \t]/.test(text[end]!)) end += 1
      if (/[)\]},;]/.test(text[end] ?? '')) while (start > lineStart && /[ \t]/.test(text[start - 1]!)) start -= 1
    }
    const previous = spans.at(-1)
    if (previous && start <= previous[1]) previous[1] = Math.max(previous[1], end)
    else spans.push([start, end])
  }
  let output = ''
  let cursor = 0
  const seams: number[] = []
  for (const [start, end] of spans) {
    output += text.slice(cursor, start)
    seams.push(output.length)
    cursor = end
  }
  output += text.slice(cursor)
  const lines = output.split('\n')
  const removable = new Set<number>()
  for (const seam of seams) {
    const line = output.slice(0, seam).split('\n').length - 1
    for (const index of [line - 1, line]) {
      if (!isBlank(lines[index]) || removable.has(index)) continue
      let up = index - 1
      while (removable.has(up)) up -= 1
      if (isBlank(lines[up]) || opens(lines[up]) || closes(lines[index + 1])) removable.add(index)
    }
    let previous = line - 1
    while (removable.has(previous)) previous -= 1
    let next = line
    while (removable.has(next)) next += 1
    if (previous >= 0 && /\{\s*$/.test(lines[previous]!) && /^\s*\}/.test(lines[next] ?? '')) {
      lines[previous] = lines[previous]!.trimEnd() + lines[next]!.trimStart()
      removable.add(next)
    }
  }
  const stripped = lines.filter((_, index) => !removable.has(index)).join('\n').replace(/^\n+/, '')
  if (codeTokens(parse(file, stripped)) !== codeTokens(source)) {
    throw new Error(`${file}: stripping comments would change the code; remove them by hand`)
  }
  return stripped
}

function trackedSources(cwd: string, paths: string[]): string[] {
  return execFileSync('git', ['ls-files', '--', ...(paths.length ? paths : ['.'])], { cwd, encoding: 'utf8' })
    .split('\n').filter(file => SOURCE.test(file))
}

function listing(cwd: string, files: string[]): string {
  const out: string[] = []
  for (const file of files) {
    const text = readFileSync(join(cwd, file), 'utf8')
    const blocks = commentBlocks(file, text)
    if (!blocks.length) continue
    const lines = text.split('\n')
    out.push(`======== FILE ${file}`)
    for (const block of blocks) {
      out.push(`--- ${file}:${block.startLine}-${block.endLine}${block.ownLine ? '' : ' (trailing)'}`)
      for (let line = Math.max(1, block.startLine - 2); line <= Math.min(lines.length, block.endLine + 8); line += 1) {
        const marker = line >= block.startLine && line <= block.endLine ? '>' : ' '
        out.push(`${marker}${String(line).padStart(5)}| ${lines[line - 1]}`)
      }
    }
  }
  return out.join('\n')
}

function main(argv: string[]): void {
  const [command, ...paths] = argv
  const cwd = process.cwd()
  const files = trackedSources(cwd, paths)
  if (command === 'list') {
    process.stdout.write(`${listing(cwd, files)}\n`)
    return
  }
  if (command !== 'strip') throw new Error('Usage: pnpm comments <list|strip> [paths...]')
  const failures: string[] = []
  let changed = 0
  for (const file of files) {
    const text = readFileSync(join(cwd, file), 'utf8')
    try {
      const stripped = stripComments(file, text)
      if (stripped === text) continue
      writeFileSync(join(cwd, file), stripped)
      changed += 1
    } catch (error) {
      failures.push((error as Error).message)
    }
  }
  process.stdout.write(`Stripped comments from ${changed} file(s).\n`)
  if (failures.length) {
    process.stderr.write(`${failures.join('\n')}\n`)
    process.exitCode = 1
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2))
