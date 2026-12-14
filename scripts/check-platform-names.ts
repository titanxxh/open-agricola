import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { globSync } from 'glob'

const name = /board[ _-]?game[ _-]?arena/i
const abbreviation = /(?:(?<![A-Za-z0-9])[Bb][Gg][Aa]|B(?:GA|ga))(?![a-z0-9])/
const encodedData = /("data"\s*:\s*"|;base64,|sha(?:256|384|512)-)[A-Za-z0-9+/]{43,}={0,2}/g

export const hasPlatformName = (value: string) => name.test(value) || abbreviation.test(value)

function sourcePaths(root: string): string[] {
  if (!existsSync(join(root, '.git'))) {
    return globSync('**/*', {
      cwd: root, nodir: true, dot: true,
      ignore: ['**/node_modules/**', '**/dist/**', '**/.build/**', '**/output/**', '**/.worktree/**'],
    })
  }
  return execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
  }).split('\0').filter(Boolean)
}

export function checkPlatformNames(root: string, pr?: { title?: string; body?: string | null }): string[] {
  const findings: string[] = []
  const check = (label: string, text: string) => {
    if (!hasPlatformName(text)) return
    text.split('\n').forEach((line, index) => {
      if (hasPlatformName(line)) findings.push(`${label}:${index + 1}`)
    })
  }
  for (const file of sourcePaths(root)) {
    if (hasPlatformName(file)) findings.push(`${file} (path)`)
    const path = join(root, file)
    if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) continue
    const bytes = readFileSync(path)
    if (!bytes.includes(0)) check(file, bytes.toString('utf8').replace(encodedData, '$1'))
  }
  check('PR title', pr?.title ?? '')
  check('PR body', pr?.body ?? '')
  return findings
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const event = process.env.GITHUB_EVENT_PATH
  const pr = event && process.env.GITHUB_EVENT_NAME === 'pull_request'
    ? JSON.parse(readFileSync(event, 'utf8')).pull_request
    : undefined
  const findings = checkPlatformNames(process.cwd(), pr)
  for (const location of findings) console.error(`${location} — remove the external platform name`)
  console.log(`[platform-names] ${findings.length} violation(s)`)
  if (findings.length) process.exitCode = 1
}
