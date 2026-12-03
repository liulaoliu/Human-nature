/**
 * 写作闭环：目标问题选择 / 第二稿验收 / 轮次判定（纯函数）。
 *
 * 产品口径（2026-12 起）：
 * - 一次只盯最多 `maxIssues` 条问题，按「对读者理解的影响」排序；
 * - 第二稿只验收这些目标，不拿新问题继续追着改；
 * - 目标没清完不许进下一篇；到 `maxRounds` 稿还没清完就结束，不伪造过关。
 *
 * 这里不碰 React / 存储；`writing.ts` 只把 `RevisionVerification` 挂在 feedback 上，
 * 旧记录没有这个字段也照常显示。
 */
import { wordCount } from './speedRead'
import type {
  RevisionCheck,
  RevisionTarget,
  RevisionVerification,
  WritingFeedback,
  WritingIssue,
  WritingSeverity,
} from './writing'
import {
  isWritingIssueKey,
  isWritingRule,
  WRITING_RULE_LABEL,
  writingTypeOf,
  type WritingRule,
} from './writingErrorRules'

export interface WritingLoopPolicy {
  /** 一次最多盯几条问题 */
  maxIssues: number
  /** 同一篇最多几稿（含首稿） */
  maxRounds: number
  /** 新稿词数低于上一稿这个比例时提醒，不自动判过 */
  minRewriteRatio: number
}

export const WRITING_LOOP_POLICY: WritingLoopPolicy = {
  maxIssues: 3,
  maxRounds: 3,
  minRewriteRatio: 0.6,
}

const SEVERITY_RANK: Record<WritingSeverity, number> = {
  'must-fix': 0,
  improvement: 1,
}

/**
 * 影响理解的排序（越小越先改）。和 handoff §4.2 对齐：
 * 句子边界 → 段落结构（走 rubric，不在这里）→ 时态/冠词/主谓 → 搭配 → 拼写标点。
 */
const RULE_IMPACT: Partial<Record<WritingRule, number>> = {
  'comma-splice': 0,
  'incomplete-clause': 1,
  'missing-form-object': 2,
  'tense-choice': 10,
  'article-missing': 11,
  'article-wrong': 11,
  'subject-verb-agreement': 12,
  'word-order': 13,
  'verb-pattern': 14,
  countability: 15,
  'plural-form': 15,
  'grammar-other': 19,
  'preposition-collocation': 20,
  'verb-object-collocation': 20,
  'collocation-other': 21,
  'chunk-missing': 22,
  'chunk-form': 22,
  'chunk-sense': 22,
  'prompt-mismatch': 25,
  'logic-contradiction': 26,
  'meaning-other': 26,
  'literal-translation': 30,
  'unnatural-subject': 31,
  'unclear-reference': 32,
  'naturalness-other': 33,
  'word-spelling': 40,
  'comma-followed-by-space': 45,
  'space-before-punctuation': 45,
  'number-unit-spacing': 46,
  'apostrophe-decade': 46,
  'punctuation-other': 47,
  'sentence-initial-capital': 48,
  'brand-name-capitalization': 48,
  'capitalization-other': 49,
  'style-improvement': 60,
  other: 70,
}

const DEFAULT_IMPACT = 50

function limitOf(maxIssues: number): number {
  return Math.max(0, Math.floor(Number.isFinite(maxIssues) ? maxIssues : 0))
}

function impactOf(rule: WritingRule): number {
  return RULE_IMPACT[rule] ?? DEFAULT_IMPACT
}

/**
 * 从一批 issues 里选出本轮目标：must-fix 优先，再按影响排序；
 * 顺序稳定（同分按原顺序），相同 key + 原句 + 改法只留一条。
 */
