import { describe, expect, it } from 'vitest'
import type { VocabLibrary } from '../types/document'
import { createLibrary } from '../core/vocab'
import { vocabItem } from '../core/testFixtures'
import { compactSentenceTexts } from '../core/vocab/sentenceTexts'
import { serializeVocabPayload } from './vocabPayload'

function sampleLibrary() {
  const source = {
    articleId: 'art-1',
    fileName: null,
    sentenceId: 's1',
    sentenceText: 'The bank raised its rate.',
  }
  return {
    ...createLibrary(),
    items: [
      vocabItem({ id: 'a', lemma: 'bank', source }),
      vocabItem({ id: 'b', lemma: 'rate', source, contexts: [{ ...source, at: '2026-10-24T00:00:00.000Z' }] }),
    ],
    articleEntries: [
      {
        articleId: 'art-1',
        lemma: 'bank',
        origin: 'manual' as const,
        addedAt: '2026-10-24T00:00:00.000Z',
        sentenceId: 's1',
        sentenceText: source.sentenceText,
      },
    ],
  }
}

describe('serializeVocabPayload：异步整库序列化', () => {
  it('Blob 文本与同步 JSON.stringify(compactSentenceTexts(...)) 完全一致', async () => {
    const lib = sampleLibrary()
    const payload = await serializeVocabPayload(lib, { budgetMs: 0 })
    const text = await payload.blob.text()
    expect(text).toBe(JSON.stringify(compactSentenceTexts(lib)))
    expect(payload.count).toBe(2)
    // 原对象不被改写（页面状态仍保留 source.sentenceText）
    expect(lib.items[0].source?.sentenceText).toBe('The bank raised its rate.')
  })

  it('按预算让出主线程，且不依赖真实计时器', async () => {
    const lib = sampleLibrary()
    let yields = 0
    let tick = 0
    const payload = await serializeVocabPayload(lib, {
      budgetMs: 1,
      now: () => tick++ * 2,
      yieldNow: async () => {
        yields++
      },
    })
    expect(yields).toBeGreaterThan(0)
    expect(JSON.parse(await payload.blob.text()).items).toHaveLength(2)
  })

  it('超长字符串跨 64KB 分片边界时仍与 JSON.stringify 一致', async () => {
    const long = '中文😀"\
'.repeat(20_000)
    const lib = {
      ...sampleLibrary(),
      items: [vocabItem({ id: 'long', lemma: 'long', source: { articleId: 'a', fileName: null, sentenceId: 's', sentenceText: long } })],
    }
    const payload = await serializeVocabPayload(lib, { budgetMs: 1, now: (() => { let t = 0; return () => t++ * 2 })(), yieldNow: async () => {} })
    expect(await payload.blob.text()).toBe(JSON.stringify(compactSentenceTexts(lib)))
  })
})

describe('serializeVocabPayload：与 JSON.stringify 的随机差分', () => {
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
  function weirdString(rand: () => number): string {
    const pool = [
      'plain',
      'quote"back' + String.fromCharCode(92) + 'slash',
      'line\nbreak\ttab\r',
      '控制\u0000\u001f字符',
      '中文 😀 𐍈',
      '\u2028\u2029',
      '\u0041 不是转义',
      '<>&/',
      '',
    ]
    return pick(rand, pool)
  }
  function randomValue(rand: () => number, depth: number): unknown {
    const r = rand()
    if (depth <= 0 || r < 0.35) {
      return pick(rand, [
        null,
        true,
        false,
        0,
        -0,
        1,
        -1.5,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        undefined,
        weirdString(rand),
      ])
    }
    if (r < 0.6) {
      return Array.from({ length: Math.floor(rand() * 5) }, () => randomValue(rand, depth - 1))
    }
    const obj: Record<string, unknown> = {}
    const n = Math.floor(rand() * 5)
    for (let i = 0; i < n; i++) {
      const key = pick(rand, ['a', 'b', '1', '01', '含"键' + String.fromCharCode(92), '😀', '', weirdString(rand)])
      obj[key] = randomValue(rand, depth - 1)
    }
    return obj
  }
  function randomLibrary(seed: number): VocabLibrary {
    const rand = rng(seed)
    const items = Array.from({ length: 20 + Math.floor(rand() * 30) }, (_, i) => {
      const source = {
        articleId: pick(rand, ['art-1', 'art-2', '标题\0x']),
        fileName: null,
        sentenceId: pick(rand, ['s1', 's2', 's3', null]),
        sentenceText: weirdString(rand),
      }
      const base = vocabItem({
        id: `w${i}`,
        word: `w${i}`,
        lemma: `w${i}`,
        source,
      })
      if (rand() < 0.3) {
        base.contexts = [{ ...source, at: '2026-10-24T00:00:00.000Z' }]
      }
      if (rand() < 0.2) {
        ;(base as unknown as Record<string, unknown>).extra = randomValue(rand, 2)
      }
      if (rand() < 0.1) {
        ;(base as unknown as Record<string, unknown>).optionalUndefined = undefined
      }
      return base
    })
    const lib = {
      ...createLibrary(),
      items,
      articleEntries: Array.from({ length: Math.floor(rand() * 10) }, (_, i) => ({
        articleId: pick(rand, ['art-1', 'art-2']),
        lemma: `w${i}`,
        origin: 'manual' as const,
        addedAt: '2026-10-24T00:00:00.000Z',
        sentenceId: pick(rand, ['s1', 's2', null]),
        sentenceText: weirdString(rand),
      })),
      tombstones: Array.from({ length: Math.floor(rand() * 4) }, (_, i) => ({
        key: `k${i}`,
        at: '2026-10-24T00:00:00.000Z',
        kind: pick(rand, ['item', 'article']),
      })),
      sentenceTexts: Object.fromEntries(
        Array.from({ length: Math.floor(rand() * 6) }, (_, i) => [
          pick(rand, ['art-1\0s1', 'art-2\0s2', `key"${String.fromCharCode(92)}${i}`]),
          weirdString(rand),
        ]),
      ),
    }
    if (rand() < 0.3) {
      ;(lib as unknown as Record<string, unknown>).extraField = randomValue(rand, 2)
    }
    ;(lib as unknown as Record<string, unknown>).undefinedField = undefined
    return lib as VocabLibrary
  }

  it('随机词库 + 奇怪 JSON 值：Blob 文本始终与同步路径逐字节一致', async () => {
    for (let seed = 1; seed <= 15; seed++) {
      const lib = randomLibrary(seed)
      const expected = JSON.stringify(compactSentenceTexts(lib))
      let tick = 0
      const sync = await serializeVocabPayload(lib, {
        budgetMs: 0,
        now: () => tick++ * 2,
        yieldNow: async () => {},
      })
      expect(await sync.blob.text(), `seed=${seed} budget=0`).toBe(expected)
      const asyncPayload = await serializeVocabPayload(lib, {
        budgetMs: 1,
        now: () => tick++ * 2,
        yieldNow: async () => {},
      })
      expect(await asyncPayload.blob.text(), `seed=${seed} budget=1`).toBe(expected)
    }
  })
})
