// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { vocabItem } from '../../core/testFixtures'
import StudySpellingRound, { type StudySpellingRoundProps } from './StudySpellingRound'

const card = vocabItem({ id: 'vocab:apple', word: 'apple', meaning: '苹果' })

function props(over: Partial<StudySpellingRoundProps> = {}): StudySpellingRoundProps {
  return {
    card,
    index: 2,
    total: 12,
    miss: null,
    onCheck: vi.fn(),
    onSpeak: vi.fn(),
    ...over,
  }
}

describe('StudySpellingRound：数字进度', () => {
  it('显示第几个 / 共几个、剩余数量，并同步进度条', () => {
    render(<StudySpellingRound {...props()} />)

    const count = screen.getByLabelText('组末拼写进度：第 3 个，共 12 个')
    expect(count.textContent).toContain('第 3 / 12 个')
    expect(count.textContent).toContain('还剩 9 个')

    const bar = screen.getByRole('progressbar', { name: '组末拼写进度' })
    expect(bar.getAttribute('aria-valuenow')).toBe('3')
    expect(bar.getAttribute('aria-valuemax')).toBe('12')
  })

  it('最后一个词显示「最后一个」', () => {
    render(<StudySpellingRound {...props({ index: 11 })} />)

    expect(screen.getByLabelText('组末拼写进度：第 12 个，共 12 个').textContent).toContain('最后一个')
  })

  it('拼错重打时进度停在当前词，不往前走', () => {
    render(
      <StudySpellingRound
        {...props({ miss: { typed: 'aple', word: 'apple', meaning: '苹果' } })}
      />,
    )

    expect(screen.getByLabelText('组末拼写进度：第 3 个，共 12 个')).toBeTruthy()
  })
})
