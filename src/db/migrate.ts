import type { PGliteInterface } from '@electric-sql/pglite'
import journal from './migrations/meta/_journal.json'

/**
 * Eagerly import all SQL migration files as raw text strings.
 * Vite bundles these at build time so they're available in the browser.
 */
const sqlFiles = import.meta.glob<string>('./migrations/*.sql', {
  query: '?raw',
  eager: true,
  import: 'default',
})

/**
 * Simple string hash for use in the browser (no Node crypto needed).
 * The hash only needs to be consistent — it's stored in the
 * migrations tracking table to know which migrations have run.
 */
function djb2Hash(str: string): string {
  let hash = 5381
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash + str.charCodeAt(i)) | 0
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

/**
 * Run all pending Drizzle migrations against a PGlite instance.
 *
 * This is a browser-friendly migration runner that bypasses the
 * built-in `migrate()` helper (which relies on Node's `fs` module).
 * SQL migration files are bundled at build time via Vite's
 * `import.meta.glob`.
 *
 * Safe to call on every startup — already-applied migrations are
 * skipped based on their hash.
 */
export async function runMigrations(pg: PGliteInterface) {
  // 1. Create the tracking table if it doesn't exist
  await pg.exec(`
    CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (
      id SERIAL PRIMARY KEY,
      hash TEXT NOT NULL,
      created_at BIGINT
    );
  `)

  // 2. Fetch already-applied migration hashes
  const applied = await pg.query<{ hash: string }>(
    'SELECT hash FROM "__drizzle_migrations" ORDER BY id',
  )
  const appliedHashes = new Set(applied.rows.map((r) => r.hash))

  // 3. Walk the journal and apply any new migrations
  for (const entry of journal.entries) {
    const key = `./migrations/${entry.tag}.sql`
    const sql = sqlFiles[key]
    if (!sql) {
      throw new Error(
        `Migration file not found: ${entry.tag}.sql. ` +
          `Did you forget to run \`pnpm db:generate\`?`,
      )
    }

    const hash = djb2Hash(sql)
    if (appliedHashes.has(hash)) continue

    // Split on the Drizzle breakpoint marker and run each statement
    const statements = sql
      .split('--> statement-breakpoint')
      .map((s) => s.trim())
      .filter(Boolean)

    for (const stmt of statements) {
      await pg.exec(stmt)
    }

    // Record that this migration has been applied
    await pg.exec(
      `INSERT INTO "__drizzle_migrations" (hash, created_at) VALUES ('${hash}', ${Date.now()})`,
    )

    console.log(`[drizzle] applied migration: ${entry.tag}`)
  }
}
