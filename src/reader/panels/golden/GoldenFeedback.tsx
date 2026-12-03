import type { WritingFeedback, WritingIssue } from '../../../core/writing'

/** 仿写批改的统一展示；整课考试和单句仿写共用。 */
export default function GoldenFeedback({
  feedback,
  model,
  issues,
}: {
  feedback: WritingFeedback
  model?: string
  /** 只展示其中一部分问题（闭环验收时把新问题先藏起来） */
  issues?: readonly WritingIssue[]
}) {
  const list = issues ?? feedback.issues
  return (
    <div className="write-feedback">
      <div className="muted">得分：{feedback.total}/{feedback.max}</div>
      {feedback.scores.map((s) => (
        <div key={s.dimension}>
          {s.dimension}：{s.score}/{s.max}
          {s.comment ? ` — ${s.comment}` : ''}
        </div>
      ))}
      {list.length > 0 && (
        <ul className="write-issues">
          {list.map((is, i) => (
            <li key={i}>
              <span className="bad">{is.original}</span> → <span className="ok">{is.suggestion}</span>
              {is.reason ? `（${is.reason}）` : ''}
            </li>
          ))}
        </ul>
      )}
      {feedback.polished && (
        <div className="write-polished">
          <b>改写示范：</b>
          {feedback.polished}
        </div>
      )}
      {feedback.summary && <div className="muted">{feedback.summary}</div>}
      {model && <div className="golden-note">范句：{model}</div>}
    </div>
  )
}
