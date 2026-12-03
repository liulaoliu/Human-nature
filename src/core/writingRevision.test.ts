import { describe, expect, it } from 'vitest'
import type { RevisionTarget, WritingFeedback, WritingIssue } from './writing'
import {
  buildRevisionCheckInstruction,
  missingRevisionChecks,
  nextWritingLoopAction,
  normalizeRevisionTargets,
  parseRevisionChecks,
  pickRevisionTargets,
  revisionGate,
  revisionTargetsAsIssues,
  revisionTargetsOf,
  rewriteRatio,
  rewriteTooShort,
  WRITING_LOOP_POLICY,
} from './writingRevision'

function issue(over: Partial<WritingIssue> = {}): WritingIssue {
  return {
    original: 'I have many experience.',
    suggestion: 'I have a lot of experience.',
    reason: 'experience 不可数',
    type: 'number',
    rule: 'countability',
    key: 'countability',
    severity: 'must-fix',
    ...over,
  }
}

function target(over: Partial<RevisionTarget> = {}): RevisionTarget {
  return {
    id: 't1',
    key: 'countability',
    rule: 'countability',
    original: 'I have many experience.',
    suggestion: 'I have a lot of experience.',
    severity: 'must-fix',
    ...over,
  }
}

function feedback(over: Partial<WritingFeedback> = {}): WritingFeedback {
  return {
    version: 2,
    scores: [],
    total: 0,
    max: 0,
    issues: [],
    ...over,
  }
}

describe('pickRevisionTargets：本轮只盯最该改的几条', () => {
  it('must-fix 优先于 improvement，再按影响排序', () => {
    const targets = pickRevisionTargets([
      issue({ original: 'teh', rule: 'word-spelling', key: 'word-spelling', severity: 'must-fix' }),
      issue({
        original: 'I like it very much.',
        rule: 'style-improvement',
        key: 'style-improvement',
        severity: 'improvement',
      }),
      issue({
        original: 'I went home, I was tired.',
        rule: 'comma-splice',
        key: 'comma-splice',
        suggestion: 'I went home. I was tired.',
      }),
    ])
    expect(targets.map((t) => t.rule)).toEqual(['comma-splice', 'word-spelling', 'style-improvement'])
    expect(targets[0].id).toBe('t1')
  })

  it('最多取 3 条，同分保持原顺序', () => {
    const targets = pickRevisionTargets(
      [
        issue({ original: 'a', rule: 'article-missing', key: 'article-missing' }),
        issue({ original: 'b', rule: 'article-wrong', key: 'article-wrong' }),
        issue({ original: 'c', rule: 'tense-choice', key: 'tense-choice' }),
        issue({ original: 'd', rule: 'word-spelling', key: 'word-spelling' }),
      ],
      3,
    )
    expect(targets).toHaveLength(3)
    // tense-choice（影响 10）先于冠词（11）；两条冠词同分时保持原顺序。
    expect(targets.map((t) => t.original)).toEqual(['c', 'a', 'b'])
  })

  it('同一个 key + 原句 + 改法只留一条；0 条时返回空', () => {
    expect(pickRevisionTargets([issue(), issue()], 3)).toHaveLength(1)
    expect(pickRevisionTargets([issue()], 0)).toEqual([])
  })
})

describe('revisionTargetsOf：验收后沿用同一组目标', () => {
  it('有 checks 时原样沿用，不再从新 issues 重选', () => {
    const first = target()
    const later = feedback({
      issues: [issue({ original: 'new problem', rule: 'word-spelling', key: 'word-spelling' })],
      verification: {
        checks: [{ ...first, status: 'remaining' }],
      },
    })
    expect(revisionTargetsOf(later)).toEqual([first])
  })

  it('没有 checks 时从 issues 现选，并转回批改列表的形状', () => {
    const targets = revisionTargetsOf(feedback({ issues: [issue()] }))
    expect(targets).toHaveLength(1)
    expect(revisionTargetsAsIssues(targets)[0]).toMatchObject({
      type: 'number',
      rule: 'countability',
      key: 'countability',
    })
  })
})

describe('normalizeRevisionTargets：草稿 / 历史恢复只认合法目标', () => {
  it('保留合法条目；坏 id / 坏 rule / 缺改法 / 坏 severity 丢掉', () => {
    const targets = normalizeRevisionTargets([
      target(),
      target({ id: 'bad' }),
      target({ id: 't2', rule: 'not-a-rule' as never }),
      target({ id: 't3', suggestion: '' }),
      target({ id: 't4', severity: 'oops' as never }),
      target({ id: 't1' }),
      { id: 't5', key: 'countability', rule: 'countability', original: 'a', suggestion: 'b', severity: 'improvement' },
    ])
    expect(targets).toHaveLength(2)
    expect(targets.map((t) => t.id)).toEqual(['t1', 't5'])
  })

  it('非数组 / 上限 0 返回空', () => {
    expect(normalizeRevisionTargets(null)).toEqual([])
    expect(normalizeRevisionTargets({ id: 't1' })).toEqual([])
    expect(normalizeRevisionTargets([target()], 0)).toEqual([])
  })
})

describe('buildRevisionCheckInstruction：只验收目标问题', () => {
  it('带目标 id / 原句 / 改法，并要求 fixed 逐字引用新稿', () => {
    const text = buildRevisionCheckInstruction([target()])
    expect(text).toContain('[t1]')
    expect(text).toContain('I have many experience.')
    expect(text).toContain('status=fixed')
    expect(text).toContain('quote 必须逐字引用新稿')
    expect(text).toContain('"checks"')
  })
})

