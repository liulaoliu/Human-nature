export interface StudyRelearnHintProps {
  /** 本轮队列里**当前**还有多少个词在重学（每次渲染按词库最新状态重算）。 */
  total: number
  /** 当前卡之后还有多少个在重学（不含当前卡）。 */
  remaining: number
}

/**
 * 普通复习队列里「本轮有几个重学词、还剩几个」的说明条。
 *
 * 数字是**实时**的：`relearn` 是 SRS 中间态，答对一次可能仍在重学、连续两次答对才退出
 * （`core/vocab/review` 的 1 天 → 3 天阶梯），所以 `total` 会随答题变小——
 * 这是刻意的（用户 2026-12-01 要求「动态」），不是 bug。
 *
 * **没有进度条，这是刻意的**：实时重算下 `total` 只数「现在还在重学」的词，
 * 已经退出重学的词直接从分母里消失，`total - remaining` 不是「做完了几个」，
 * 拿它画进度条会说谎。想画条请用 `StudyRetryProgress`（那是整轮重学队列，有真分母）。
 */
export default function StudyRelearnHint({ total, remaining }: StudyRelearnHintProps) {
  if (!Number.isFinite(total) || total <= 0) return null
  const left = Number.isFinite(remaining) ? Math.max(0, Math.min(remaining, total)) : 0
  return (
    <div
      className="study-relearn-hint"
      role="note"
      aria-label={left > 0 ? `本轮有 ${total} 个词在重学，还剩 ${left} 个` : `本轮有 ${total} 个词在重学`}
    >
      <b>♻️ 本轮有 {total} 个词在重学</b>
      <span className="muted">{left > 0 ? ` · 还剩 ${left} 个` : ''} · 答对两次才退出重学</span>
    </div>
  )
}
