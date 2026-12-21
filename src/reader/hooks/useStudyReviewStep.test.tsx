// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { useStudyReviewStep, type StudyReviewStep } from './useStudyReviewStep'
import { REVIEW_GOOD_HOLD_MS, type ReviewGrade } from '../../core/vocab'

/**
 * 复习模式三键：认识先摊卡显示释义、短暂停留后自动推进；模糊先不写库（摊卡等选择）；
 * 忘记立刻判不认识并停卡。这里只测「按下去之后做了什么」——
 * 排期算法在 core/vocab/review，三键口径在 reviewStep。
 */
let api: StudyReviewStep | null = null
const judged: { grade: ReviewGrade; advance: boolean; holdMs?: number }[] = []
const showCard = vi.fn()
const advanceCard = vi.fn()
let applied = true

function Harness({
  mode = 'review',
  active = true,
  ready = true,
}: {
  mode?: 'learn' | 'review'
  active?: boolean
  ready?: boolean
}) {
  api = useStudyReviewStep({
    mode,
    active,
    ready,
    judge: (grade, opts) => {
      judged.push({ grade, advance: opts.advance, ...(opts.holdMs ? { holdMs: opts.holdMs } : {}) })
      return applied
    },
    showCard,
    advanceCard,
  })
  return null
}

beforeEach(() => {
  vi.useFakeTimers()
  judged.length = 0
  applied = true
  showCard.mockClear()
  advanceCard.mockClear()
  api = null
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useStudyReviewStep：三键什么时候可点', () => {
  it('复习模式 + 在背 + 没被门禁/锤炼占住 → 可直接判（不用先翻面）', () => {
    render(<Harness />)
    expect(api!.keysReady).toBe(true)
  })

  it('学习模式 / 没开始 / 被门禁占住 → 不给三键', () => {
    render(<Harness mode="learn" />)
    expect(api!.keysReady).toBe(false)
    render(<Harness active={false} />)
    expect(api!.keysReady).toBe(false)
    render(<Harness ready={false} />)
    expect(api!.keysReady).toBe(false)
  })
})

describe('useStudyReviewStep：三键各做什么', () => {
  it('认识：先写 good + 摊卡显示释义，停留结束后才自动推进', () => {
    render(<Harness />)
    act(() => api!.answer('good'))
    expect(judged).toEqual([{ grade: 'good', advance: true, holdMs: REVIEW_GOOD_HOLD_MS }])
    expect(showCard).toHaveBeenCalledTimes(1)
    expect(api!.fuzzy).toBe(false)
    expect(api!.graded).toBe(true) // 停留中：三键不再可点
    expect(api!.keysReady).toBe(false)
    expect(advanceCard).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(REVIEW_GOOD_HOLD_MS - 1)
    })
    expect(advanceCard).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(advanceCard).toHaveBeenCalledTimes(1)
  })

  it('easy 同认识：写 easy + 摊卡停留后推进', () => {
    render(<Harness />)
    act(() => api!.answer('easy'))
    expect(judged).toEqual([{ grade: 'easy', advance: true, holdMs: REVIEW_GOOD_HOLD_MS }])
    expect(showCard).toHaveBeenCalledTimes(1)
    act(() => {
      vi.advanceTimersByTime(REVIEW_GOOD_HOLD_MS)
    })
    expect(advanceCard).toHaveBeenCalledTimes(1)
  })

  it('模糊：先不写库，摊开单词卡等选择（避免 hard → again 连着落两次库）', () => {
    render(<Harness />)
    act(() => api!.answer('hard'))
    expect(judged).toEqual([])
    expect(showCard).toHaveBeenCalledTimes(1)
    expect(api!.fuzzy).toBe(true)
    expect(api!.keysReady).toBe(false)
  })

  it('忘记：立刻判不认识（again）并停卡，等「下一词」', () => {
    render(<Harness />)
    act(() => api!.answer('again'))
    expect(judged).toEqual([{ grade: 'again', advance: false }])
    expect(showCard).toHaveBeenCalledTimes(1)
    expect(api!.graded).toBe(true)
    expect(api!.keysReady).toBe(false)
  })

  it('模糊 → 下一词：认下模糊（hard）并立即推进（不停留）', () => {
    render(<Harness />)
    act(() => api!.answer('hard'))
    act(() => api!.choose('next'))
    expect(judged).toEqual([{ grade: 'hard', advance: true }])
    expect(api!.fuzzy).toBe(false)
    expect(api!.graded).toBe(false)
    act(() => {
      vi.advanceTimersByTime(REVIEW_GOOD_HOLD_MS)
    })
    expect(advanceCard).not.toHaveBeenCalled()
  })

  it('模糊 → 记错了：改成不认识（again），继续停在卡上看答案', () => {
    render(<Harness />)
    act(() => api!.answer('hard'))
    act(() => api!.choose('missed'))
    expect(judged).toEqual([{ grade: 'again', advance: false }])
    expect(api!.graded).toBe(true)
  })
})

