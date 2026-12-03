/**
 * 是否有整页会话要画。
 *
 * `ReaderBodyZone` 用它决定要不要 `lazy()` 加载 SessionHost：没有会话时，
 * 背词 / 考试 / 写作这一整组面板不该进首屏 chunk。判定只依赖「是否打开」，
 * 具体面板优先级仍由 `SessionHost` 自己决定（例如背单词盖住考试）。
 */
export interface SessionActiveFlags {
  productionOpen: boolean
  studyQueue: unknown
  quizSetupOpen: boolean
  quizWarmup: unknown
  quizQueue: unknown
  quickQueue: unknown
  dictQueue: unknown
  listeningOpen: boolean
  listeningQuiz: unknown
  writingOpen: boolean
  backOpen: boolean
}

export function hasActiveSession(flags: SessionActiveFlags): boolean {
  return (
    flags.productionOpen ||
    !!flags.studyQueue ||
    flags.quizSetupOpen ||
    !!flags.quizWarmup ||
    !!flags.quizQueue ||
    !!flags.quickQueue ||
    !!flags.dictQueue ||
    (flags.listeningOpen && !!flags.listeningQuiz) ||
    flags.writingOpen ||
    flags.backOpen
  )
}