export function pickRevisionTargets(
  issues: readonly WritingIssue[],
  maxIssues: number = WRITING_LOOP_POLICY.maxIssues,
): RevisionTarget[] {
  const limit = limitOf(maxIssues)
  if (!limit) return []
  const sorted = issues
    .map((issue, index) => ({ issue, index }))
    .sort((a, b) => {
      const severity = SEVERITY_RANK[a.issue.severity] - SEVERITY_RANK[b.issue.severity]
      if (severity) return severity
      const impact = impactOf(a.issue.rule) - impactOf(b.issue.rule)
      return impact || a.index - b.index
    })
  const seen = new Set<string>()
  const out: RevisionTarget[] = []
  for (const { issue } of sorted) {
    const dedupe = `${issue.key}|${issue.original}|${issue.suggestion}`
    if (seen.has(dedupe)) continue
    seen.add(dedupe)
    out.push({
      id: `t${out.length + 1}`,
      key: issue.key,
      rule: issue.rule,
      original: issue.original,
      suggestion: issue.suggestion,
      ...(issue.reason ? { reason: issue.reason } : {}),
      severity: issue.severity,
    })
    if (out.length >= limit) break
  }
  return out
}

/**
 * 一条反馈的本轮目标：
 * - 有验收结果时沿用 checks 里的同一组（第 3 稿不换目标）；
 * - 没有时从 issues 现选（首稿 / 旧记录）。
 */
export function revisionTargetsOf(
  feedback: WritingFeedback | null | undefined,
  maxIssues: number = WRITING_LOOP_POLICY.maxIssues,
): RevisionTarget[] {
  const checks = feedback?.verification?.checks
  if (checks?.length) {
    return checks.map((check) => ({
      id: check.id,
      key: check.key,
      rule: check.rule,
      original: check.original,
      suggestion: check.suggestion,
      ...(check.reason ? { reason: check.reason } : {}),
      severity: check.severity,
    }))
  }
  return feedback ? pickRevisionTargets(feedback.issues, maxIssues) : []
}

/**
 * 从草稿 / 历史里恢复本轮目标（外部数据守卫）：
 * 只认 t1..t3、闭集 rule/key、非空原句与改法；坏条目直接丢，不猜。
 */
export function normalizeRevisionTargets(
  value: unknown,
  maxIssues: number = WRITING_LOOP_POLICY.maxIssues,
): RevisionTarget[] {
  const limit = limitOf(maxIssues)
  if (!limit || !Array.isArray(value)) return []
  const out: RevisionTarget[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (out.length >= limit) break
    if (!isObject(item)) continue
    const id = asString(item.id)
    if (!/^t[1-9]\d*$/.test(id) || seen.has(id)) continue
    const original = asString(item.original)
    const suggestion = asString(item.suggestion)
    if (!original || !suggestion) continue
    if (!isWritingRule(item.rule) || !isWritingIssueKey(item.key)) continue
    const severity = asString(item.severity)
    if (severity !== 'must-fix' && severity !== 'improvement') continue
    const reason = asString(item.reason)
    seen.add(id)
    out.push({
      id,
      key: item.key,
      rule: item.rule,
      original,
      suggestion,
      ...(reason ? { reason } : {}),
      severity,
    })
  }
  return out
}

/** 验收卡要复用批改列表的展示样式，转回 WritingIssue。 */
export function revisionTargetsAsIssues(targets: readonly RevisionTarget[]): WritingIssue[] {
  return targets.map((target) => ({
    original: target.original,
    suggestion: target.suggestion,
    ...(target.reason ? { reason: target.reason } : {}),
    type: writingTypeOf(target.rule),
    rule: target.rule,
    key: target.key,
    severity: target.severity,
  }))
}

