import { describe, it, expect } from 'vitest'
import { guardVocabLibrary, libraryErrors, validateLibrary, VocabLibraryFormatError } from './libraryValidate'
import { createLibrary, markWord } from './vocab'
import { TEST_NOW, vocabItem } from './testFixtures'

/**
 * 词库不变量校验：数据是唯一资产，这里负责在「导入的 JSON / 手改过的库 / 老版本残留」
 * 进来时把结构问题指出来（error 必须在迁移时被修掉）。
 */
describe('validateLibrary：error', () => {
  it('正常库（含 markWord 产物）没有 error', () => {
    const lib = markWord(createLibrary(), { word: 'run', articleId: 'A' }, TEST_NOW).library
    expect(libraryErrors(lib)).toEqual([])
  })

  it('抓：lemma 重复 / status 非法 / 时间不是 ISO / reviewState 坏', () => {
    const bad = {
      schemaVersion: 1,
      items: [
        vocabItem({ id: 'vocab:run', word: 'run', lemma: 'run' }),
        vocabItem({ id: 'vocab:run2', word: 'running', lemma: 'run' }), // lemma 重复
        vocabItem({ id: 'vocab:x', word: 'x', lemma: 'x', status: 'nope' as never }),
        vocabItem({ id: 'vocab:y', word: 'y', lemma: 'y', createdAt: '昨天' }),
        vocabItem({ id: 'vocab:z', word: 'z', lemma: 'z', reviewState: {} as never }),
      ],
    }
    const msgs = libraryErrors(bad).map((i) => i.message).join(' | ')
    expect(msgs).toContain('lemma 重复')
    expect(msgs).toContain('status 非法')
    expect(msgs).toContain('createdAt')
    expect(msgs).toContain('reviewState')
  })

  it('非对象 / items 不是数组 → 全灭但不炸', () => {
    expect(libraryErrors(null).length).toBeGreaterThan(0)
    expect(libraryErrors({ schemaVersion: 1, items: 'nope' }).map((i) => i.message)).toContain('items 不是数组')
  })
})

describe('validateLibrary：warn', () => {
  it('id 与 lemma 不一致 / 例句缺 text → 只 warn，不算致命', () => {
    const issues = validateLibrary({
      schemaVersion: 1,
      items: [vocabItem({ id: 'vocab:old-name', word: 'run', lemma: 'run', examples: [{ text: '  ' }] })],
    })
    expect(issues.every((i) => i.level === 'warn')).toBe(true)
    expect(issues.map((i) => i.message).join(' | ')).toContain('id 与 lemma 不一致')
  })
})

describe('guardVocabLibrary：外部/本机镜像运行时守卫（R-7）', () => {
  it('顶层坏形状直接抛 VocabLibraryFormatError，不静默当空库', () => {
    for (const bad of [null, undefined, 'text', 42, [], { schemaVersion: 1 }, { items: 'nope' }]) {
      expect(() => guardVocabLibrary(bad), JSON.stringify(bad)).toThrow(VocabLibraryFormatError)
    }
  })

  it('合法词库原样返回（保住引用，避免误判脏数据）', () => {
    const lib = { ...createLibrary(), items: [vocabItem({ id: 'w1', word: 'w1', lemma: 'w1' })] }
    const guarded = guardVocabLibrary(lib)
    expect(guarded.library).toBe(lib)
    expect(guarded.warnings).toEqual([])
    expect(guarded.droppedItems).toBe(0)
  })

  it('过滤坏条目并计数/给原因，留下好条目与老数据兼容字段', () => {
    const good = vocabItem({ id: 'w1', word: 'w1', lemma: 'w1' })
    const legacy = { id: 'old', word: '', lemma: 'old-lemma', status: 'unqueried' }
    const guarded = guardVocabLibrary({
      schemaVersion: 1,
      items: [good, null, 'x', [], { id: 'bad' }, { id: 'bad2', word: 1, lemma: 2 }, legacy],
      articleEntries: [
        { articleId: 'a1', lemma: 'w1', origin: 'manual', addedAt: '2026-10-24T00:00:00.000Z' },
        null,
        { articleId: '', lemma: 'x' },
        { articleId: 'a2' },
      ],
      sentenceTexts: { ok: 'text', badNum: 3, badNull: null } as unknown as Record<string, string>,
      tombstones: [{ key: 'item:1', at: '2026-10-24T00:00:00.000Z', kind: 'item' }, null, { at: 'x' }],
    })
    expect(guarded.droppedItems).toBe(5)
    expect(guarded.library.items.map((it) => it.id)).toEqual(['w1', 'old'])
    expect(guarded.droppedArticleEntries).toBe(3)
    expect(guarded.library.articleEntries).toHaveLength(1)
    expect(guarded.library.sentenceTexts).toEqual({ ok: 'text' })
    expect(guarded.library.tombstones).toHaveLength(1)
    expect(guarded.warnings.length).toBeGreaterThanOrEqual(8)
  })

  it('sentenceTexts / tombstones 类型不对时丢弃并提示，不让 hydrate 崩', () => {
    const guarded = guardVocabLibrary({
      schemaVersion: 1,
      items: [vocabItem({ id: 'w1', word: 'w1', lemma: 'w1' })],
      sentenceTexts: ['not', 'object'],
      tombstones: 'nope',
      articleEntries: { bad: true },
    })
    expect(guarded.library.sentenceTexts).toBeUndefined()
    expect(guarded.library.tombstones).toBeUndefined()
    expect(guarded.library.articleEntries).toBeUndefined()
    expect(guarded.warnings.join('|')).toMatch(/sentenceTexts.*不是对象/)
    expect(guarded.warnings.join('|')).toMatch(/tombstones.*不是数组/)
    expect(guarded.warnings.join('|')).toMatch(/articleEntries.*不是数组/)
  })
})
