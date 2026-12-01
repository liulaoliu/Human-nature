/**
 * 序列进度口径：第几个 / 共几个 / 还剩几个。
 *
 * 组末拼写和「重学重练」队列都要在卡片上方显示同一套数字：
 * - `position` 从 1 起，越界时夹到 `total`（回看 / 加练时不显示超界的第 13 个）；
 * - `remaining` 不含当前这张，最后一词为 0。
 *
 * 纯展示口径，不碰队列推进；改文案只改视图，改算法只改这里。
 */
export interface RoundProgress {
  /** 当前是第几个（1 起；空队列 / 总数为 0 时是 0）。 */
  position: number
  /** 总数（负数按 0）。 */
  total: number
  /** 还剩几个（不含当前）。 */
  remaining: number
}

export function roundProgress(index: number, total: number): RoundProgress {
  const safeTotal = Number.isFinite(total) ? Math.max(0, Math.trunc(total)) : 0
  const safeIndex = Number.isFinite(index) ? Math.max(0, Math.trunc(index)) : 0
  const position = safeTotal > 0 ? Math.min(safeIndex + 1, safeTotal) : 0
  return { position, total: safeTotal, remaining: Math.max(0, safeTotal - position) }
}
