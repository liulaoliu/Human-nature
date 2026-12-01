import type { VocabConfusable, VocabConfusableSource } from '../types/document'
import { cleanGloss, lemmaOf, normalizeWord } from './vocab/word'

/**
 * 易混项来源（唯一事实来源）。
 *
 * 易混项现在有两个写入方：
 *   - ai：AI 混淆项任务（`core/aiApply.ts`）
 *   - dict：离线词典按拼写近邻生成（`hooks/useDictTools.ts`）
 *
 * 旧数据没有 `confusablesSource`，按「未记录」处理，不根据内容或时间反推。
 */
export const VOCAB_CONFUSABLE_SOURCES = ['ai', 'dict'] as const

const SOURCES = new Set<string>(VOCAB_CONFUSABLE_SOURCES)

/** 外部输入（备份 JSON / localStorage）里的易混项来源先过这里。 */
export function isVocabConfusableSource(value: unknown): value is VocabConfusableSource {
  return typeof value === 'string' && SOURCES.has(value)
}

/** 界面标签；旧数据返回空串（不显示来源）。 */
export function confusableSourceLabel(source: VocabConfusableSource | undefined): string {
  return source === 'ai' ? 'AI' : source === 'dict' ? '词典' : ''
}

/** 单个易混词的长度上限。正常英文单词远低于此；超长基本是 AI 复读。 */
export const MAX_CONFUSABLE_WORD_LENGTH = 32

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/
const ENGLISH_TOKEN = /[A-Za-z][A-Za-z'’\-]*/g

/**
 * 把 AI 常见脏输出还原成「易混词」本身（唯一清洗口径）。
 *
 * 模型经常把说明文字一起塞进词形字段，并在跑飞时复读成：
 *   - `productivity 之外的 productivity 之外的 ductility` → `ductility`
 *   - `occupant 形近 occupant 音近 … 形近 ` → 去掉后只剩原词 → 由写入层丢弃
 *   - `presume 之外的 …（重复几千次）` → 没有真正的易混词 → 由写入层丢弃
 *   - `mild-mannered 不可用，改用 mildness` → `mildness`
 * 只对含中文的脏词取最后一个英文 token；正常词（含短语）原样返回。
 * 这里只做结构清洗，不判断「是不是原词」——同 lemma 的过滤是写入层的规则。
 */
export function cleanConfusableWord(raw: string, baseWord: string): string | null {
  let word = raw.replace(/^[\-*•\d.、\s]+/, '').trim()
  if (!word) return null
  if (CJK.test(word)) {
    const tokens = word.match(ENGLISH_TOKEN)
    word = tokens?.[tokens.length - 1] ?? ''
    // 说明文字复读到最后只剩原词：是跑飞，不是易混词
    if (word && normalizeWord(word) === normalizeWord(baseWord)) return null
  }
  word = word.trim()
  if (!word || word.length > MAX_CONFUSABLE_WORD_LENGTH) return null
  return word
}

export interface SanitizeConfusablesOptions {
  /**
   * 丢弃与原词同 lemma 的条目（AI 易混项要这样）。
   * 词典生成的拼写近邻里 ran / runs 是既有行为，默认保留。
   */
  dropSameLemma?: boolean
}

/**
 * 清洗一组易混项：还原词形、去掉复读 / 空条目，并按小写词形去重。
 * 全部被丢掉时返回 undefined；原本就干净时返回原数组（保住引用，避免白写库）。
 */
export function sanitizeConfusables(
  baseWord: string,
  list: VocabConfusable[] | undefined,
  opts: SanitizeConfusablesOptions = {},
): VocabConfusable[] | undefined {
  if (!list?.length) return list
  const baseLemma = opts.dropSameLemma ? lemmaOf(baseWord) : ''
  const seen = new Set<string>()
  const out: VocabConfusable[] = []
  let changed = false
  for (const c of list) {
    const word = cleanConfusableWord(c.word, baseWord)
    if (!word || (baseLemma && lemmaOf(word) === baseLemma)) {
      changed = true
      continue
    }
    const key = word.toLowerCase()
    if (seen.has(key)) {
      changed = true
      continue
    }
    seen.add(key)
    // 释义也走 `cleanGloss`：词典生成的条目常带 `\` 转义 / 多余空白。
    const meaning = cleanGloss(c.meaning) || undefined
    if (word !== c.word || (c.meaning !== undefined && meaning !== c.meaning)) changed = true
    out.push(meaning ? { word, meaning } : { word })
  }
  if (!out.length) return undefined
  return changed ? out : list
}
