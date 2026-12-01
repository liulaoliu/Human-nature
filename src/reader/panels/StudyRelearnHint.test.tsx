// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import StudyRelearnHint from './StudyRelearnHint'

describe('StudyRelearnHint：本轮有几个词在重学、还剩几个', () => {
  it('显示本轮总数与剩余量', () => {
    render(<StudyRelearnHint total={3} remaining={2} />)

    const hint = screen.getByLabelText('本轮有 3 个词在重学，还剩 2 个')
    expect(hint.textContent).toContain('本轮有 3 个词在重学')
    expect(hint.textContent).toContain('还剩 2 个')
    expect(hint.textContent).toContain('答对两次才退出重学')
  })

  it('数字是实时的：total / remaining 变了，文案跟着变', () => {
    const { rerender } = render(<StudyRelearnHint total={3} remaining={2} />)
    expect(screen.getByLabelText('本轮有 3 个词在重学，还剩 2 个')).toBeTruthy()

    rerender(<StudyRelearnHint total={2} remaining={1} />)
    expect(screen.getByLabelText('本轮有 2 个词在重学，还剩 1 个')).toBeTruthy()
    expect(screen.queryByLabelText('本轮有 3 个词在重学，还剩 2 个')).toBeNull()
  })

  it('只剩当前这一个时不报「还剩 0 个」，只说总数', () => {
    render(<StudyRelearnHint total={1} remaining={0} />)

    const hint = screen.getByLabelText('本轮有 1 个词在重学')
    expect(hint.textContent).not.toContain('还剩')
  })

  it('没有重学词（0）就不占位置', () => {
    const { container } = render(<StudyRelearnHint total={0} remaining={0} />)
    expect(container.innerHTML).toBe('')
  })

  it('脏数据（负数 / NaN / remaining > total）也不崩，不出现 NaN', () => {
    const { container: a } = render(<StudyRelearnHint total={-1} remaining={0} />)
    expect(a.innerHTML).toBe('')

    const { container: b } = render(<StudyRelearnHint total={Number.NaN} remaining={1} />)
    expect(b.innerHTML).toBe('')

    render(<StudyRelearnHint total={2} remaining={99} />)
    const hint = screen.getByLabelText('本轮有 2 个词在重学，还剩 2 个')
    expect(hint.textContent).not.toContain('NaN')
    expect(hint.textContent).not.toContain('99')
  })

  it('不画进度条：实时口径下 total - remaining 不是「做完了几个」', () => {
    render(<StudyRelearnHint total={3} remaining={2} />)
    expect(screen.queryByRole('progressbar')).toBeNull()
  })
})
