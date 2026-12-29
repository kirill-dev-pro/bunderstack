import type { BunderstackManifest } from './manifest'

import { parseBlueprintYaml } from './blueprint'
import { diffManifests } from './manifest-diff'

export class HostedBlueprintMismatchError extends Error {
  constructor(paths: readonly { kind: string; path: string }[]) {
    super(
      '[bunderstack] runtime declaration does not match the committed blueprint:\n' +
        paths.map(({ kind, path }) => `  - ${kind}: ${path}`).join('\n'),
    )
    this.name = 'HostedBlueprintMismatchError'
  }
}

/** What the manifest of an application with `storage: false` says. */
const NO_STORAGE: BunderstackManifest['storage'] = {
  defaultBucket: 'default',
  buckets: [],
  provisioning: 'per-bucket',
}

export function manifestFromBlueprint(source: string): BunderstackManifest {
  const blueprint = parseBlueprintYaml(source)
  const { database, storage } = blueprint.resources
  // A blueprint may leave both out for a server that does not run Bunderstack;
  // a Bunderstack application always has a database, and no storage section
  // only when it keeps no files (`storage: false`).
  if (!database) {
    throw new Error(
      '[bunderstack] the committed blueprint declares no database, and a Bunderstack application keeps one: run `bunderstack blueprint`',
    )
  }
  return {
    version: blueprint.bunderstack.manifestVersion,
    database: {
      dialect: database.dialect,
      migrationsDirectory: database.migrationsDirectory,
      tables: database.tables,
      ...(database.seed ? { seed: true as const } : {}),
    },
    storage: storage ?? NO_STORAGE,
    realtime: blueprint.resources.realtime ?? { required: false },
    messaging: blueprint.resources.messaging,
    environment: blueprint.environment.map((entry) => ({
      ...entry,
      sensitive: entry.sensitive ?? entry.scope === 'server',
    })),
    api: blueprint.api ?? { operations: [] },
    background: {
      jobs: blueprint.background.jobs,
      cron: blueprint.background.cron,
      maintenance: blueprint.background.maintenance,
    },
  }
}

export function assertManifestMatchesBlueprint(
  manifest: BunderstackManifest,
  source: string,
): void {
  const differences = diffManifests(manifestFromBlueprint(source), manifest)
  if (differences.length > 0)
    throw new HostedBlueprintMismatchError(differences)
}

export async function assertHostedBlueprintFile(
  manifest: BunderstackManifest,
  path: string,
): Promise<void> {
  const file = Bun.file(path)
  if (!(await file.exists())) {
    throw new Error(`[bunderstack] hosted blueprint does not exist: ${path}`)
  }
  assertManifestMatchesBlueprint(manifest, await file.text())
}
