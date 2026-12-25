import { describe, expect, it } from 'vitest'
import type { ArticleVocabEntry, VocabItem, VocabLibrary, VocabTombstone } from '../../types/document'
import { vocabItem } from '../testFixtures'
import { diffVocabLibraries } from './delta'
import { VOCAB_DELTA_FIELDS } from '../../../server/vocabDeltaProtocol.ts'

/**
 * 前后端增量协议契约：客户端 `diffVocabLibraries` 发出的字段名必须全在
 * 服务端 `server/vocabDeltaProtocol.ts` 清单里（服务端解析器按同一份字段收）。
 * 任一端改字段 / 加字段，这个测试会先红，提醒同步两端。
 */
describe('词库 delta 线协议字段', () => {
  it('客户端 diff 生成的全部字段与协议清单一致', () => {
    const item = (id: string, meaning = '义'): VocabItem =>
      vocabItem({ id, word: id, lemma: id, meaning })
    const entry = (articleId: string, lemma: string): ArticleVocabEntry => ({
      articleId,
      lemma,
      origin: 'manual',
      addedAt: '2026-01-01T00:00:00.000Z',
    })
    const tomb = (key: string): VocabTombstone => ({
      kind: 'item',
      key: `item:${key}`,
      at: '2026-01-01T00:00:00.000Z',
    })
    const prev: VocabLibrary = {
      schemaVersion: 4,
      items: [item('a'), item('b')],
      articleEntries: [entry('a1', 'a'), entry('a2', 'b')],
      sentenceTexts: { s1: 'one', s2: 'two' },
      tombstones: [tomb('old')],
    }
    const next: VocabLibrary = {
      schemaVersion: 4,
      items: [item('a', '改'), item('c')],
      articleEntries: [entry('a1', 'a'), entry('a3', 'c')],
      sentenceTexts: { s1: 'ONE', s3: 'three' },
      tombstones: [tomb('new')],
    }
    const delta = diffVocabLibraries(prev, next)
    expect(delta).not.toBeNull()
    expect(Object.keys(delta ?? {}).sort()).toEqual([...VOCAB_DELTA_FIELDS].sort())
  })
})
