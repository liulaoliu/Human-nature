import { useCallback, useEffect, useRef } from 'react'
import type { VocabItem } from '../../types/document'
import { createStudyTimerStore, type StudyTimerStore } from '../studyTimerStore'

export interface UseStudyTimersOptions {
  /** 当前轮队列（null = 不在背单词界面）。 */
  queue: VocabItem[] | null
  /** 当前卡下标（换卡时单卡计时归零）。 */
  index: number
  /** 把背单词时长累加到「今天」（每 15s 一次 + 暂停/退出补落盘）。 */
  addStudyTime: (seconds: number, cards: number) => void
  /** 暂停（卡内编辑时传 true）：两只表都停，恢复后接着走、不归零。 */
  paused?: boolean
}

/**
 * 背单词的两只表：
 *  - 单卡计时：换卡归零，每秒 +1（越久越「烫」，到点触发强制锤炼）；
 *  - 本轮总时长：每秒 +1，每 15 秒落盘一次，暂停/退出时把余数补记。
 * 只做计时，不关心评分与队列推进。
 *
 * 秒数放在外部 store（`studyTimerStore`）里，返回值是 `timers`（订阅用
 * `useSyncExternalStore`），**不再用 `useState`** —— 否则每秒一次 setState
 * 会把整棵阅读页重渲染，正在输入的用户会被白白打断。
 *
 * 注意：**归零只看换卡 / 换队列，暂停开关不能进重置 effect**，
 * 否则一开编辑计时就归零（锤炼阈值也跟着倒退）。
 */
export function useStudyTimers({ queue, index, addStudyTime, paused = false }: UseStudyTimersOptions) {
  const storeRef = useRef<StudyTimerStore | null>(null)
  if (storeRef.current === null) storeRef.current = createStudyTimerStore()
  const timers = storeRef.current

  /** 落盘函数用 ref，避免它的身份变化把正在跑的 interval 反复重启。 */
  const addRef = useRef(addStudyTime)
  addRef.current = addStudyTime

  /**
   * 单卡计时的「卡身份」：换卡（index 变）或换队列（queue 引用变）都算换了张卡。
   * 用 ref 记住「当前秒数属于哪张卡」——身份变了就在**这次渲染里同步归零**，
   * 而不是等 effect（effect 在提交后才跑，晚一拍，上一张卡攒的秒数会泄漏到新卡上，
   * 导致新词一进来就被误判超时触发强制锤炼）。
   */
  const cardKeyRef = useRef<{ queue: VocabItem[] | null; index: number } | null>(null)
  const currentKey = queue ? { queue, index } : null
  const keyChanged =
    cardKeyRef.current === null
      ? currentKey !== null
      : currentKey === null || currentKey.queue !== cardKeyRef.current.queue || currentKey.index !== cardKeyRef.current.index
  if (keyChanged) {
    cardKeyRef.current = currentKey
    timers.resetCard()
  }

  // 新一轮：两只表都清零（暂停不影响这里）
  useEffect(() => {
    if (!queue) return
    timers.resetRound()
  }, [queue, timers])

  /** 把还没落盘的秒数记进今天（0 秒不写）。 */
  const flush = useCallback(() => {
    const unflushed = timers.getSnapshot().unflushedSeconds
    if (unflushed > 0) {
      addRef.current(unflushed, 0)
      timers.markFlushed(unflushed)
    }
  }, [timers])

  // 两只表一起走（暂停时停表）；每 15s 落盘一次，暂停 / 退出时补落盘
  useEffect(() => {
    if (!queue || paused) return
    const id = window.setInterval(() => {
      timers.tick()
      if (timers.getSnapshot().unflushedSeconds >= 15) flush()
    }, 1000)
    return () => {
      window.clearInterval(id)
      flush()
    }
  }, [queue, paused, flush, timers])

  return { timers }
}