describe('parseRevisionChecks：严格验收，不默认过关', () => {
  it('fixed 引用新稿原句；remaining 引用仍错的片段', () => {
    const parsed = parseRevisionChecks(
      JSON.stringify({
        checks: [
          { id: 't1', status: 'fixed', quote: 'I went home.' },
          { id: 't2', status: 'remaining', quote: 'He is teacher.' },
        ],
        summary: '还差冠词',
      }),
      {
        targets: [
          target({ id: 't1', key: 'comma-splice', rule: 'comma-splice', original: 'I went home, I was tired.' }),
          target({ id: 't2', key: 'article-missing', rule: 'article-missing', original: 'He is teacher.' }),
        ],
        newText: 'I went home. He is teacher.',
      },
    )
    expect(parsed?.checks.map((c) => c.status)).toEqual(['fixed', 'remaining'])
    expect(parsed?.summary).toBe('还差冠词')
  })

  it('fixed 的 quote 不在新稿里，或原样引用旧错句，都降为 unknown', () => {
    const notFound = parseRevisionChecks(
      JSON.stringify({ checks: [{ id: 't1', status: 'fixed', quote: 'I has experience.' }] }),
      { targets: [target()], newText: 'I have a lot of experience.' },
    )
    expect(notFound?.checks[0].status).toBe('unknown')

    const unchanged = parseRevisionChecks(
      JSON.stringify({ checks: [{ id: 't1', status: 'fixed', quote: 'I have many experience.' }] }),
      { targets: [target()], newText: 'I have many experience.' },
    )
    expect(unchanged?.checks[0].status).toBe('unknown')
  })

  it('漏掉的目标补 unknown；坏 id 不认；坏 JSON 返回 null', () => {
    const parsed = parseRevisionChecks(
      JSON.stringify({ checks: [{ id: 'bad', status: 'fixed', quote: 'I have a lot of experience.' }] }),
      { targets: [target()], newText: 'I have a lot of experience.' },
    )
    expect(parsed?.checks[0].status).toBe('unknown')
    expect(parsed?.checks[0].note).toContain('对不上')

    expect(parseRevisionChecks('不是 JSON', { targets: [target()], newText: 'x' })).toBeNull()
  })

  it('AI 用 key 不带 id 时，只允许唯一匹配', () => {
    const parsed = parseRevisionChecks(
      JSON.stringify({ checks: [{ key: 'countability', status: 'remaining' }] }),
      { targets: [target()], newText: 'I have many experience.' },
    )
    expect(parsed?.checks[0].status).toBe('remaining')
  })

  it('missingRevisionChecks 把所有目标标成待确认', () => {
    const verification = missingRevisionChecks([target(), target({ id: 't2' })])
    expect(verification.checks.every((c) => c.status === 'unknown')).toBe(true)
  })
})

describe('nextWritingLoopAction：没过关不让进下一篇', () => {
  const policy = WRITING_LOOP_POLICY

  it('没有目标 → next；首稿有目标 → rewrite；第二稿没验收 → verify', () => {
    expect(nextWritingLoopAction({ round: 1, targets: [] }).action).toBe('next')
    expect(nextWritingLoopAction({ round: 1, targets: [target()] }).action).toBe('rewrite')
    expect(nextWritingLoopAction({ round: 2, targets: [target()] }).action).toBe('verify')
  })

  it('全部 fixed → next；还有 remaining 且没到上限 → rewrite', () => {
    expect(
      nextWritingLoopAction({
        round: 2,
        targets: [target()],
        verification: { checks: [{ ...target(), status: 'fixed' }] },
        policy,
      }).action,
    ).toBe('next')

    const decision = nextWritingLoopAction({
      round: 2,
      targets: [target()],
      verification: { checks: [{ ...target(), status: 'remaining' }] },
      policy,
    })
    expect(decision.action).toBe('rewrite')
    expect(decision.remaining).toBe(1)
    expect(decision.reason).toContain('再改一稿')
  })

  it('到上限仍有 remaining → close；有 unknown → verify', () => {
    expect(
      nextWritingLoopAction({
        round: policy.maxRounds,
        targets: [target()],
        verification: { checks: [{ ...target(), status: 'remaining' }] },
        policy,
      }).action,
    ).toBe('close')

    const unknown = nextWritingLoopAction({
      round: 2,
      targets: [target()],
      verification: { checks: [{ ...target(), status: 'unknown' }] },
      policy,
    })
    expect(unknown.action).toBe('verify')
    expect(unknown.reason).toContain('无法自动确认')
  })
})

describe('revisionGate / 长度守卫', () => {
  it('统计 fixed / remaining / unknown，只有全部 fixed 才算过关', () => {
    expect(
      revisionGate([
        { ...target({ id: 't1' }), status: 'fixed' },
        { ...target({ id: 't2' }), status: 'remaining' },
      ]),
    ).toMatchObject({ total: 2, fixed: 1, remaining: 1, unknown: 0, allFixed: false })
    expect(
      revisionGate([
        { ...target({ id: 't1' }), status: 'fixed' },
        { ...target({ id: 't2' }), status: 'fixed' },
      ]).allFixed,
    ).toBe(true)
  })

  it('新稿删得太多给出提醒，不自动判过', () => {
    expect(rewriteRatio('one two three four', 'one two three')).toBeCloseTo(0.75)
    expect(rewriteTooShort('one two three four', 'one two')).toBe(true)
    expect(rewriteTooShort('one two three four', 'one two three')).toBe(false)
  })
})
