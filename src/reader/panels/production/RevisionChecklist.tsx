import type { RevisionCheck } from '../../../core/writing'
import { revisionGate } from '../../../core/writingRevision'

const STATUS_LABEL: Record<RevisionCheck['status'], string> = {
  fixed: '已修',
  remaining: '未修',
  unknown: '待确认',
}

export interface RevisionChecklistProps {
  checks: readonly RevisionCheck[]
}

/** 第二稿起的验收清单：只列本轮目标，过没过一眼能看出来。 */
export default function RevisionChecklist({ checks }: RevisionChecklistProps) {
  const gate = revisionGate(checks)
  return (
    <div className="production-revision">
      <div className="muted">
        本轮目标：{gate.fixed} / {gate.total} 已修
        {gate.remaining > 0 ? ` · ${gate.remaining} 条没改好` : ''}
        {gate.unknown > 0 ? ` · ${gate.unknown} 条待确认` : ''}
      </div>
      <ul className="production-revision-list">
        {checks.map((check) => (
          <li key={check.id} className={`production-revision-${check.status}`}>
            <span className="production-revision-status">{STATUS_LABEL[check.status]}</span>
            <span className="bad">{check.original}</span>
            <span aria-hidden="true">→</span>
            <span className="ok">{check.suggestion}</span>
            {check.reason ? <span className="muted">（{check.reason}）</span> : null}
            {check.quote && check.status !== 'fixed' ? (
              <div className="muted">新稿：{check.quote}</div>
            ) : null}
            {check.note ? <div className="muted">{check.note}</div> : null}
          </li>
        ))}
      </ul>
    </div>
  )
}
