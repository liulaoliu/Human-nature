import { describe, expect, it, vi } from 'vitest'
import { createStudyTimerStore } from './studyTimerStore'

describe('createStudyTimerStore：背单词两只表', () => {
  it('tick 让两只表一起走，换卡只归零单卡', () => {
    const store = createStudyTimerStore()
    const listener = vi.fn()
    store.subscribe(listener)

    store.tick()
    store.tick()
    store.tick()
    expect(store.getSnapshot()).toEqual({ cardSeconds: 3, liveSeconds: 3, unflushedSeconds: 3 })

    store.resetCard() // 渲染期调用：不通知
    expect(store.getSnapshot()).toEqual({ cardSeconds: 0, liveSeconds: 3, unflushedSeconds: 3 })
    expect(listener).toHaveBeenCalledTimes(3)

    store.tick()
    expect(store.getSnapshot()).toEqual({ cardSeconds: 1, liveSeconds: 4, unflushedSeconds: 4 })
  })

  it('markFlushed 只缩小未落盘余数；resetRound 两只表归零并通知', () => {
    const store = createStudyTimerStore()
    store.tick()
    store.tick()
    store.markFlushed(2)
    expect(store.getSnapshot()).toEqual({ cardSeconds: 2, liveSeconds: 2, unflushedSeconds: 0 })

    store.tick()
    expect(store.getSnapshot().unflushedSeconds).toBe(1)

    const listener = vi.fn()
    store.subscribe(listener)
    store.resetRound()
    expect(store.getSnapshot()).toEqual({ cardSeconds: 0, liveSeconds: 0, unflushedSeconds: 0 })
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('状态没变时 getSnapshot 返回同一个对象；取消订阅后不再通知', () => {
    const store = createStudyTimerStore()
    const before = store.getSnapshot()
    expect(store.getSnapshot()).toBe(before)

    const listener = vi.fn()
    const off = store.subscribe(listener)
    off()
    store.tick()
    expect(listener).not.toHaveBeenCalled()
  })
})
