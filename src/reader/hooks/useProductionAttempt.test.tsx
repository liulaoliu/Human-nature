// @vitest-environment jsdom
import { useState } from 'react'
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ProductionPrompt } from '../../core/production'
import type { WritingRecord } from '../../core/writing'
import { useProductionAttempt, type UseProductionAttemptParams } from './useProductionAttempt'

const feedbackRaw = JSON.stringify({
  version: 2,
  scores: [{ dimension: '意思', score: 40, max: 40 }],
  total: 40,
  max: 40,
  issues: [],
  recommendations: [],
  polished: 'I will follow up this afternoon.',
  summary: '表达清楚。',
})

const prompt: ProductionPrompt = {
  id: 'p1',
  zh: '跟同事说明你下午会跟进。',
  goal: '说明进度',
  targets: [{ id: 'v1|self|word', itemId: 'v1', kind: 'word', text: 'run', meaning: '跑' }],
}

function setup(overrides: Partial<UseProductionAttemptParams> = {}) {
  let records: WritingRecord[] = []
  const callAi = vi.fn(async () => feedbackRaw)
  const ensureAi = vi.fn(async () => true)
  const copy = vi.fn(async () => true)
  const flash = vi.fn()
  const recordActivity = vi.fn()
  const onNext = vi.fn()
  const onDone = vi.fn()
  const hook = renderHook(() => {
    const [writingHistory, setWritingHistory] = useState<WritingRecord[]>([])
    records = writingHistory
    return useProductionAttempt({
      current: prompt,
      sessionTopic: '跟进进度',
      sessionMode: 'full',
      sessionId: 's1',
      articleIdentity: 'A',
      articleTitle: 'A',
      hasNext: true,
      onNext,
      onDone,
      setWritingHistory,
      recordActivity,
      ensureAi,
      callAi,
      copy,
      flash,
      now: () => new Date('2026-11-05T10:00:00.000Z'),
      ...overrides,
    })
  })
  return {
    ...hook,
    callAi,
    ensureAi,
    copy,
    flash,
    recordActivity,
    onNext,
    onDone,
    getRecords: () => records,
  }
}

