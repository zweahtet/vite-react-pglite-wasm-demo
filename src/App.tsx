import { desc, eq } from 'drizzle-orm'
import { useEffect, useMemo, useState } from 'react'
import { getDb } from './db'
import { tasks, type Task } from './db/schema'
import { seedManually } from './db/seed'
import './App.css'

function App() {
  const [items, setItems] = useState<Task[]>([])
  const [title, setTitle] = useState('')
  const [status, setStatus] = useState('Booting worker...')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [leader, setLeader] = useState(false)
  const [lastUpdated, setLastUpdated] = useState<string | null>(null)

  const total = items.length
  const remaining = useMemo(
    () => items.filter((task) => !task.isDone).length,
    [items],
  )

  const refresh = async () => {
    const { db } = await getDb()
    const rows = await db.select().from(tasks).orderBy(desc(tasks.createdAt))
    setItems(rows)
    setLastUpdated(new Date().toLocaleTimeString())
  }

  useEffect(() => {
    let unsubscribe: (() => void) | undefined
    let active = true

    const init = async () => {
      try {
        setStatus('Starting PGlite with OPFS...')
        const { pg } = await getDb()

        // Migrations are now applied automatically in db/index.ts
        // via Drizzle's migrate() — no manual CREATE TABLE needed!

        if (!active) return

        await refresh()
        setLeader(pg.isLeader)
        unsubscribe = pg.onLeaderChange(() => {
          setLeader(pg.isLeader)
        })
        setStatus('Ready')
      } catch (err) {
        if (!active) return
        const message = err instanceof Error ? err.message : 'Unknown error'
        setError(message)
        setStatus('Failed to start')
      }
    }

    init()

    return () => {
      active = false
      unsubscribe?.()
    }
  }, [])

  const handleCreate = async () => {
    const trimmed = title.trim()
    if (!trimmed) return

    setBusy(true)
    setError(null)

    try {
      const { db } = await getDb()
      await db.insert(tasks).values({ title: trimmed })
      setTitle('')
      await refresh()
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error'
      setError(message)
    } finally {
      setBusy(false)
    }
  }

  const handleToggle = async (task: Task) => {
    setBusy(true)
    setError(null)

    try {
      const { db } = await getDb()
      await db
        .update(tasks)
        .set({ isDone: !task.isDone })
        .where(eq(tasks.id, task.id))
      await refresh()
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error'
      setError(message)
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async (task: Task) => {
    setBusy(true)
    setError(null)

    try {
      const { db } = await getDb()
      await db.delete(tasks).where(eq(tasks.id, task.id))
      await refresh()
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error'
      setError(message)
    } finally {
      setBusy(false)
    }
  }

  const handleSeed = async () => {
    setBusy(true)
    setError(null)

    try {
      const { db } = await getDb()
      await seedManually(db)
      await refresh()
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error'
      setError(message)
    } finally {
      setBusy(false)
    }
  }

  const handleClear = async () => {
    setBusy(true)
    setError(null)

    try {
      const { pg } = await getDb()
      await pg.exec('DELETE FROM tasks;')
      await refresh()
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error'
      setError(message)
    } finally {
      setBusy(false)
    }
  }

  const formatCreatedAt = (value: Task['createdAt']) => {
    if (!value) return '—'
    const date = value instanceof Date ? value : new Date(value)
    return date.toLocaleString()
  }

  return (
    <div className="app">
      <header className="hero">
        <div>
          <p className="eyebrow">Local-first full stack demo</p>
          <h1>
            PGlite + Drizzle ORM
            <span>multi-tab OPFS database</span>
          </h1>
          <p className="hero-copy">
            This demo runs Postgres entirely in the browser using PGlite WASM,
            with persistence in OPFS and a multi-tab leader election worker.
          </p>
        </div>
        <div className="status-card">
          <div>
            <p className="status-label">Worker status</p>
            <p className="status-value">{status}</p>
          </div>
          <div className="status-meta">
            <span>{leader ? 'Leader tab' : 'Follower tab'}</span>
            <span>Storage: opfs-ahp://pglite-demo</span>
            <span>{lastUpdated ? `Synced ${lastUpdated}` : 'Waiting for sync'}</span>
          </div>
          <div className="status-actions">
            <button type="button" onClick={refresh} disabled={busy}>
              Refresh list
            </button>
            <button type="button" onClick={handleSeed} disabled={busy}>
              Seed demo data
            </button>
          </div>
          {error && <p className="error">{error}</p>}
        </div>
      </header>

      <main className="grid">
        <section className="panel">
          <h2>Create a task</h2>
          <p className="panel-copy">
            Every action uses Drizzle ORM against the shared PGlite worker. Open
            a second tab to watch leader election.
          </p>
          <label className="field">
            <span>Task title</span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Write the launch plan"
            />
          </label>
          <div className="panel-actions">
            <button type="button" onClick={handleCreate} disabled={busy}>
              Add task
            </button>
            <button type="button" onClick={handleClear} disabled={busy}>
              Clear all
            </button>
          </div>
          <div className="stats">
            <div>
              <p>Total</p>
              <strong>{total}</strong>
            </div>
            <div>
              <p>Remaining</p>
              <strong>{remaining}</strong>
            </div>
          </div>
        </section>

        <section className="panel list">
          <h2>Active tasks</h2>
          <p className="panel-copy">Stored locally and synced across tabs.</p>
          <div className="list-body">
            {items.length === 0 ? (
              <p className="empty">No tasks yet. Add your first one.</p>
            ) : (
              items.map((task) => (
                <article key={task.id} className={task.isDone ? 'done' : ''}>
                  <div>
                    <h3>{task.title}</h3>
                    <p>Created {formatCreatedAt(task.createdAt)}</p>
                  </div>
                  <div className="item-actions">
                    <button type="button" onClick={() => handleToggle(task)}>
                      {task.isDone ? 'Reopen' : 'Complete'}
                    </button>
                    <button type="button" onClick={() => handleDelete(task)}>
                      Delete
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
        </section>
      </main>
    </div>
  )
}

export default App
