import { describe, expect, it } from 'vitest'
import { createLibrary } from '../vocab'
import { vocabItem } from '../testFixtures'
import { compactSentenceTexts, compactSentenceTextsAsync, hydrateSentenceTexts, sentenceTextKey } from './sentenceTexts'

const SENTENCE = 'The bank raised its rate.'
const source = (text = SENTENCE) => ({
  articleId: 'art-1',
  fileName: null,
  sentenceId: 's1',
  sentenceText: text,
})

function libraryWithDuplicates() {
  return {
    ...createLibrary(),
    items: [
      vocabItem({ id: 'a', lemma: 'bank', source: source() }),
      vocabItem({
        id: 'b',
        lemma: 'rate',
        source: source(),
        contexts: [{ articleId: 'art-1', fileName: null, sentenceId: 's1', sentenceText: SENTENCE, at: '2026-10-24T00:00:00.000Z' }],
      }),
    ],
    articleEntries: [
      { articleId: 'art-1', lemma: 'bank', origin: 'manual' as const, addedAt: '2026-10-24T00:00:00.000Z', sentenceId: 's1', sentenceText: SENTENCE },
    ],
  }
}

describe('sentenceTexts：同一句只存一份', () => {
  it('compact 把 source / contexts / articleEntries 的原文收进共享表', () => {
    const lib = libraryWithDuplicates()
    const key = sentenceTextKey({ articleId: 'art-1', sentenceId: 's1' })
    const next = compactSentenceTexts(lib)

    expect(next.sentenceTexts).toEqual({ [key]: SENTENCE })
    expect(next.items[0].source?.sentenceText).toBe('')
    expect(next.items[1].source?.sentenceText).toBe('')
    expect(next.items[1].contexts?.[0].sentenceText).toBe('')
    expect(next.articleEntries?.[0].sentenceText).toBe('')
  })

  it('hydrate 再把原文补回所有引用', () => {
    const back = hydrateSentenceTexts(compactSentenceTexts(libraryWithDuplicates()))
    expect(back.items[0].source?.sentenceText).toBe(SENTENCE)
    expect(back.items[1].contexts?.[0].sentenceText).toBe(SENTENCE)
    expect(back.articleEntries?.[0].sentenceText).toBe(SENTENCE)
  })

  it('compact 幂等：第二次不会越压越少', () => {
    const once = compactSentenceTexts(libraryWithDuplicates())
    const twice = compactSentenceTexts(once)
    expect(twice).toEqual(once)
  })

  it('同一句 id 文本不一致（比如改过正文）→ 不共享，保留各自原文', () => {
    const lib = libraryWithDuplicates()
    lib.items[1].source = source('The bank raised its rates.')
    const next = compactSentenceTexts(lib)

    expect(next.sentenceTexts).toBeUndefined()
    expect(next.items[0].source?.sentenceText).toBe(SENTENCE)
    expect(next.items[1].source?.sentenceText).toBe('The bank raised its rates.')
  })

  it('没有 sentenceId 的引用不参与共享', () => {
    const lib = {
      ...createLibrary(),
      items: [vocabItem({ id: 'a', lemma: 'bank', source: { articleId: 'art-1', fileName: null, sentenceId: null, sentenceText: SENTENCE } })],
    }
    const next = compactSentenceTexts(lib)
    expect(next.sentenceTexts).toBeUndefined()
    expect(next.items[0].source?.sentenceText).toBe(SENTENCE)
  })

  it('旧数据只有共享表、引用里没有原文 → hydrate 能补回来', () => {
    const key = sentenceTextKey({ articleId: 'art-1', sentenceId: 's1' })
    const lib = {
      ...createLibrary(),
      items: [
        vocabItem({
          id: 'a',
          lemma: 'bank',
          source: { articleId: 'art-1', fileName: null, sentenceId: 's1', sentenceText: '' },
        }),
      ],
      sentenceTexts: { [key]: SENTENCE },
    }
    expect(hydrateSentenceTexts(lib).items[0].source?.sentenceText).toBe(SENTENCE)
  })
})


