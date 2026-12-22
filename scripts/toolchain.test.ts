// Keeps the repository on one toolchain: Bun lints, formats and tests it. Each
// check here is a way the old tools, or an unpinned Bun, could come back.
import { $ } from 'bun'
import { expect, test } from 'bun:test'
import { join } from 'node:path'

const ROOT = join(import.meta.dir, '..')
const read = (path: string) => Bun.file(join(ROOT, path)).text()
const tracked: string[] = []
for (const path of (
  await $`git ls-files --cached --others --exclude-standard`.cwd(ROOT).text()
).split('\n'))
  if (path && (await Bun.file(join(ROOT, path)).exists())) tracked.push(path)

const RETIRED = /^(?:uncheck|oxlint|oxfmt|eslint|prettier|biome|@biomejs\/)/
const RETIRED_COMMAND =
  /(?:^|\s|\.bin\/)(?:uncheck|oxlint|oxfmt|eslint|prettier|biome)(?:\s|$)/

/** Problems with the lint and format calls in one shell command. */
function commandProblems(command: string): string[] {
  const problems: string[] = []
  for (const part of command.split(/&&|\|\||[;|\n]/)) {
    if (RETIRED_COMMAND.test(part)) problems.push(`retired: ${part.trim()}`)
    if (/\bbun (?:lint|fmt)\b/.test(part) && !part.includes('--no-script'))
      problems.push(`missing --no-script: ${part.trim()}`)
  }
  return problems
}

test('the command check itself catches what it is for', () => {
  expect(commandProblems('bun lint --no-script --threads=4')).toEqual([])
  expect(commandProblems('bun run lint --fix && bun run format')).toEqual([])
  expect(commandProblems('bun fmt')).toHaveLength(1)
  expect(commandProblems('bun run x && oxlint --fix')).toHaveLength(1)
  expect(commandProblems('bunx prettier --check .')).toHaveLength(1)
})

test('no manifest brings back a retired tool or an unsafe command', async () => {
  const manifests = tracked.filter((path) =>
    /(?:^|\/)package\.json$/.test(path),
  )
  expect(manifests).toContain('package.json')
  for (const path of manifests) {
    const manifest = JSON.parse(await read(path)) as Record<
      string,
      Record<string, string> | undefined
    >
    const packages = [
      'dependencies',
      'devDependencies',
      'optionalDependencies',
      'peerDependencies',
    ].flatMap((field) => Object.keys(manifest[field] ?? {}))
    expect([path, packages.filter((name) => RETIRED.test(name))]).toEqual([
      path,
      [],
    ])
    expect([
      path,
      Object.values(manifest.scripts ?? {}).flatMap(commandProblems),
    ]).toEqual([path, []])
  }
})

test('the lint config at the root is the one in force', async () => {
  // Without a config Bun falls back to another rule set and says nothing.
  const configs = tracked.filter((path) =>
    /(?:^|\/)(?:\.oxlintrc\..+|oxlint\.config\..+|\.eslintrc.*|eslint\.config\..+|\.prettierrc.*|prettier\.config\..+|biome\.jsonc?)$/.test(
      path,
    ),
  )
  // A template is what users copy, so it carries its own.
  expect(configs.filter((path) => !path.startsWith('templates/'))).toEqual([
    '.oxlintrc.json',
  ])
  expect(tracked).toContain('.oxfmtrc.json')

  const { rules } =
    await $`${process.execPath} lint --no-script --print-config scripts/toolchain.test.ts`
      .cwd(ROOT)
      .json()
  for (const rule of ['bun:test/valid-expect', 'no-unsafe-optional-chaining'])
    expect([rule, JSON.stringify(rules[rule])]).toEqual([
      rule,
      expect.stringMatching(/error|deny|2/),
    ])
})

test('every workflow runs the pinned Bun', async () => {
  expect((await read('.bun-version')).trim()).toMatch(/^\d+\.\d+\.\d+$/)
  let setups = 0
  for (const path of tracked.filter((path) =>
    /^\.github\/workflows\/.+\.ya?ml$/.test(path),
  )) {
    const workflow = Bun.YAML.parse(await read(path)) as {
      jobs: Record<
        string,
        {
          steps?: {
            uses?: string
            run?: string
            with?: Record<string, string>
          }[]
        }
      >
    }
    for (const step of Object.values(workflow.jobs).flatMap(
      (job) => job.steps ?? [],
    )) {
      expect(commandProblems(step.run ?? '')).toEqual([])
      if (!step.uses?.startsWith('oven-sh/setup-bun')) continue
      setups++
      expect([path, step.with?.['bun-version-file']]).toEqual([
        path,
        '.bun-version',
      ])
    }
  }
  expect(setups).toBeGreaterThan(0)
})
