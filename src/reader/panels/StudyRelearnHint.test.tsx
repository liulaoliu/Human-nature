// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import StudyRelearnHint from './StudyRelearnHint'

describe('StudyRelearnHint：本轮有几个词在重学', () => {
  it('显示本轮总数，并说明会优先排在最前', () => {
    render(<StudyRelearnHint count={3} />)

    const hint = screen.getByLabelText('本轮有 3 个词在重学')
    expect(hint.textContent).toContain('本轮有 3 个词在重学')
    expect(hint.textContent).toContain('优先排在最前')
  })

  it('只说「本轮有 N 个」，不说「还剩」——剩余量会随 SRS 中间态自己变小', () => {
    render(<StudyRelearnHint count={3} />)

    expect(screen.getByLabelText('本轮有 3 个词在重学').textContent).not.toContain('还剩')
    expect(screen.queryByRole('progressbar')).toBeNull()
  })

  it('没有重学词（0）就不占位置', () => {
    const { container } = render(<StudyRelearnHint count={0} />)
    expect(container.innerHTML).toBe('')
  })

  it('脏数据（负数 / NaN）也不渲染，不出现「本轮有 NaN 个」', () => {
    const { container: a } = render(<StudyRelearnHint count={-1} />)
    expect(a.innerHTML).toBe('')
    const { container: b } = render(<StudyRelearnHint count={Number.NaN} />)
    expect(b.innerHTML).toBe('')
  })
})
