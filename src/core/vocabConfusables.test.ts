import { describe, it, expect } from 'vitest'
import {
  VOCAB_CONFUSABLE_SOURCES,
  cleanConfusableWord,
  confusableSourceLabel,
  isVocabConfusableSource,
  sanitizeConfusables,
} from './vocabConfusables'

describe('vocabConfusables', () => {
  it('合法来源只有 AI / 离线词典', () => {
    expect(VOCAB_CONFUSABLE_SOURCES).toEqual(['ai', 'dict'])
    expect(isVocabConfusableSource('ai')).toBe(true)
    expect(isVocabConfusableSource('dict')).toBe(true)
  })

  it('旧数据 / 脏值不猜来源', () => {
    expect(isVocabConfusableSource(undefined)).toBe(false)
    expect(isVocabConfusableSource(null)).toBe(false)
    expect(isVocabConfusableSource('manual')).toBe(false)
  })

  it('标签：没记录来源时返回空串', () => {
    expect(confusableSourceLabel('ai')).toBe('AI')
    expect(confusableSourceLabel('dict')).toBe('词典')
    expect(confusableSourceLabel(undefined)).toBe('')
  })
})

describe('cleanConfusableWord', () => {
  it('把 AI 写在词形前面的说明文字剥掉，只留真正的易混词', () => {
    expect(cleanConfusableWord('productivity 之外的 ductility', 'productivity')).toBe('ductility')
    expect(cleanConfusableWord('occupant 形近 occult', 'occupant')).toBe('occult')
    expect(cleanConfusableWord('mild-mannered 不可用，改用 mildness', 'mild-mannered')).toBe('mildness')
  })

  it('复读前缀仍能取出最后的词；只剩原词的跑飞整段丢掉', () => {
    expect(cleanConfusableWord('follower 之外的 follower 之外的 swallower', 'follower')).toBe('swallower')
    expect(cleanConfusableWord('occupant 形近 occupant 音近 occupant 形近 ', 'occupant')).toBeNull()
    expect(cleanConfusableWord('presume 之外的 '.repeat(500), 'presume')).toBeNull()
  })

  it('无中文说明的显式自身不在这里判（写入层会按 lemma 过滤）', () => {
    expect(cleanConfusableWord('presume', 'presume')).toBe('presume')
    expect(cleanConfusableWord('presumes', 'presume')).toBe('presumes')
  })

  it('空串 / 超长 → null', () => {
    expect(cleanConfusableWord('   ', 'presume')).toBeNull()
    expect(cleanConfusableWord('a'.repeat(33), 'presume')).toBeNull()
  })

  it('干净词形原样保留（含短语、连字符）', () => {
    expect(cleanConfusableWord('adopt', 'adapt')).toBe('adopt')
    expect(cleanConfusableWord('day-by-day', 'day-to-day')).toBe('day-by-day')
    expect(cleanConfusableWord('in charge of', 'charge')).toBe('in charge of')
  })
})

describe('sanitizeConfusables', () => {
  it('清洗 + 去重，保留释义；原本干净时返回同一引用', () => {
    const clean = [{ word: 'adopt', meaning: '采用' }]
    expect(sanitizeConfusables('adapt', clean)).toBe(clean)

    const messy = [
      { word: 'adapt 之外的 adopt', meaning: '采用' },
      { word: 'adopt', meaning: '重复' },
      { word: 'adapt 之外的 adept', meaning: '熟练的' },
      { word: 'adapt 之外的 adapt' },
    ]
    expect(sanitizeConfusables('adapt', messy, { dropSameLemma: true })).toEqual([
      { word: 'adopt', meaning: '采用' },
      { word: 'adept', meaning: '熟练的' },
    ])
  })

  it('释义也走 cleanGloss：去掉词典转义与多余空白', () => {
    const bs = String.fromCharCode(92)
    expect(
      sanitizeConfusables('adapt', [
        { word: 'adopt', meaning: `vt. 采用${bs}` },
        { word: 'adept', meaning: '  熟练的  ' },
      ]),
    ).toEqual([
      { word: 'adopt', meaning: 'vt. 采用' },
      { word: 'adept', meaning: '熟练的' },
    ])
  })

  it('默认不按 lemma 过滤（词典拼写近邻里的 ran / runs 要保留）', () => {
    expect(sanitizeConfusables('run', [{ word: 'ran' }, { word: 'runs' }])).toEqual([
      { word: 'ran' },
      { word: 'runs' },
    ])
  })

  it('全部是复读 / 原词时（dropSameLemma）返回 undefined', () => {
    expect(
      sanitizeConfusables('presume', [{ word: 'presume 之外的 '.repeat(100) }], { dropSameLemma: true }),
    ).toBeUndefined()
  })
})
