import type { AppDb } from './index'
import { tasks, type NewTask } from './schema'

/** Seed data — shared between auto-seed and manual seed. */
export const seedTasks: NewTask[] = [
  { title: 'Wire up multi-tab worker', priority: 1 },
  { title: 'Persist to OPFS AHP', priority: 2 },
  { title: 'Query with Drizzle ORM', priority: 3 },
  { title: 'Run migrations in the browser', priority: 1 },
]

/**
 * Auto-seed: runs once on first startup.
 *
 * Uses a flag table (`__seeded`) so subsequent startups skip it.
 */
export async function runSeed(db: AppDb) {
  const result = await db.execute<{ exists: boolean }>(
    `SELECT EXISTS (
      SELECT FROM information_schema.tables
      WHERE table_name = '__seeded'
    ) AS "exists"`,
  )

  if (result.rows[0]?.exists) return

  await db.insert(tasks).values(seedTasks)

  await db.execute(`CREATE TABLE "__seeded" (seeded_at TIMESTAMP DEFAULT NOW())`)
  await db.execute(`INSERT INTO "__seeded" DEFAULT VALUES`)

  console.log('[seed] initial data inserted')
}

/**
 * Manual seed: always inserts seed data (called from the UI button).
 */
export async function seedManually(db: AppDb) {
  await db.insert(tasks).values(seedTasks)
  console.log('[seed] manual seed data inserted')
}
