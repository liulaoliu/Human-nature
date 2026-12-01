export interface StudyRelearnHintProps {
  /** 本轮**开轮时**有多少个词在重学（冻结值，见 `core/vocab/studyView` 的 `countRelearning`）。 */
  count: number
}

/**
 * 普通复习队列里「本轮有几个重学词」的说明条。
 *
 * **只报本轮总数，不报「还剩 N 个」**（这是刻意的，别再补成进度条）：
 * - 重学词混在整轮队列里（`buildReviewQueue` 把它们排最前），没有「重学这一段」；
 *   按整轮算剩余会把非重学词也算进去，说谎；只数重学词则要每卡重扫。
 * - `relearn` 是 SRS 中间态：答对一次可能仍在重学，连续两次答对才退出
 *   （`core/vocab/review` 的 1 天 → 3 天阶梯）。实时重算会让数字在答题过程中自己变小，
 *   看起来像弄丢了词，所以 `count` 由 `useStudySequence.load` 在开轮时算一次就冻结。
 *
 * 「重学 / 重练」整轮队列不用它——那种队列有真分母，用 `StudyRetryProgress`。
 */
export default function StudyRelearnHint({ count }: StudyRelearnHintProps) {
  if (!Number.isFinite(count) || count <= 0) return null
  return (
    <div className="study-relearn-hint" role="note" aria-label={`本轮有 ${count} 个词在重学`}>
      <b>♻️ 本轮有 {count} 个词在重学</b>
      <span className="muted"> · 会优先排在最前；答对两次才退出重学</span>
    </div>
  )
}
