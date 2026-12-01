import { roundProgress } from '../../core/vocab'

export interface StudyRetryProgressProps {
  /** 当前卡在本轮队列里的下标（0 起）。 */
  index: number
  /**
   * 本轮队列长度。
   *
   * 用**实时长度**而不是冻结的 `roundTotal`：重练里再评「忘记了」会把卡追加到队尾，
   * 「还剩几个」必须把这些卡也算进去，否则会出现「还剩 0 个」但下面还有卡。
   */
  total: number
}

/**
 * 「重学 / 重练」队列的进度条：从考试「从头重学」或收尾「重练忘记的」进来时，
 * 工具条左栏的 x/y 太小；这里在卡片上方给一条带「还剩 N 个」的进度。
 */
export default function StudyRetryProgress({ index, total }: StudyRetryProgressProps) {
  const { position, remaining } = roundProgress(index, total)
  const pct = total > 0 ? (position / total) * 100 : 0
  return (
    <div className="study-retry">
      <div className="study-retry-head">
        <b>♻️ 重学重练</b>
        <span className="study-retry-count" aria-label={`重学重练进度：第 ${position} 个，共 ${total} 个`}>
          第 <b>{position}</b> / {total} 个{remaining > 0 ? ` · 还剩 ${remaining} 个` : ' · 最后一个'}
        </span>
      </div>
      <div
        className="study-retry-bar"
        role="progressbar"
        aria-label="重学重练进度"
        aria-valuemin={total > 0 ? 1 : 0}
        aria-valuemax={total}
        aria-valuenow={position}
      >
        <div style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}
