import type { useProductionSession } from '../hooks/useProductionSession'
import {
  nextWritingLoopAction,
  revisionGate,
  revisionTargetsOf,
  WRITING_LOOP_POLICY,
} from '../../core/writingRevision'
import GoldenFeedback from './golden/GoldenFeedback'
import ProductionFollowUp from './ProductionFollowUp'
import RevisionChecklist from './production/RevisionChecklist'

export interface ProductionReviewProps {
  model: ReturnType<typeof useProductionSession>
}

/** 批改后的复盘区：参考译文 / 分数 / 目标块 / 重写或下一题 / 追问。 */
export default function ProductionReview({ model }: ProductionReviewProps) {
  if (!model.feedback) return null
  const feedback = model.feedback
  const checks = feedback.verification?.checks ?? []
  const inspecting = checks.length > 0
  const gate = revisionGate(checks)
  const passed = gate.allFixed
  const targets = revisionTargetsOf(feedback, WRITING_LOOP_POLICY.maxIssues)
  const decision = nextWritingLoopAction({
    round: model.round,
    targets,
    verification: feedback.verification,
    policy: WRITING_LOOP_POLICY,
  })
  const newIssues = feedback.issues.length
  // 目标还没清完时先不给完整改写道，免得直接照抄、跳过自己改。
  const shownFeedback = inspecting && !passed ? { ...feedback, polished: undefined } : feedback
  return (
    <div className="production-review">
      {model.current?.reference && (
        <div className="production-reference">
          <b>参考译文：</b>
          {model.current.reference}
        </div>
      )}
      {/* 验收没清完时先把新问题藏起来，别让用户同时追两批问题。 */}
      <GoldenFeedback feedback={shownFeedback} issues={inspecting ? [] : feedback.issues} />
      {inspecting && <RevisionChecklist checks={checks} />}
      {inspecting && newIssues > 0 && (
        <div className="muted">另有 {newIssues} 条新问题，留到下一篇再练。</div>
      )}
      {model.hits.length > 0 && (
        <div className="production-hits">
          <b>目标块：</b>
          {model.hits.map((h) => (
            <span key={h.id} className={h.used ? 'ok' : 'bad'}>
              {h.text}：{h.used ? '用上了' : '没用上'}
              {h.meaning ? `（${h.meaning}）` : ''}{' '}
              <button
                onClick={() => model.setHitUsed(h.id, !h.used)}
                title="本地词形匹配漏判时手工纠正"
              >
                {h.used ? '标为没用' : '标为用了'}
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="bar">
        {decision.action === 'rewrite' && (
          <button className="primary" onClick={model.rewrite}>
            {model.round === 1 ? '按批改意见重写一版' : `再改一稿（第 ${model.round + 1} 稿）`}
          </button>
        )}
        {decision.action === 'next' && (
          <button className="primary" onClick={model.next}>
            过关，下一题
          </button>
        )}
        {decision.action === 'verify' && (
          <button className="primary" onClick={() => void model.grade()}>
            重新批改这一稿
          </button>
        )}
        {decision.action === 'close' && (
          <button className="primary" onClick={model.skip}>
            结束这篇
          </button>
        )}
        {decision.action !== 'close' && (
          <button onClick={model.skip} title="不继续重写，直接进入下一题">
            跳过这题
          </button>
        )}
      </div>
      {decision.action !== 'next' && <div className="muted">{decision.reason}</div>}
      <ProductionFollowUp
        items={model.followUp.items}
        asking={model.followUp.asking}
        error={model.followUp.error}
        onAsk={model.followUp.ask}
      />
    </div>
  )
}
