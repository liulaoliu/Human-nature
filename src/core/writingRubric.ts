/**
 * 段落评分（rubric）：整体写得怎么样，和「这稿改哪几处」分开。
 *
 * 段落结构 / 衔接只在评分里扣分，不塞进句子级 issues；这样闭环目标还是可定位的
 * 句子片段，结构问题走 1–3 分的整体评价，不会变成 AI 编出来的错因。
 */
import { wordCount } from './speedRead'

export const PARAGRAPH_RUBRIC_SCALE = 3 as const

export type ParagraphRubricKey =
  | 'topicFocus'
  | 'support'
  | 'specificity'
  | 'organization'
  | 'closure'

export type ParagraphRubricScore = 1 | 2 | 3

export interface ParagraphRubricDimension {
  key: ParagraphRubricKey
  label: string
  low: string
  mid: string
  high: string
}

/** 维度顺序也是「同分时谁先算优先」的顺序（越靠前越先补）。 */
export const PARAGRAPH_RUBRIC_DIMENSIONS: readonly ParagraphRubricDimension[] = [
  {
    key: 'topicFocus',
    label: '主题',
    low: '看不出中心',
    mid: '有中心但不够清楚',
    high: '一句话能说出中心',
  },
  {
    key: 'support',
    label: '支撑',
    low: '句子各说各的',
    mid: '有支撑但不充分',
    high: '每句都在支撑主题',
  },
  {
    key: 'specificity',
    label: '具体',
    low: '全是空话',
    mid: '有一些细节',
    high: '有例子 / 动作 / 画面',
  },
  {
    key: 'organization',
    label: '组织与衔接',
    low: '句子顺序可以随意调换',
    mid: '大致有顺序，但连接不够',
    high: '顺序不能换，句间衔接自然',
  },
  {
    key: 'closure',
    label: '收束',
    low: '突然结束',
    mid: '有结尾但没收住',
    high: '最后一句收住主题',
  },
]

export const PARAGRAPH_RUBRIC_KEYS = PARAGRAPH_RUBRIC_DIMENSIONS.map((d) => d.key)

export interface ParagraphRubric {
  scale: '1-3'
  scores: Record<ParagraphRubricKey, ParagraphRubricScore>
  /** 最低分维度；同分按 PARAGRAPH_RUBRIC_DIMENSIONS 的顺序。 */
  priority: ParagraphRubricKey
  summary?: string
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function scoreOf(value: unknown): ParagraphRubricScore | null {
  return value === 1 || value === 2 || value === 3 ? value : null
}

export function paragraphRubricPriority(
  scores: Record<ParagraphRubricKey, ParagraphRubricScore>,
): ParagraphRubricKey {
  let priority: ParagraphRubricKey = PARAGRAPH_RUBRIC_DIMENSIONS[0].key
  for (const dimension of PARAGRAPH_RUBRIC_DIMENSIONS) {
    if (scores[dimension.key] < scores[priority]) priority = dimension.key
  }
  return priority
}

/**
 * 解析 AI 返回的段落评分。
 * 五项必须齐全且都是 1–3 的整数；缺项 / 越界就整块丢弃，不让半套分数进界面。
 */
export function parseParagraphRubric(value: unknown): ParagraphRubric | null {
  if (!isObject(value)) return null
  const rawScores = isObject(value.scores) ? value.scores : value
  const scores = {} as Record<ParagraphRubricKey, ParagraphRubricScore>
  for (const key of PARAGRAPH_RUBRIC_KEYS) {
    const score = scoreOf(rawScores[key])
    if (!score) return null
    scores[key] = score
  }
  const summary = asString(value.summary).slice(0, 120)
  return {
    scale: '1-3',
    scores,
    priority: paragraphRubricPriority(scores),
    ...(summary ? { summary } : {}),
  }
}

/** 这段文字够不够「一段话」：任务明确要段落，或已经有 2 句以上且不算太短。 */
export function wantsParagraphRubric(taskText: string, answer: string): boolean {
  const text = answer.trim()
  if (!text) return false
  const asksParagraph = /(一段|段落|短文|作文|paragraph|passage|email|邮件|story|故事|[两二三四五六七八九十\d]+\s*句)/i.test(
    taskText,
  )
  if (asksParagraph) return true
  const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim()).length
  if (paragraphs > 1) return true
  const sentences = (text.match(/[.!?]+(?=\s|$)|[。！？]/g) ?? []).length
  return wordCount(text) >= 24 && sentences >= 2
}

/** 拼进批改提示词的段落评分要求。 */
export function paragraphRubricPrompt(): string {
  const scoreLines = PARAGRAPH_RUBRIC_DIMENSIONS.map(
    (d) => `- ${d.key}（${d.label}）：1=${d.low}；2=${d.mid}；3=${d.high}`,
  ).join('\n')
  return [
    '另外给一个**段落评分**（只评整体，不重复成 issues）：',
    scoreLines,
    '段落结构 / 衔接的问题只放在这里扣分，不要写进 issues；issues 仍然只收能逐字定位的句子级问题。',
    'summary 用中文一句话（不超过 40 字）说最该补什么。',
  ].join('\n')
}
