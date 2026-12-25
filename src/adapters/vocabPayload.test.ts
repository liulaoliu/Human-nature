import { describe, expect, it } from 'vitest'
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
})
