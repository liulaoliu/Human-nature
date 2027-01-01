// Shared cross-process lock for the reading pipeline (one vocab library = one writer).
// Design: mkdir is atomic; the holder writes owner.json {pid, startedAt, script} into the lock dir.
// Waiters check the owner PID with `process.kill(pid, 0)`:
//   - owner dead  → reclaim immediately (rename dir away first so two waiters never delete each other's fresh lock)
//   - owner alive → keep waiting (never steal a live holder's lock just because it is old)
//   - no owner.json yet (crash between mkdir and write) → reclaim only after a 30s grace period
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

const OWNERLESS_GRACE_MS = 30_000
const POLL_MS = 500

function pidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (e: any) {
    // EPERM = exists but owned by someone else; ESRCH = no such process
    return e?.code === 'EPERM'
  }
}

async function reclaimStale(dir: string): Promise<boolean> {
  // Rename to a unique tombstone first: rename is atomic, so among N waiters exactly ONE wins the reclaim,
  // and the others (rename ENOENT) simply loop back to mkdir and compete normally.
  const tomb = `${dir}.stale-${process.pid}-${Date.now()}`
  try {
    await rename(dir, tomb)
  } catch {
    return false
  }
  await rm(tomb, { recursive: true, force: true })
  return true
}

export async function acquireLock(dir: string, timeoutMs = 30 * 60 * 1000): Promise<void> {
  const t0 = Date.now()
  for (;;) {
    try {
      await mkdir(dir)
      try {
        await writeFile(
          path.join(dir, 'owner.json'),
          JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString(), script: process.argv[1] ?? '' }),
          'utf8',
        )
      } catch (e) {
        await rm(dir, { recursive: true, force: true })
        throw e
      }
      return
    } catch (e: any) {
      if (e?.code !== 'EEXIST') throw e
    }
    let ownerPid: number | null = null
    try {
      const raw = JSON.parse(await readFile(path.join(dir, 'owner.json'), 'utf8')) as { pid?: unknown }
      if (typeof raw?.pid === 'number') ownerPid = raw.pid
    } catch {
      // no readable owner.json yet
    }
    if (ownerPid !== null) {
      if (!pidAlive(ownerPid)) {
        await reclaimStale(dir)
        continue
      }
    } else {
      try {
        const st = await stat(dir)
        if (Date.now() - st.mtimeMs > OWNERLESS_GRACE_MS) {
          await reclaimStale(dir)
          continue
        }
      } catch {}
    }
    if (Date.now() - t0 > timeoutMs) {
      throw new Error(`lock timeout: ${dir}` + (ownerPid !== null ? ` (held by live pid ${ownerPid})` : ''))
    }
    await new Promise((r) => setTimeout(r, POLL_MS + Math.floor(Math.random() * POLL_MS)))
  }
}

/** Remove the lock dir only if this process owns it (so a slow process never deletes someone else's lock). */
export async function releaseLock(dir: string): Promise<void> {
  try {
    const raw = JSON.parse(await readFile(path.join(dir, 'owner.json'), 'utf8')) as { pid?: unknown }
    if (typeof raw?.pid === 'number' && raw.pid !== process.pid) return
  } catch {
    // owner.json missing/unreadable: fall through and remove (best effort)
  }
  await rm(dir, { recursive: true, force: true })
}
