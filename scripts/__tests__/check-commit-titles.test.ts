import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkCommits, readCommits } from '../check-commit-titles'

const commit = (subject: string, parents = ['p']) => ({ sha: 'a'.repeat(40), parents, subject })
const dirs: string[] = []
afterEach(() => dirs.splice(0).forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })))

describe('commit titles', () => {
  it.each([
    'feat: implement Classic WM Ram',
    'fix: keep the Ram fee payable with crops',
    'refactor(cards): share the breed leaf',
    'docs: drop restated commands',
    'build(deps): bump ws from 8.23.0 to 8.23.1',
    'build(deps-dev): bump the dev-dependencies group',
  ])('accepts %s', (subject) => expect(checkCommits([commit(subject)])).toEqual([]))

  it.each([
    ['chore: tidy', 'title must start'],
    ['Implement Ram', 'title must start'],
    ['feat:missing space', 'title must start'],
    ['fix: 修复公羊喂养', 'English'],
  ])('rejects %s', (subject, reason) => {
    expect(checkCommits([commit(subject)])).toEqual([expect.objectContaining({ reason: expect.stringContaining(reason) })])
  })

  it('rejects merge commits in the range', () => {
    expect(checkCommits([commit('fix: merge main', ['p1', 'p2'])])).toEqual([expect.objectContaining({ reason: expect.stringContaining('rebase') })])
  })

  it('reads subjects and parents from git', () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'commit-titles-')); dirs.push(cwd)
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd, encoding: 'utf8' }).trim()
    git('init', '-q', '-b', 'main')
    git('commit', '-q', '--allow-empty', '-m', 'feat: base')
    const base = git('rev-parse', 'HEAD')
    git('commit', '-q', '--allow-empty', '-m', 'wip')
    expect(readCommits(base, 'HEAD', cwd)).toEqual([expect.objectContaining({ subject: 'wip', parents: [base] })])
  })
})