describe('compactSentenceTextsAsync：分片压缩', () => {
  it('结果与同步版完全一致，并在预算用尽时让出主线程', async () => {
    const cases = [
      libraryWithDuplicates(),
      // 有冲突（同键不同句）：不共享
      (() => {
        const lib = libraryWithDuplicates()
        lib.items[1].source = source('The bank raised its rates.')
        return lib
      })(),
      // 只有没人引用的旧共享表：清掉
      {
        ...createLibrary(),
        items: [vocabItem({ id: 'a', lemma: 'bank', source: { articleId: 'art-1', fileName: null, sentenceId: null, sentenceText: SENTENCE } })],
        sentenceTexts: { orphan: SENTENCE },
      },
      // 全空：返回原对象
      createLibrary(),
    ]
    for (const lib of cases) {
      let yields = 0
      let tick = 0
      const got = await compactSentenceTextsAsync(lib, {
        budgetMs: 1,
        now: () => tick++ * 2,
        yieldNow: async () => {
          yields++
        },
      })
      const want = compactSentenceTexts(lib)
      expect(got).toEqual(want)
      if (want === lib) expect(got).toBe(lib)
    }
    const lib = libraryWithDuplicates()
    let yields = 0
    let tick = 0
    await compactSentenceTextsAsync(lib, {
      budgetMs: 1,
      now: () => tick++ * 2,
      yieldNow: async () => {
        yields++
      },
    })
    expect(yields).toBeGreaterThan(0)
  })
})


/** 简单确定性 PRNG：用例失败时可复现，不依赖 Math.random。 */
function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 0x100000000
  }
}

function pick<T>(rand: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rand() * arr.length)] as T
}

/** 随机词库：故意覆盖重复句、冲突句、孤立共享表、特殊字符、空字段与混合引用。 */
function randomLibrary(seed: number) {
  const rand = rng(seed)
  const texts = ['The bank raised its rate.', 'He said "hi" \ ok', '中文句子 😀', 'line1\nline2', '  ', '']
  const articles = ['art-1', 'art-2', '标题: 含特殊字符\u0000x']
  const sids = ['s1', 's2', 's3', null, '']
  const makeRef = (): { articleId: string; fileName: string | null; sentenceId: string | null; sentenceText: string } => {
    const articleId = pick(rand, articles)
    const sentenceId = pick(rand, sids)
    return {
      articleId,
      fileName: rand() < 0.2 ? null : articleId,
      sentenceId,
      sentenceText: rand() < 0.85 ? pick(rand, texts) : '',
    }
  }
  const n = Math.floor(rand() * 18)
  const items = Array.from({ length: n }, (_, i) => {
    const item = vocabItem({
      id: `w${i}`,
      word: `word${i}`,
      lemma: `lemma${i}`,
      source: rand() < 0.15 ? null : makeRef(),
    })
    if (rand() < 0.5) {
      item.contexts = Array.from({ length: 1 + Math.floor(rand() * 3) }, () => ({
        ...makeRef(),
        at: '2026-10-24T00:00:00.000Z',
      }))
    }
    return item
  })
  const articleEntries = Array.from({ length: Math.floor(rand() * 8) }, (_, i) => ({
    articleId: pick(rand, articles),
    lemma: `lemma${Math.floor(rand() * Math.max(1, n))}`,
    origin: 'manual' as const,
    addedAt: `2026-10-24T00:00:0${i}.000Z`,
    sentenceId: pick(rand, sids),
    ...(rand() < 0.7 ? { sentenceText: pick(rand, texts) } : {}),
  }))
  const sentenceTexts: Record<string, string> = {}
  const keyCount = Math.floor(rand() * 6)
  for (let k = 0; k < keyCount; k++) {
    const article = pick(rand, articles)
    const sid = pick(rand, ['s1', 's2', 's3', 'missing'])
    sentenceTexts[`${article}\u0000${sid}`] = pick(rand, texts)
  }
  if (rand() < 0.2) sentenceTexts.orphan = 'orphan text'
  return {
    ...createLibrary(),
    items,
    articleEntries,
    sentenceTexts,
  }
}

describe('sentenceTexts：同步 / 异步行内差分', () => {
  it('随机词库（含冲突/孤立表/特殊字符）下两版结果完全一致、幂等且可 hydrate', async () => {
    for (let seed = 1; seed <= 60; seed++) {
      const lib = randomLibrary(seed)
      const want = compactSentenceTexts(lib)
      let tick = 0
      const got = await compactSentenceTextsAsync(lib, {
        budgetMs: 1,
        now: () => tick++ * 2,
        yieldNow: async () => {},
      })
      expect(got, `seed=${seed}`).toEqual(want)
      if (want === lib) expect(got, `同引用 seed=${seed}`).toBe(lib)
      // 两个实现从同一输入出发后续再压一遍也必须走同一条路。
      expect(compactSentenceTexts(got), `二次压缩 seed=${seed}`).toEqual(compactSentenceTexts(want))
      expect(hydrateSentenceTexts(got).items, `hydrate seed=${seed}`).toHaveLength(lib.items.length)
    }
  })
})
