import type { PGlite } from '@electric-sql/pglite'
import { PGliteWorker } from '@electric-sql/pglite/worker'
import { drizzle } from 'drizzle-orm/pglite'
import PGWorker from '../pglite-worker?worker'
import { runMigrations } from './migrate'
import { runSeed } from './seed'
import * as schema from './schema'

export type AppDb = ReturnType<typeof drizzle<typeof schema>>

let dbPromise: Promise<{ db: AppDb; pg: PGliteWorker }> | null = null
let activeWorker: Worker | null = null
let activePg: PGliteWorker | null = null

export const getDb = () => {
  if (!dbPromise) {
    dbPromise = createDb()
  }

  return dbPromise
}

const createDb = async () => {
  activeWorker = new PGWorker({
    name: 'pglite-worker',
  })

  const pg = await PGliteWorker.create(
    activeWorker,
    {
      dataDir: 'opfs-ahp://pglite-demo',
      id: 'pglite-demo',
    },
  )

  activePg = pg

  const db = drizzle(pg as unknown as PGlite, { schema })

  // Run Drizzle migrations (safe to call every startup —
  // already-applied migrations are skipped automatically).
  // We use a custom in-browser runner because the built-in
  // migrate() helper relies on Node's `fs` module.
  await runMigrations(pg)

  // Seed initial data (only runs once — skipped on subsequent startups)
  await runSeed(db)

  return { db, pg }
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    activePg?.close?.()
    activeWorker?.terminate()
    activePg = null
    activeWorker = null
    dbPromise = null
  })
}
