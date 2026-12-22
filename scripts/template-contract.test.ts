import { expect, test } from 'bun:test'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import templatePackage from '../templates/tanstack-start-saas/package.json'

const root = join(import.meta.dir, '../templates/tanstack-start-saas')

test('SaaS template exposes the Bunderstack deployment contract', () => {
  expect(templatePackage.bunderstack.entry).toBe('src/bunderstack/backend.ts')
  expect(templatePackage.scripts).toMatchObject({
    // A fresh local database starts from the template's seed.
    dev: 'BUNDERSTACK_SEED=1 bun --bun vite dev',
    typecheck: 'tsc --noEmit',
    blueprint: 'bun ../../packages/bunderstack/src/cli.ts blueprint',
    'blueprint:check':
      'bun ../../packages/bunderstack/src/cli.ts blueprint --check',
  })
})

test('SaaS template contains all required routes and deployment files', () => {
  const files = [
    'src/bunderstack/backend.ts',
    'src/bunderstack/index.ts',
    'src/server.ts',
    'src/routes/api/$.tsx',
    '.env.example',
    'README.md',
    'bunderstack.blueprint.yaml',
    'src/routes/index.tsx',
    'src/routes/app/route.tsx',
    'src/routes/app/index.tsx',
    'src/routes/admin/route.tsx',
    'src/routes/admin/index.tsx',
  ]

  for (const file of files) {
    expect(existsSync(join(root, file))).toBe(true)
  }
})

test('SaaS template separates declaration from runtime startup', () => {
  const backend = readFileSync(
    join(root, 'src/bunderstack/backend.ts'),
    'utf-8',
  )
  const runtime = readFileSync(join(root, 'src/bunderstack/index.ts'), 'utf-8')

  expect(backend).toContain('bunderstack({')
  expect(backend).not.toContain('.start(')
  expect(runtime).toContain('backend.start(')
})

test('SaaS template installs what it needs outside the workspace', () => {
  // Inside it the root's packages hide a missing one.
  const { peerDependencies } = JSON.parse(
    readFileSync(
      join(root, '../../packages/bunderstack/package.json'),
      'utf-8',
    ),
  )
  expect(templatePackage.dependencies['@orpc/tanstack-query']).toBe(
    peerDependencies['@orpc/tanstack-query'],
  )
  expect(templatePackage.devDependencies).toHaveProperty('@types/bun')
})

test('SaaS template README documents setup commands', () => {
  const readme = readFileSync(join(root, 'README.md'), 'utf-8')
  expect(readme).toContain('bun install')
  expect(readme).toContain('bun run dev')
  expect(readme).toContain('bun run db:generate')
  expect(readme).toContain('bun run blueprint:check')
})

test('SaaS template ships editable style defaults and staged commit checks', () => {
  expect(templatePackage.scripts).toMatchObject({
    check:
      'bun lint --no-script && bun fmt --no-script --check && tsc --noEmit',
    fix: 'bun lint --no-script --fix && bun fmt --no-script',
    prepare: '[ ! -e .git ] || git config core.hooksPath .githooks || true',
  })
  // Git skips a hook that is not executable.
  expect(statSync(join(root, '.githooks/pre-commit')).mode & 0o111).not.toBe(0)
  expect(readFileSync(join(root, '.bun-version'), 'utf-8')).toBe(
    readFileSync(join(root, '../../.bun-version'), 'utf-8'),
  )
  // What the skill hands to a new app is what the template has.
  const skill = join(
    root,
    '../../.agents/skills/creating-bunderstack-apps/references',
  )
  for (const [copy, original] of [
    ['oxlintrc.json', '.oxlintrc.json'],
    ['oxfmtrc.json', '.oxfmtrc.json'],
    ['pre-commit', '.githooks/pre-commit'],
  ] as const)
    expect(readFileSync(join(skill, copy), 'utf-8')).toBe(
      readFileSync(join(root, original), 'utf-8'),
    )
  // The template has its own files to skip; the style is the workspace's.
  const style = (path: string) => {
    const { ignorePatterns: _, ...config } = JSON.parse(
      readFileSync(path, 'utf-8'),
    )
    return config
  }
  expect(style(join(root, '.oxfmtrc.json'))).toEqual(
    style(join(root, '../../.oxfmtrc.json')),
  )
  const readme = readFileSync(join(root, 'README.md'), 'utf-8')
  expect(readme).toContain('bun run check')
  expect(readme).toContain('bun run fix')
  expect(readme).toContain('bun run prepare')
})
