import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const hooksDir = resolve(__dirname, '../.githooks')

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' })
}

describe('pre-push hook', () => {
  let root: string
  let work: string

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), '3red-hook-'))
    const remote = join(root, 'remote.git')
    work = join(root, 'work')
    git(root, 'init', '--bare', '-q', remote)
    git(root, 'init', '-q', '-b', 'main', work)
    git(work, 'config', 'user.name', 'test')
    git(work, 'config', 'user.email', 'test@example.invalid')
    git(work, 'config', 'core.hooksPath', hooksDir)
    git(work, 'commit', '-q', '--allow-empty', '-m', 'init')
    git(work, 'remote', 'add', 'origin', remote)
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  it('refuses a push to main', () => {
    const push = spawnSync('git', ['push', 'origin', 'HEAD:main'], { cwd: work, encoding: 'utf8' })

    expect(push.status).not.toBe(0)
    expect(push.stderr).toContain('Direct pushes to main are refused')
  })

  it('allows a push to a feature branch', () => {
    const push = spawnSync('git', ['push', 'origin', 'HEAD:refs/heads/feat/1-x'], {
      cwd: work,
      encoding: 'utf8'
    })

    expect(push.status).toBe(0)
  })
})
