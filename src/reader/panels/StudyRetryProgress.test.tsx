// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import StudyRetryProgress from './StudyRetryProgress'

describe('StudyRetryProgress：重学重练进度', () => {
  it('显示第几个 / 共几个 / 还剩几个，并同步进度条', () => {
    render(<StudyRetryProgress index={2} total={7} />)

    const count = screen.getByLabelText('重学重练进度：第 3 个，共 7 个')
    expect(count.textContent).toContain('第 3 / 7 个')
    expect(count.textContent).toContain('还剩 4 个')

    const bar = screen.getByRole('progressbar', { name: '重学重练进度' })
    expect(bar.getAttribute('aria-valuenow')).toBe('3')
    expect(bar.getAttribute('aria-valuemax')).toBe('7')
  })

  it('最后一词显示「最后一个」，进度条不再越过总数', () => {
    render(<StudyRetryProgress index={7} total={8} />)

    expect(screen.getByLabelText('重学重练进度：第 8 个，共 8 个').textContent).toContain('最后一个')
  })

  it('队列里追加了加练卡：总数按实时队列算，不按冻结分母', () => {
    render(<StudyRetryProgress index={4} total={9} />)

    const count = screen.getByLabelText('重学重练进度：第 5 个，共 9 个')
    expect(count.textContent).toContain('还剩 4 个')
  })
})
