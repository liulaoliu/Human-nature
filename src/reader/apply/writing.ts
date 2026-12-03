import {
  addWritingRecord,
  parseImitationTask,
  parseWritingFeedbackDetailed,
  type ImitationTask,
} from '../../core/writing'
import {
  missingRevisionChecks,
  parseRevisionChecks,
  pickRevisionTargets,
} from '../../core/writingRevision'
import type { ApplyContext, ApplyOutcome } from './types'

/** 仿写：生成任务（只改界面状态，不写历史）。 */
export function applyImitationTask(ctx: ApplyContext): ApplyOutcome {
  const task = parseImitationTask(ctx.text)
  if (!task)
    return { report: ['没解析出仿写任务（需要 JSON：{task, model, rubric}）'], missing: null, ok: false }
  ctx.setWritingTask(task)
  ctx.setWritingFeedback(null)
  return { report: [`已生成仿写任务（${task.rubric.length} 个维度）`], missing: null, ok: true }
}

/** 仿写：批改结果写历史。 */
export function applyWritingFeedback(ctx: ApplyContext): ApplyOutcome {
  const parsed = parseWritingFeedbackDetailed(ctx.text, { answer: ctx.writingText })
  const feedback = parsed?.feedback
  if (!feedback)
    return {
      report: ['没解析出批改结果（需要 JSON：{version, scores, issues, recommendations, polished}）'],
      missing: null,
      ok: false,
    }
  let task: ImitationTask | null = ctx.writingTask
  const round = task?.round ?? 1
  // 第二稿起只验收首稿选出的同一组目标；没返回 checks 就标待确认，不默认过关。
  const targets = round > 1 ? task?.revisionTargets ?? [] : []
  if (targets.length) {
    feedback.verification =
      parseRevisionChecks(ctx.text, { targets, newText: ctx.writingText }) ?? missingRevisionChecks(targets)
  }
  // 首稿批改后把本轮目标存进 task：重写时不用再猜，刷新后也能接着验收。
  if (task && round === 1) {
    const picked = pickRevisionTargets(feedback.issues)
    if (picked.length) {
      task = { ...task, revisionTargets: picked }
      ctx.setWritingTask(task)
    }
  }
  ctx.setWritingFeedback(feedback)
  ctx.setWritingHistory((history) =>
    addWritingRecord(history, {
      at: new Date().toISOString(),
      articleId: ctx.articleIdentity,
      articleTitle: ctx.articleTitle || undefined,
      model: ctx.writingModel,
      text: ctx.writingText,
      feedback,
      task: task ?? undefined,
    }),
  )
  ctx.recordActivity('write', 1)
  const report = [
    `批改完成：${feedback.total}/${feedback.max}，${feedback.issues.length} 处修改`,
  ]
  if (targets.length) {
    const checks = feedback.verification?.checks ?? []
    const fixed = checks.filter((check) => check.status === 'fixed').length
    report.push(`本轮验收：${fixed}/${checks.length} 条已修`)
  } else if (task?.revisionTargets?.length) {
    report.push(`本轮先盯 ${task.revisionTargets.length} 条问题；按批改意见重写后再验收`)
  }
  const dropped = parsed.dropped
  if (dropped.issues || dropped.recommendations) {
    report.push(`已忽略 ${dropped.issues} 条无法定位的问题、${dropped.recommendations} 条无效语言点`)
  }
  if (dropped.inferred) report.push(`${dropped.inferred} 条缺 rule/key，已自动归类`)
  if (dropped.paragraphRubric) report.push('段落评分不完整，已忽略')
  return { report, missing: null, ok: true }
}
