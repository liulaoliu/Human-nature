import { describe, it, expect } from 'vitest'
import { relearnProgress, studyCardView } from './studyView'
import { createLibrary } from './library'
import { vocabItem } from '../testFixtures'
import type { VocabItem } from '../../types/document'

function libraryWith(items: VocabItem[]) {
  return { ...createLibrary(), items }
}

/** 四个义项各不相同，`canQuizMeaning` 才出得了「正确 + 3 个干扰项」。 */
function quizLibrary(over: Partial<VocabItem> = {}) {
  return libraryWith([
    vocabItem({ id: 'vocab:a', word: 'alpha', meaning: '甲', ...over }),
    vocabItem({ id: 'vocab:b', word: 'beta', meaning: '乙' }),
    vocabItem({ id: 'vocab:c', word: 'gamma', meaning: '丙' }),
    vocabItem({ id: 'vocab:d', word: 'delta', meaning: '丁' }),
  ])
}

describe('studyCardView：当前卡与门禁', () => {
  it('取词库里的最新版本，而不是队列快照', () => {
    const snapshot = vocabItem({ id: 'vocab:a', word: 'old', meaning: '旧' })
    const latest = vocabItem({ id: 'vocab:a', word: 'new', meaning: '新' })
    const view = studyCardView({
      library: libraryWith([latest]),
      queue: [snapshot],
      index: 0,
      roundTotal: 1,
      retrying: false,
      meaningCleared: false,
    })
    expect(view.card?.word).toBe('new')
  })

  it('词库里找不到时退回队列快照', () => {
    const snapshot = vocabItem({ id: 'vocab:a', word: 'snapshot' })
    const view = studyCardView({
      library: libraryWith([]),
      queue: [snapshot],
      index: 0,
      roundTotal: 1,
      retrying: false,
      meaningCleared: false,
    })
    expect(view.card?.word).toBe('snapshot')
  })

  it('组末拼写测试的词优先于队列', () => {
    const view = studyCardView({
      library: libraryWith([vocabItem({ id: 'vocab:a', word: 'queue' })]),
      queue: [vocabItem({ id: 'vocab:a' })],
      index: 0,
      roundTotal: 1,
      retrying: false,
      meaningCleared: false,
      roundCard: vocabItem({ id: 'vocab:round', word: 'round' }),
    })
    expect(view.card?.word).toBe('round')
  })

  it('index 越过 roundTotal 才算加练卡', () => {
    const base = { library: quizLibrary(), queue: [vocabItem({ id: 'vocab:a' })], retrying: false, meaningCleared: false }
    expect(studyCardView({ ...base, index: 1, roundTotal: 1 }).isExtraCard).toBe(true)
    expect(studyCardView({ ...base, index: 0, roundTotal: 1 }).isExtraCard).toBe(false)
    expect(studyCardView({ ...base, index: 3, roundTotal: 0 }).isExtraCard).toBe(false)
  })

  it('重学卡不套「选释义」门禁（它走锤炼门禁）', () => {
    const card = vocabItem({ id: 'vocab:a', reviewState: { ...vocabItem().reviewState, relearn: 1 } })
    const view = studyCardView({
      library: quizLibrary({ reviewState: card.reviewState }),
      queue: [card],
      index: 0,
      roundTotal: 1,
      retrying: false,
      meaningCleared: true,
    })
    expect(view.relearning).toBe(true)
    expect(view.meaningRequired).toBe(false)
  })

  it('标过不认识且没重建记忆 → 先选释义；清掉门禁后放行', () => {
    const card = vocabItem({ id: 'vocab:a', tags: ['不认识'] })
    const base = { library: quizLibrary({ tags: ['不认识'] }), queue: [card], index: 0, roundTotal: 1, retrying: false }
    const pending = studyCardView({ ...base, meaningCleared: false })
    expect(pending.meaningRequired).toBe(true)
    expect(pending.meaningGate).toBe(true)
    expect(studyCardView({ ...base, meaningCleared: true }).meaningGate).toBe(false)
  })

  it('词库出不了四个选项时退回普通卡片，不卡门禁', () => {
    const card = vocabItem({ id: 'vocab:a', tags: ['不认识'] })
    const view = studyCardView({
      library: libraryWith([card]),
      queue: [card],
      index: 0,
      roundTotal: 1,
      retrying: false,
      meaningCleared: false,
    })
    expect(view.meaningRequired).toBe(false)
  })
})

describe('relearnProgress：本轮共有几个在重学 / 当前卡之后还剩几个', () => {
  const relearn = (n: number) => ({ ...vocabItem().reviewState, relearn: n })
  const item = (id: string, n: number) =>
    vocabItem({ id, word: id, lemma: id, meaning: id, reviewState: relearn(n) })

  it('只数 relearn > 0 的，普通词和新词不算', () => {
    const queue = [item('a', 1), item('b', 2), item('c', 0), item('d', 0)]
    expect(relearnProgress(queue, 0, queue)).toEqual({ total: 2, remaining: 1 })
  })

  it('remaining 不含当前卡：当前这张自己也在重学时不算进「还剩」', () => {
    const queue = [item('a', 1), item('b', 1), item('c', 1)]
    expect(relearnProgress(queue, 0, queue)).toEqual({ total: 3, remaining: 2 })
    expect(relearnProgress(queue, 1, queue)).toEqual({ total: 3, remaining: 1 })
    expect(relearnProgress(queue, 2, queue)).toEqual({ total: 3, remaining: 0 })
  })

  it('按词库最新状态算，不看队列快照（答对退出重学后数字要跟着变）', () => {
    const snapshot = [item('a', 1), item('b', 1)]
    // 词库里 a 已经答对两次、relearn 归 0；队列里还是旧快照
    const latest = [item('a', 0), item('b', 1)]
    expect(relearnProgress(snapshot, 0, latest)).toEqual({ total: 1, remaining: 1 })
  })

  it('加练让同一个词在队列里出现多次：按 id 去重，只算一个', () => {
    const a = item('a', 1)
    const queue = [a, item('b', 0), a, a]
    expect(relearnProgress(queue, 0, queue)).toEqual({ total: 1, remaining: 0 })
  })

  it('空队列 / null / 越界 index：0，不出现 NaN 或负数', () => {
    expect(relearnProgress([], 0, [])).toEqual({ total: 0, remaining: 0 })
    expect(relearnProgress(null, 0, [])).toEqual({ total: 0, remaining: 0 })
    const queue = [item('a', 1)]
    expect(relearnProgress(queue, 99, queue)).toEqual({ total: 1, remaining: 0 })
  })
})
