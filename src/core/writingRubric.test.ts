import { describe, expect, it } from 'vitest'
import {
  PARAGRAPH_RUBRIC_DIMENSIONS,
  paragraphRubricPriority,
  paragraphRubricPrompt,
  parseParagraphRubric,
  wantsParagraphRubric,
} from './writingRubric'

const scores = {
  topicFocus: 2,
  support: 3,
  specificity: 1,
  organization: 2,
  closure: 3,
} as const

describe('parseParagraphRubric：段落评分是外部输入，必须整块可信', () => {
  it('五项 1–3 齐全时解析，并自动算最低分优先项', () => {
    const rubric = parseParagraphRubric({ scores, summary: ' 补一个具体例子 ' })
    expect(rubric?.scores).toEqual(scores)
    expect(rubric?.priority).toBe('specificity')
    expect(rubric?.summary).toBe('补一个具体例子')
  })

  it('缺项 / 越界 / 非整数 / 非对象一律丢弃，不读半套分数', () => {
    expect(parseParagraphRubric(null)).toBeNull()
    expect(parseParagraphRubric({ scores: { ...scores, closure: 0 } })).toBeNull()
    expect(parseParagraphRubric({ scores: { ...scores, closure: 4 } })).toBeNull()
    expect(parseParagraphRubric({ scores: { ...scores, closure: 2.5 } })).toBeNull()
    const { closure: _closure, ...missing } = scores
    expect(parseParagraphRubric({ scores: missing })).toBeNull()
  })

  it('同分时按维度顺序取优先项；summary 截到 120 字', () => {
    expect(
      paragraphRubricPriority({
        topicFocus: 2,
        support: 2,
        specificity: 2,
        organization: 2,
        closure: 2,
      }),
    ).toBe('topicFocus')
    const rubric = parseParagraphRubric({ scores, summary: 'x'.repeat(200) })
    expect(rubric?.summary).toHaveLength(120)
  })
})

describe('wantsParagraphRubric：单句仿写不硬套段落评分', () => {
  it('明确要段落 / 短文 / 邮件时启用', () => {
    expect(wantsParagraphRubric('写一段关于周末的计划', 'I will go home.')).toBe(true)
    expect(wantsParagraphRubric('Write a short paragraph', 'It is fine.')).toBe(true)
  })

  it('两句以上且达到长度才启用；单句长句不启用', () => {
    expect(
      wantsParagraphRubric('用这个结构写三句', 'I like reading. It helps me relax. Reading also teaches me new things.'),
    ).toBe(true)
    expect(
      wantsParagraphRubric(
        '用这个结构写一句',
        'Although the weather was terrible, we still decided to go hiking because we had planned it for weeks.',
      ),
    ).toBe(false)
    expect(wantsParagraphRubric('写三句', '')).toBe(false)
  })
})

describe('paragraphRubricPrompt：结构 / 衔接只打分，不进 issues', () => {
  it('列出五个维度，并明确禁止塞进 issues', () => {
    const text = paragraphRubricPrompt()
    for (const d of PARAGRAPH_RUBRIC_DIMENSIONS) expect(text).toContain(d.key)
    expect(text).toContain('不要写进 issues')
    expect(text).toContain('段落结构 / 衔接')
  })
})