describe('useProductionAttempt：一题作答状态机', () => {
  it('批改失败不清答案，也不落库', async () => {
    const h = setup({ callAi: vi.fn(async () => '这不是 JSON') })
    act(() => h.result.current.setAnswer('I run daily.'))
    await act(async () => {
      await h.result.current.grade()
    })
    expect(h.result.current.answer).toBe('I run daily.')
    expect(h.result.current.feedback).toBeNull()
    expect(h.result.current.error).toContain('没解析出批改结果')
    expect(h.getRecords()).toHaveLength(0)
    expect(h.result.current.grading).toBe(false)
  })

  it('粘回坏 JSON 不落库，也不清掉待粘回的提示词', async () => {
    const h = setup({ ensureAi: vi.fn(async () => false) })
    act(() => h.result.current.setAnswer('I run daily.'))
    await act(async () => {
      await h.result.current.grade()
    })
    expect(h.result.current.pasteKind).toBe('feedback')
    expect(h.result.current.pendingPrompt).not.toBe('')

    act(() => h.result.current.applyFeedbackPaste('{"version":2'))
    expect(h.result.current.error).toContain('没解析出批改结果')
    expect(h.getRecords()).toHaveLength(0)
    expect(h.result.current.pendingPrompt).not.toBe('')

    act(() => h.result.current.applyFeedbackPaste(feedbackRaw))
    expect(h.getRecords()).toHaveLength(1)
    expect(h.result.current.feedback?.total).toBe(40)
  })

  it('重写进入第二稿：清掉当前批改，把上一稿留给下一轮', async () => {
    const h = setup()
    act(() => h.result.current.setAnswer('I run daily.'))
    await act(async () => {
      await h.result.current.grade()
    })
    expect(h.result.current.round).toBe(1)
    expect(h.result.current.feedback).not.toBeNull()

    act(() => h.result.current.rewrite())
    expect(h.result.current.round).toBe(2)
    expect(h.result.current.feedback).toBeNull()
    expect(h.result.current.previousFeedback?.total).toBe(40)
    expect(h.result.current.hits).toEqual([])

    act(() => h.result.current.setAnswer('I run every day.'))
    await act(async () => {
      await h.result.current.grade()
    })
    expect(h.result.current.round).toBe(2)
    expect(h.getRecords()).toHaveLength(2)
  })

  it('第二稿只验收目标：没改好不许下一题，改好才放行', async () => {
    const issueRaw = JSON.stringify({
      version: 2,
      scores: [{ dimension: '表达', score: 30, max: 40 }],
      total: 30,
      max: 40,
      issues: [
        {
          original: 'I run daily.',
          suggestion: 'I run every day.',
          reason: 'daily 也可以，但这里更自然用 every day',
          rule: 'naturalness-other',
          key: 'naturalness-other',
          severity: 'must-fix',
        },
      ],
      recommendations: [],
      summary: '先改这一处。',
    })
    const remainingRaw = JSON.stringify({
      version: 2,
      scores: [{ dimension: '表达', score: 34, max: 40 }],
      total: 34,
      max: 40,
      issues: [],
      checks: [{ id: 't1', status: 'remaining', quote: 'I run every day.' }],
      recommendations: [],
      summary: '还没改。',
    })
    const fixedRaw = JSON.stringify({
      version: 2,
      scores: [{ dimension: '表达', score: 38, max: 40 }],
      total: 38,
      max: 40,
      issues: [],
      checks: [{ id: 't1', status: 'fixed', quote: 'I run every day.' }],
      recommendations: [],
      summary: '改好了。',
    })
    const h = setup()
    h.callAi
      .mockResolvedValueOnce(issueRaw)
      .mockResolvedValueOnce(remainingRaw)
      .mockResolvedValueOnce(fixedRaw)

    act(() => h.result.current.setAnswer('I run daily.'))
    await act(async () => {
      await h.result.current.grade()
    })
    expect(h.result.current.feedback?.issues).toHaveLength(1)

    // 首稿有目标问题：必须先重写，不能直接下一题。
    act(() => h.result.current.next())
    expect(h.onNext).not.toHaveBeenCalled()
    expect(h.flash).toHaveBeenCalledWith(expect.stringContaining('重写一版'))

    act(() => h.result.current.rewrite())
    expect(h.result.current.round).toBe(2)
    act(() => h.result.current.setAnswer('I run every day.'))
    await act(async () => {
      await h.result.current.grade()
    })
    expect(h.result.current.feedback?.verification?.checks[0].status).toBe('remaining')

    // 没改好：still 不能进下一题，但可以再改一稿。
    act(() => h.result.current.next())
    expect(h.onNext).not.toHaveBeenCalled()
    expect(h.flash).toHaveBeenCalledWith(expect.stringContaining('没改好'))
    expect(h.result.current.round).toBe(2)

    act(() => h.result.current.rewrite())
    expect(h.result.current.round).toBe(3)
    act(() => h.result.current.setAnswer('I run every day.'))
    await act(async () => {
      await h.result.current.grade()
    })
    expect(h.result.current.feedback?.verification?.checks[0].status).toBe('fixed')

    act(() => h.result.current.next())
    expect(h.onNext).toHaveBeenCalledTimes(1)
    expect(h.result.current.round).toBe(1)
  })

  it('没配 key 也能手动批改：复制提示词、等粘回，答案不清', async () => {
    const h = setup({ ensureAi: vi.fn(async () => false) })
    act(() => h.result.current.setAnswer('I run daily.'))
    await act(async () => {
      await h.result.current.manualGrade()
    })
    // 与「按下批改但没 key」走同一条路：复制提示词 + 打开粘回框
    expect(h.copy).toHaveBeenCalledWith(expect.stringContaining('I run daily.'))
    expect(h.result.current.pasteKind).toBe('feedback')
    expect(h.result.current.pendingPrompt).not.toBe('')
    expect(h.result.current.answer).toBe('I run daily.')
    expect(h.flash).toHaveBeenCalledWith(expect.stringContaining('已复制批改提示词'))
    expect(h.getRecords()).toHaveLength(0)

    // 粘回的结果照常落库
    act(() => h.result.current.applyFeedbackPaste(feedbackRaw))
    expect(h.result.current.feedback?.total).toBe(40)
    expect(h.getRecords()).toHaveLength(1)
  })

  it('空答案不许手动批改，也不复制提示词', async () => {
    const h = setup()
    await act(async () => {
      await h.result.current.manualGrade()
    })
    expect(h.copy).not.toHaveBeenCalled()
    expect(h.flash).toHaveBeenCalledWith(expect.stringContaining('先写一句英文'))
  })

  it('跳过着保留一条 source=production 的记录，但不记学习活动', () => {
    const h = setup()
    act(() => h.result.current.setAnswer('draft answer'))
    act(() => h.result.current.skip())
    const records = h.getRecords()
    expect(records).toHaveLength(1)
    expect(records[0].source).toBe('production')
    expect(records[0].text).toBe('draft answer')
    expect((records[0].task as { skipped?: boolean }).skipped).toBe(true)
    expect(h.recordActivity).not.toHaveBeenCalled()
    expect(h.onNext).toHaveBeenCalledTimes(1)
    expect(h.onDone).not.toHaveBeenCalled()
  })
})