/** 拼进第二稿批改提示词的「只验收这几条」段落。 */
export function buildRevisionCheckInstruction(targets: readonly RevisionTarget[]): string {
  if (!targets.length) return ''
  return [
    `这是改写后的新稿。上一稿有 ${targets.length} 个目标问题，请**只验收这几条**：`,
    ...targets.map((target) =>
      [
        `- [${target.id}] ${target.rule}（${WRITING_RULE_LABEL[target.rule]}）`,
        `  原句：“${target.original}”`,
        `  上一稿建议：“${target.suggestion}”`,
        ...(target.reason ? [`  为什么：${target.reason}`] : []),
      ].join('\n'),
    ),
    '',
    '验收规则：',
    '- 修好了：status=fixed，quote 必须逐字引用新稿里改好后的句子；quote 不能逐字出现在新稿里就判无效。',
    '- 还没修好 / 改错了：status=remaining，quote 引用新稿里仍然有问题的片段。',
    '- 删掉或合并到看不出来：status=unknown，不要猜。',
    '- issues 只列**新出现**的问题；上面这些目标问题不要再重复列进 issues。',
    '',
    '在 JSON 里额外输出 checks 数组（按上面的 id）：',
    '{"checks":[{"id":"t1","status":"fixed","quote":"新稿里逐字出现的一句"}]}',
  ].join('\n')
}

