import { describe, expect, it } from 'vitest'
import { roundProgress } from './progress'

describe('roundProgress：第几个 / 共几个 / 还剩几个', () => {
  it('第 1 个、总数 12：还剩 11 个', () => {
    expect(roundProgress(0, 12)).toEqual({ position: 1, total: 12, remaining: 11 })
  })

  it('最后一个：position = total，remaining = 0', () => {
    expect(roundProgress(11, 12)).toEqual({ position: 12, total: 12, remaining: 0 })
  })

  it('越界时夹到最后一个，不显示「第 13 个 / 12」', () => {
    expect(roundProgress(12, 12)).toEqual({ position: 12, total: 12, remaining: 0 })
    expect(roundProgress(99, 12)).toEqual({ position: 12, total: 12, remaining: 0 })
  })

  it('空队列 / 脏总数：全是 0，不出现 NaN', () => {
    expect(roundProgress(0, 0)).toEqual({ position: 0, total: 0, remaining: 0 })
    expect(roundProgress(3, -5)).toEqual({ position: 0, total: 0, remaining: 0 })
    expect(roundProgress(Number.NaN, 5)).toEqual({ position: 1, total: 5, remaining: 4 })
    expect(roundProgress(1, Number.NaN)).toEqual({ position: 0, total: 0, remaining: 0 })
  })
})
