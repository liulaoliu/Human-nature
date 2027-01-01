import type { DatabaseSync } from 'node:sqlite'
import { gzip } from 'node:zlib'
import { promisify } from 'node:util'
import { nowIso, tx } from './sqliteUtil.ts'
import { readVocabLibrary, readVocabStoredMeta } from './vocabStorage.ts'

const gzipAsync = promisify(gzip)
const SNAP_KEEP = 5

/**
 * 词库增量保存的整库快照最小间隔（比学习记录快照的 10 分钟更宽）：
 * 每次快照都要读全库 + JSON.stringify + gzip；放宽到 30 分钟并放到后台执行，
 * 避免 N 篇管线连续 PATCH 时每隔 10 分钟就命中一次 2–4s 的同步尖刺。
 */
export const VOCAB_DELTA_SNAPSHOT_MIN_INTERVAL_MS = 30 * 60 * 1000

/** 同一毫秒内连续保存时，快照主键也要唯一（否则会覆盖上一版）。 */
export function nextSnapshotAt(db: DatabaseSync): string {
  let at = nowIso()
  for (let i = 0; i < 100; i++) {
    const hit = db.prepare('SELECT 1 FROM vocab_snapshots WHERE at = ?').get(at)
    if (!hit) return at
    at = new Date(Date.parse(at) + 1).toISOString()
  }
  return `${at}:${Math.random().toString(36).slice(2, 8)}`
}

/** 只留最近 5 版 + 历史最大的一版。 */
export function pruneSnapshots(db: DatabaseSync): void {
  const rows = db.prepare('SELECT at, item_count FROM vocab_snapshots ORDER BY at ASC').all()
  if (rows.length <= SNAP_KEEP + 1) return
  const keep = new Set<string>(rows.slice(-SNAP_KEEP).map((r) => String(r.at)))
  let largest: (typeof rows)[number] | undefined = rows[0]
  for (const r of rows) {
    if (Number(r.item_count) > Number(largest?.item_count ?? 0)) largest = r
  }
  if (largest) keep.add(String(largest.at))
  const del = db.prepare('DELETE FROM vocab_snapshots WHERE at = ?')
  for (const r of rows) {
    if (!keep.has(String(r.at))) del.run(String(r.at))
  }
}

/**
 * 后台补一版词库快照：PATCH /vocab/delta 响应先返回，setImmediate 之后再读库/gzip/写入；
 * 同一时间只允许一个任务，期间再有 delta 直接合并进这一版（不排队重复拍）。
 */
export function createVocabDeltaSnapshotScheduler(
  db: DatabaseSync,
  isClosed: () => boolean,
): { schedule(): void } {
  let scheduled = false
  let inFlight = false

  const latestSnapshotAt = (): string | null => {
    const row = db.prepare('SELECT at FROM vocab_snapshots ORDER BY at DESC LIMIT 1').get()
    return row ? String(row.at) : null
  }
  const due = (): boolean => {
    const at = latestSnapshotAt()
    const ms = at ? Date.parse(at.slice(0, 24)) : NaN
    return !Number.isFinite(ms) || Date.now() - ms >= VOCAB_DELTA_SNAPSHOT_MIN_INTERVAL_MS
  }

  const run = async (): Promise<void> => {
    try {
      const beforeLast = latestSnapshotAt()
      const meta = readVocabStoredMeta(db)
      const snapshotJson = JSON.stringify(readVocabLibrary(db))
      const count = meta?.count ?? 0
      const packed = await gzipAsync(Buffer.from(snapshotJson, 'utf8'), { level: 6 })
      if (isClosed()) return
      tx(db, () => {
        if (isClosed()) return
        if (latestSnapshotAt() !== beforeLast) return
        db.prepare('INSERT OR REPLACE INTO vocab_snapshots (at, payload, item_count) VALUES (?, ?, ?)').run(
          nextSnapshotAt(db),
          packed,
          count,
        )
        pruneSnapshots(db)
      })
    } catch (e) {
      console.warn('[sqlite] 词库增量快照失败：', e instanceof Error ? e.message : e)
    }
  }

  return {
    schedule() {
      if (isClosed() || scheduled || inFlight || !due()) return
      scheduled = true
      setImmediate(() => {
        scheduled = false
        if (isClosed() || inFlight || !due()) return
        inFlight = true
        void run().finally(() => {
          inFlight = false
        })
      })
    },
  }
}
