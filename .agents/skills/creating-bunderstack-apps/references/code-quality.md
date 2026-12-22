# New-project code quality

Use the same defaults for standalone APIs, browser apps, and full SaaS apps.
Bun 1.5 or newer lints and formats; check `bun --version` and run
`bun upgrade` if it is older. TypeScript is the only tool to install:

```sh
bun add -d typescript@^5.8.0
```

Copy these into the project's Git root. They are project-owned copies, not
shared presets: the app can change them freely.

- [the lint config](oxlintrc.json) to `.oxlintrc.json`
- [the formatting config](oxfmtrc.json) to `.oxfmtrc.json`
- [the commit hook](pre-commit) to `.githooks/pre-commit`, then
  `chmod +x .githooks/pre-commit`: Git skips a hook it cannot execute

Bun reads both configs itself. Do not leave them out: without them it uses
another rule set and another style, and says nothing.

Merge these scripts into `package.json`, preserving any existing scripts:

```json
{
  "scripts": {
    "check": "bun lint --no-script && bun fmt --no-script --check && tsc --noEmit",
    "fix": "bun lint --no-script --fix && bun fmt --no-script",
    "prepare": "[ ! -e .git ] || git config core.hooksPath .githooks || true"
  }
}
```

If `prepare` already exists, chain the hook setup rather than replace it. If
the repository already has hooks (`git config core.hooksPath`, or files in
`.git/hooks`), add the two commands to them instead.
After `git init`, run `bun run prepare`; future development installs set up
the hook automatically. Each commit lints and formats staged files and blocks
on remaining errors. A file staged only in part is checked as staged and left
as it is. Type checking is left to `bun run check` on the whole project.

Run `bun run check` in CI too, since local hooks can be skipped. For TanStack
Start, build first to generate the route tree required by type checking.
`prepare` does nothing where there is no Git repository, so installs in an
image build keep working.
