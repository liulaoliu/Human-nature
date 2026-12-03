import { describe, expect, it } from 'vitest'
import { hasActiveSession, type SessionActiveFlags } from './sessionActive'

function flags(over: Partial<SessionActiveFlags> = {}): SessionActiveFlags {
  return {
    productionOpen: false,
    studyQueue: null,
    quizSetupOpen: false,
    quizWarmup: null,
    quizQueue: null,
    quickQueue: null,
    dictQueue: null,
    listeningOpen: false,
    listeningQuiz: null,
    writingOpen: false,
    backOpen: false,
    ...over,
  }
}

describe('hasActiveSession', () => {
  it('什么都没开 → false', () => {
    expect(hasActiveSession(flags())).toBe(false)
  })

  it.each([
    ['产出训练', { productionOpen: true }],
    ['背单词', { studyQueue: [{}] }],
    ['考试设置', { quizSetupOpen: true }],
    ['考试预习', { quizWarmup: {} }],
    ['考试队列', { quizQueue: [{}] }],
    ['快刷', { quickQueue: [{}] }],
    ['听写', { dictQueue: [{}] }],
    ['仿写', { writingOpen: true }],
    ['回译', { backOpen: true }],
  ] as const)('%s 打开 → true', (_name, over) => {
    expect(hasActiveSession(flags(over))).toBe(true)
  })

  it('听力必须同时有题目才算会话', () => {
    expect(hasActiveSession(flags({ listeningOpen: true }))).toBe(false)
    expect(hasActiveSession(flags({ listeningOpen: true, listeningQuiz: {} }))).toBe(true)
  })
})
