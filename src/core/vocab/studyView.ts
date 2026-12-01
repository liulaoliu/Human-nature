import type { VocabItem, VocabLibrary } from '../../types/document'
import { canQuizMeaning, isRelearning, needsMeaningCheck } from './review'

/**
 * 本轮重学进度：共有多少个词在重学、当前卡之后还剩多少个。
 *
 * **每次渲染按词库最新状态重算**（不做冻结）：
 * `relearn` 是 SRS 中间态（答对一次仍在重学，连续两次答对才退出），
 * 开轮冻结的数字在答题过程中会变成谎言——用户明确要求「动态」。
 *
 * 两个口径上的细节：
 * - 用**词库最新状态**而不是队列快照：队列是开轮时的快照，判过的词 `relearn` 已经变了；
 * - **按 id 去重**：同一个词因为加练会在队列里出现多次，只算一个；
 * - `remaining` 不含当前卡（它已经在练了，说「还剩」会重复计数）。
 */
export interface RelearnProgress {
  /** 本轮共有多少个不同的词在重学。 */
  total: number
  /** 当前卡之后还有多少个在重学（不含当前卡）。 */
  remaining: number
}

export function relearnProgress(
  queue: readonly VocabItem[] | null | undefined,
  index: number,
  items: readonly VocabItem[],
): RelearnProgress {
  if (!queue?.length) return { total: 0, remaining: 0 }
  const latest = new Map(items.map((it) => [it.id, it]))
  const stateOf = (it: VocabItem) => latest.get(it.id) ?? it

  const relearning = new Set<string>()
  for (const it of queue) if (isRelearning(stateOf(it))) relearning.add(it.id)

  // 当前卡自己的 id：它在队列里可能因为加练再次出现，但那还是「这一个词」，
  // 不算进「还剩」——「还剩 N 个」说的是**别的**词。
  const currentId = queue[Math.max(0, index)]?.id

  const after = new Set<string>()
  for (let i = Math.max(0, index + 1); i < queue.length; i++) {
    const it = queue[i]
    if (it && it.id !== currentId && relearning.has(it.id)) after.add(it.id)
  }
  return { total: relearning.size, remaining: after.size }
}

export interface StudyCardViewParams {
  library: VocabLibrary
  queue: VocabItem[] | null
  index: number
  /** 本轮总数（进度分母）；加练卡从它之后开始。 */
  roundTotal: number
  /** 收尾「重练忘记的」：标过不认识的词也要先选释义。 */
  retrying: boolean
  /** 本卡是否已经通过「选中文释义」这一关。 */
  meaningCleared: boolean
  /** 组末拼写测试的当前词；非空时整页显示它。 */
  roundCard?: VocabItem | null
}

export interface StudyCardView {
  card: VocabItem | null
  /** 忘记 / 模糊后被追加到队尾的加练卡。 */
  isExtraCard: boolean
  relearning: boolean
  meaningRequired: boolean
  meaningGate: boolean
}

/**
 * 当前卡与两道门禁的派生（纯函数）。
 *
 * 优先取词库最新（评分 / 编辑后立刻反映），队列快照兜底；组末拼写测试时换成测试里的词。
 * 规则本身都在 `review.ts`，这里只负责「先看谁、再套哪条」。
 */
export function studyCardView({
  library,
  queue,
  index,
  roundTotal,
  retrying,
  meaningCleared,
  roundCard,
}: StudyCardViewParams): StudyCardView {
  const card =
    roundCard ??
    (queue && index < queue.length
      ? (library.items.find((it) => it.id === queue[index].id) ?? queue[index])
      : null)
  const isExtraCard = !!queue && roundTotal > 0 && index >= roundTotal
  const relearning = !!card && isRelearning(card)
  const meaningRequired =
    !!card &&
    !relearning &&
    needsMeaningCheck(card, { extra: isExtraCard, retrying }) &&
    canQuizMeaning(card, library.items)
  return {
    card,
    isExtraCard,
    relearning,
    meaningRequired,
    meaningGate: meaningRequired && !meaningCleared,
  }
}
