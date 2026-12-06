#!/usr/bin/env tsx
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/** `feat:` / `fix:` / `refactor:` / `docs:` for people and agents; `build(deps…):` for Dependabot. */
export const COMMIT_TITLE = /^(?:(?:feat|fix|refactor|docs)(?:\([\w./-]+\))?!?|build\(deps(?:-dev)?\)): \S/
const CJK = /[\u3000-\u303f\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/

export type CommitRecord = { sha: string; parents: string[]; subject: string }
export type CommitTitleFinding = { sha: string; subject: string; reason: string }

export const checkCommits = (commits: readonly CommitRecord[]): CommitTitleFinding[] => commits.flatMap((commit) => {
  const reasons = [
    commit.parents.length > 1 ? 'merge commit; rebase onto main instead of merging' : '',
    COMMIT_TITLE.test(commit.subject) ? '' : 'title must start with feat:, fix:, refactor: or docs:',
    CJK.test(commit.subject) ? 'title must be English' : '',
  ].filter(Boolean)
  return reasons.map((reason) => ({ sha: commit.sha, subject: commit.subject, reason }))
})

export const readCommits = (base: string, head: string, cwd = process.cwd()): CommitRecord[] =>
  execFileSync('git', ['log', '--format=%H%x00%P%x00%s', `${base}..${head}`], { cwd, encoding: 'utf8' })
    .split('\n').filter(Boolean).map((line) => {
      const [sha = '', parents = '', subject = ''] = line.split('\0')
      return { sha, parents: parents.split(' ').filter(Boolean), subject }
    })

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [base, head = 'HEAD'] = process.argv.slice(2)
  if (!base) {
    console.error('usage: tsx scripts/check-commit-titles.ts <base> [head]')
    process.exit(2)
  }
  const commits = readCommits(base, head)
  const findings = checkCommits(commits)
  for (const finding of findings) console.error(`${finding.sha.slice(0, 12)} ${finding.subject}\n  ${finding.reason}`)
  console.log(`[commit-titles] checked ${commits.length} commit(s); ${findings.length} violation(s)`)
  process.exitCode = findings.length ? 1 : 0
}
