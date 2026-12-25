// @vitest-environment jsdom
import { useRef, useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { StudyMode } from '../../core/vocab'
import { vocabItem } from '../../core/testFixtures'
import { useStudyCardUi } from './useStudyCardUi'
import { useStudyAnswering } from './useStudyAnswering'
import { createStudyTimerStore } from '../studyTimerStore'

/**
 * 答题判定的边界：只写库不推进、复习推进走组末路径、重学卡评分押后到锤炼通过。
 * 这些规则以前埋在 `useStudySession` 的 `applyGrade` 里，拆出来后直接钉住。
 */

const items = () => [
  vocabItem({ id: 'w1', word: 'one', lemma: 'one', meaning: '一' }),
  vocabItem({ id: 'w2', word: 'two', lemma: 'two', meaning: '二' }),
]

const noop = () => {}

/** 本 hook 被重渲染的次数（只统计 `useHarness` 这一次调用）。 */
let answerRenders = 0

function useHarness({
  mode = 'learn' as StudyMode,
  relearning = false,
  spellingRoundActive = false,
  drillAfter = 0,
  cardSeconds = 0,
}: {
  mode?: StudyMode
  relearning?: boolean
  spellingRoundActive?: boolean
  drillAfter?: number
  cardSeconds?: number
} = {}) {
  const list = useRef(items()).current
  const [index, setIndex] = useState(0)
  const ui = useStudyCardUi()
  const grading = useRef({ recordGrade: vi.fn() }).current
  const advanceFrom = useRef(vi.fn()).current
  const timers = useRef(createStudyTimerStore()).current
  // 秒数由 store 驱动：调用方按需 advance 后看「超时」这一位是否翻转
  if (cardSeconds > 0 && timers.getSnapshot().cardSeconds < cardSeconds) {
    timers.resetRound()
    for (let i = 0; i < cardSeconds; i++) timers.tick()
  }
  answerRenders += 1
  const answer = useStudyAnswering({
    mode,
    queue: list,
    index,
    card: list[index] ?? null,
    items: list,
    relearning,
    spellMiss: null,
    spellingRoundActive,
    spelling: false,
    meaningGate: false,
    drillAfter,
    timers,
    ui,
    setEditOpen: noop,
    setDelArmed: noop,
    setIndex,
    advanceFrom,
    grading,
  })
  return { answer, ui, index, grading, advanceFrom, timers }
}

describe('useStudyAnswering：评分推进', () => {
  it('advance:false 只写库，不换卡（学习模式判完先停在单词卡）', () => {
    const hook = renderHook(() => useHarness())
    act(() => hook.result.current.answer.applyGrade('good', { advance: false }))

    expect(hook.result.current.grading.recordGrade).toHaveBeenCalledWith(
      'good',
      expect.objectContaining({ id: 'w1' }),
      undefined,
    )
    expect(hook.result.current.index).toBe(0)
  })

  it('学习模式正常评分推进到下一张；复习模式走 advanceFrom（组末拼写挂在路上）', () => {
    const learn = renderHook(() => useHarness({ mode: 'learn' }))
    act(() => learn.result.current.answer.applyGrade('good'))
    expect(learn.result.current.index).toBe(1)
    expect(learn.result.current.advanceFrom).not.toHaveBeenCalled()

    const review = renderHook(() => useHarness({ mode: 'review' }))
    act(() => review.result.current.answer.applyGrade('good'))
    expect(review.result.current.advanceFrom).toHaveBeenCalledWith(0)
  })

  it('holdMs：写库后先停在当前卡，等调用方定时推进（复习「认识」先给看释义）', () => {
    const review = renderHook(() => useHarness({ mode: 'review' }))
    let applied = false
    act(() => {
      applied = review.result.current.answer.applyGrade('good', { holdMs: 800 })
    })
    expect(applied).toBe(true)
    expect(review.result.current.grading.recordGrade).toHaveBeenCalledTimes(1)
    expect(review.result.current.advanceFrom).not.toHaveBeenCalled()
    expect(review.result.current.index).toBe(0)
  })

  it('组末拼写进行中不许评分', () => {
    const hook = renderHook(() => useHarness({ spellingRoundActive: true }))
    const applied = hook.result.current.answer.applyGrade('good')

    expect(applied).toBe(false)
    expect(hook.result.current.grading.recordGrade).not.toHaveBeenCalled()
  })
})

describe('useStudyAnswering：重学卡的评分门禁', () => {
  it('重学卡评分先押后（停留时长丢掉），锤炼通过后落库并立即推进', async () => {
    const hook = renderHook(() => useHarness({ relearning: true }))
    act(() => {
      hook.result.current.answer.applyGrade('good', { holdMs: 800 })
    })

    expect(hook.result.current.grading.recordGrade).not.toHaveBeenCalled()
    expect(hook.result.current.ui.pendingScore).toEqual({ grade: 'good', advance: true })

    act(() => hook.result.current.ui.clearDrill())
    await waitFor(() => {
      expect(hook.result.current.grading.recordGrade).toHaveBeenCalledWith(
        'good',
        expect.objectContaining({ id: 'w1' }),
        undefined,
      )
    })
    expect(hook.result.current.ui.pendingScore).toBeNull()
    expect(hook.result.current.index).toBe(1)
  })

  it('换卡重置会丢掉押后的评分，避免记到下一张卡', () => {
    const hook = renderHook(() => useHarness({ relearning: true }))
    act(() => hook.result.current.answer.applyGrade('good'))
    act(() => hook.result.current.ui.resetFlags())

    expect(hook.result.current.ui.pendingScore).toBeNull()
  })
})

describe('useStudyAnswering：秒表只在「超时」翻转时重渲染', () => {
  it('没到阈值前 tick 不触发重渲染，越过阈值才翻一次', () => {
    answerRenders = 0
    const hook = renderHook(() => useHarness({ drillAfter: 5 }))
    const afterMount = answerRenders

    act(() => {
      for (let i = 0; i < 4; i++) hook.result.current.timers.tick()
    })
    expect(answerRenders).toBe(afterMount)
    expect(hook.result.current.answer.drillTimedOut).toBe(false)

    act(() => hook.result.current.timers.tick())
    expect(answerRenders).toBe(afterMount + 1)
    expect(hook.result.current.answer.drillTimedOut).toBe(true)

    // 已经超时以后，秒数继续涨也不再重渲染
    act(() => {
      for (let i = 0; i < 3; i++) hook.result.current.timers.tick()
    })
    expect(answerRenders).toBe(afterMount + 1)
  })
})