describe('useStudyReviewStep：防重复判定与换卡', () => {
  it('判过之后三键不再写库，模糊以外的出口也不生效', () => {
    render(<Harness />)
    act(() => api!.answer('again'))
    act(() => api!.answer('good'))
    act(() => api!.choose('next'))
    expect(judged).toHaveLength(1)
  })

  it('认识停留中再按三键/空格路径不会重复写库，定时器也只推进一次', () => {
    render(<Harness />)
    act(() => api!.answer('good'))
    act(() => api!.answer('good'))
    expect(judged).toHaveLength(1)
    act(() => {
      vi.advanceTimersByTime(REVIEW_GOOD_HOLD_MS * 2)
    })
    expect(advanceCard).toHaveBeenCalledTimes(1)
  })

  it('模糊待定时按三键不再叠判定（先选出口）', () => {
    render(<Harness />)
    act(() => api!.answer('hard'))
    act(() => api!.answer('again'))
    expect(judged).toEqual([])
  })

  it('reset 清掉待定、已判和停留计时，三键恢复可点', () => {
    render(<Harness />)
    act(() => api!.answer('good'))
    act(() => api!.reset())
    expect(api!.fuzzy).toBe(false)
    expect(api!.graded).toBe(false)
    expect(api!.keysReady).toBe(true)
    act(() => {
      vi.advanceTimersByTime(REVIEW_GOOD_HOLD_MS)
    })
    expect(advanceCard).not.toHaveBeenCalled()

    act(() => api!.answer('hard'))
    act(() => api!.reset())
    expect(api!.fuzzy).toBe(false)
    expect(api!.graded).toBe(false)
    expect(api!.keysReady).toBe(true)
  })

  it('换卡 / 卸载（或 active=false）会清掉停留计时，旧卡不再推进', () => {
    const first = render(<Harness />)
    act(() => api!.answer('good'))
    first.unmount()
    act(() => {
      vi.advanceTimersByTime(REVIEW_GOOD_HOLD_MS)
    })
    expect(advanceCard).not.toHaveBeenCalled()

    const second = render(<Harness active={true} />)
    act(() => api!.answer('good'))
    second.rerender(<Harness active={false} />)
    act(() => {
      vi.advanceTimersByTime(REVIEW_GOOD_HOLD_MS)
    })
    expect(advanceCard).not.toHaveBeenCalled()
  })

  it('押后等锤炼（judge 返回 false / 还没落库）不启动停留计时', () => {
    applied = false
    render(<Harness />)
    act(() => api!.answer('good'))
    expect(judged).toEqual([{ grade: 'good', advance: true, holdMs: REVIEW_GOOD_HOLD_MS }])
    expect(api!.graded).toBe(false) // 让锤炼门禁接管，不当作已判完停卡
    act(() => {
      vi.advanceTimersByTime(REVIEW_GOOD_HOLD_MS * 2)
    })
    expect(advanceCard).not.toHaveBeenCalled()
  })
})
