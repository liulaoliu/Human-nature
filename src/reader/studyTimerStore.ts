/**
 * 背单词两只计时表的「外部 store」（纯函数 + 订阅）。
 *
 * 为什么不用 `useState`：秒表每秒跳一次，状态抬到阅读页根部会让整棵阅读页
 * 每秒重渲染（占不到 CPU 大头，但白白打断正在输入的用户）；放到外面以后，
 * 只有真正显示秒数的面板通过 `useSyncExternalStore` 订阅。
 *
 * 口径与旧 `useStudyTimers` 一致：
 *  - 单卡计时：换卡归零；到 `drillAfter` 触发强力锤炼（调用方自己按阈值比较）。
 *  - 本轮总时长：每轮归零；`unflushedSeconds` = 尚未落盘的秒数。
 *
 * `resetCard` / `resetRound` 只改值：换卡发生在渲染期（要同步归零）、换轮发生在
 * effect 里且父层本来就会重渲染，不额外通知；`tick` / `markFlushed` 才通知订阅者。
 */
export interface StudyTimerSnapshot {
  cardSeconds: number
  liveSeconds: number
  unflushedSeconds: number
}

export interface StudyTimerStore {
  subscribe: (listener: () => void) => () => void
  /** 同一份状态没变时返回同一个对象（`useSyncExternalStore` 要求）。 */
  getSnapshot: () => StudyTimerSnapshot
  /** 换卡：单卡计时归零。渲染期调用，不通知。 */
  resetCard: () => void
  /** 换轮：两只表都归零并通知。 */
  resetRound: () => void
  /** 秒表走一秒：两只表 +1 并通知。 */
  tick: () => void
  /** 记下已落盘的秒数（不改变 liveSeconds，只缩小未落盘余数）。 */
  markFlushed: (seconds: number) => void
}

export function createStudyTimerStore(): StudyTimerStore {
  let cardSeconds = 0
  let liveSeconds = 0
  let flushedSeconds = 0
  let snapshot: StudyTimerSnapshot = { cardSeconds: 0, liveSeconds: 0, unflushedSeconds: 0 }
  const listeners = new Set<() => void>()

  const publish = () => {
    snapshot = {
      cardSeconds,
      liveSeconds,
      unflushedSeconds: Math.max(0, liveSeconds - flushedSeconds),
    }
    for (const listener of [...listeners]) listener()
  }

  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    getSnapshot: () => snapshot,
    resetCard() {
      if (cardSeconds === 0) return
      cardSeconds = 0
      snapshot = { ...snapshot, cardSeconds: 0 }
    },
    resetRound() {
      cardSeconds = 0
      liveSeconds = 0
      flushedSeconds = 0
      publish()
    },
    tick() {
      cardSeconds += 1
      liveSeconds += 1
      publish()
    },
    markFlushed(seconds) {
      if (seconds <= 0) return
      flushedSeconds += seconds
      publish()
    },
  }
}