function stripFence(raw: string): string {
  const m = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
  return (m ? m[1] : raw).trim()
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * 解析第二稿批改里的 checks。
 *
 * 严格点：id 必须能对上本轮目标（或 key 唯一）；fixed 必须引用新稿里逐字出现的句子，
 * 且不能原样引用上一稿的错误片段；对不上的目标一律 `unknown`，不默认过关。
 */
export function parseRevisionChecks(
  raw: string,
  input: { targets: readonly RevisionTarget[]; newText: string },
): RevisionVerification | null {
  const { targets, newText } = input
  if (!targets.length) return null
  const text = stripFence(raw)
  if (!text) return null
  let obj: unknown
  try {
    obj = JSON.parse(text)
  } catch {
    return null
  }
  const list = Array.isArray(obj)
    ? obj
    : isObject(obj) && Array.isArray(obj.checks)
      ? obj.checks
      : null
  if (!list) return null

  const byId = new Map(targets.map((target) => [target.id, target]))
  const byKey = new Map<string, RevisionTarget[]>()
  for (const target of targets) {
    const listByKey = byKey.get(target.key) ?? []
    listByKey.push(target)
    byKey.set(target.key, listByKey)
  }
  const seen = new Set<string>()
  const found = new Map<string, RevisionCheck>()
  for (const item of list) {
    if (!isObject(item)) continue
    const id = asString(item.id)
    let target = byId.get(id)
    if (!target) {
      const candidates = byKey.get(asString(item.key)) ?? []
      if (candidates.length === 1) target = candidates[0]
    }
    if (!target || seen.has(target.id)) continue
    seen.add(target.id)
    const statusRaw = asString(item.status)
    let status: RevisionCheck['status'] =
      statusRaw === 'fixed' || statusRaw === 'remaining' ? statusRaw : 'unknown'
    const quote = asString(item.quote)
    let note = asString(item.note)
    if (status === 'fixed') {
      // 引用不在新稿里，或原样引用了上一稿的错误片段：都当无法确认。
      if (!quote) {
        status = 'unknown'
        note ||= 'AI 说已修，但没引用新稿里的句子'
      } else if (!newText.includes(quote)) {
        status = 'unknown'
        note ||= 'AI 引用的句子不在新稿里'
      } else if (quote === target.original.trim()) {
        status = 'unknown'
        note ||= 'AI 引用的还是上一稿的原句，无法确认已改'
      }
    }
    found.set(target.id, {
      ...target,
      status,
      ...(quote ? { quote } : {}),
      ...(note ? { note } : {}),
    })
  }
  if (!found.size) {
    // 返回了 checks 但一条都对不上目标：全部标待确认，不默认过关。
    if (!list.length) return null
    return {
      checks: targets.map((target) => ({
        ...target,
        status: 'unknown' as const,
        note: 'AI 返回的验收结果对不上目标，请重新批改',
      })),
    }
  }
  const checks = targets.map(
    (target) =>
      found.get(target.id) ?? {
        ...target,
        status: 'unknown' as const,
        note: 'AI 没返回这条的验收结果',
      },
  )
  const summary = isObject(obj) ? asString(obj.summary) : ''
  return { checks, ...(summary ? { summary } : {}) }
}

/** AI 没返回 checks / 解析失败时，把所有目标标成待确认，绝不默认过关。 */
export function missingRevisionChecks(targets: readonly RevisionTarget[]): RevisionVerification {
  return {
    checks: targets.map((target) => ({
      ...target,
      status: 'unknown' as const,
      note: 'AI 没返回这条的验收结果，请重新批改或人工核对',
    })),
  }
}

export interface RevisionGate {
  total: number
  fixed: number
  remaining: number
  unknown: number
  allFixed: boolean
}

export function revisionGate(checks: readonly RevisionCheck[]): RevisionGate {
  let fixed = 0
  let remaining = 0
  let unknown = 0
  for (const check of checks) {
    if (check.status === 'fixed') fixed++
    else if (check.status === 'remaining') remaining++
    else unknown++
  }
  return {
    total: checks.length,
    fixed,
    remaining,
    unknown,
    allFixed: checks.length > 0 && fixed === checks.length,
  }
}

export type WritingLoopAction = 'verify' | 'rewrite' | 'next' | 'close'

export interface WritingLoopDecision {
  action: WritingLoopAction
  /** 给界面直接显示的下一步说明 */
  reason: string
  total: number
  fixed: number
  remaining: number
  unknown: number
}

/**
 * 过关判定：目标清完 → next；还有没清完 → rewrite（没到上限）/ close；
 * 缺验收结果 → verify，不猜。
 */
export function nextWritingLoopAction(input: {
  round: number
  targets: readonly RevisionTarget[]
  verification?: RevisionVerification | null
  policy?: WritingLoopPolicy
}): WritingLoopDecision {
  const policy = input.policy ?? WRITING_LOOP_POLICY
  const gate = revisionGate(input.verification?.checks ?? [])
  const base = gate
  if (!input.targets.length) {
    return { action: 'next', reason: '这一稿没有需要继续改的问题', ...base }
  }
  if (!input.verification || !input.verification.checks.length) {
    return input.round <= 1
      ? { action: 'rewrite', reason: '先按批改意见重写一版，再验收', ...base }
      : { action: 'verify', reason: '还没有验收结果，先完成这一稿的目标验收', ...base }
  }
  if (gate.allFixed) {
    return { action: 'next', reason: '目标问题已全部修好，可以过关', ...base }
  }
  if (gate.unknown > 0) {
    return {
      action: 'verify',
      reason: `有 ${gate.unknown} 条无法自动确认，请重新批改或人工核对`,
      ...base,
    }
  }
  if (input.round < policy.maxRounds) {
    return {
      action: 'rewrite',
      reason: `还有 ${gate.remaining} 条没改好，再改一稿（第 ${input.round + 1} 稿）`,
      ...base,
    }
  }
  return {
    action: 'close',
    reason: `还有 ${gate.remaining} 条没改好，已到 ${policy.maxRounds} 稿上限，先结束这篇`,
    ...base,
  }
}

/** 新稿相对上一稿的词数比例；上一稿为空时按 1 处理。 */
export function rewriteRatio(previousText: string, nextText: string): number {
  const before = wordCount(previousText)
  if (!before) return 1
  return wordCount(nextText) / before
}

/** 删得太多只提醒，不自动判过；内容少一半通常不是「改」而是「删」。 */
export function rewriteTooShort(
  previousText: string,
  nextText: string,
  policy: WritingLoopPolicy = WRITING_LOOP_POLICY,
): boolean {
  return rewriteRatio(previousText, nextText) < policy.minRewriteRatio
}
