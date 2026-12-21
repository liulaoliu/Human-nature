import { useCallback, useEffect, useRef, useState } from 'react'
import { planReviewFuzzyChoice, planReviewGrade, type ReviewFuzzyChoice, type ReviewStepPlan } from '../../core/vocab'
import type { ReviewGrade } from '../../core/vocab'

/**
 * 复习模式「只显示单词 + 三键」的卡片状态（从 `useStudySession` 拆出来）。
 *
 * 只管三件事：三键能不能按、按了之后摊不摊卡、摊卡之后等哪个出口。
 * **落库一律回调主 hook**（`judge(grade, { advance, holdMs })` → `applyGrade`）：
 * 判「模糊」时故意不写库，等用户选完「下一词 / 记错了」再写一次——
 * 一次决定一次落库，统计里也只算一次（规则见 `core/vocab/reviewStep`）。
 * 判「认识」时先写库并摊卡显示释义，停留 `plan.holdMs` 后调 `advanceCard` 换下一张。
 */

export interface ReviewJudgeOptions {
  /** 落库后是否换下一张（认识还要等 `holdMs` 停留结束）。 */
  advance: boolean
  /** 落库后先停留多久再推进（ms；不传 = 立刻推进）。 */
  holdMs?: number
}

export interface UseStudyReviewStepParams {
  /** 只有复习模式用这条路（学习模式有自己的四选项关卡）。 */
  mode: 'learn' | 'review'
  /** 有没有在背（没开始 / 本轮结束 → 不做任何判定）。 */
  active: boolean
  /**
   * 复习模式三键当前是否可点：
   * 重学卡要先走「看词 → 释义 → 锤炼」，释义门禁 / 锤炼进行中也不许抢。
   */
  ready: boolean
  /** 落库：主 hook 的 `applyGrade(grade, { advance, holdMs })`；返回是否已立即落库（押后等锤炼 = false）。 */
  judge: (grade: ReviewGrade, opts: ReviewJudgeOptions) => boolean
  /** 摊开单词卡：主 hook 的 `setRevealed(true)`。 */
  showCard: () => void
  /** 停留结束 / 手动提前下一词：主 hook 的推进回调（含组末拼写）。 */
  advanceCard: () => void
}

export interface StudyReviewStep {
  /** 三键直接可点（不用先翻面）。 */
  keysReady: boolean
  /** 模糊待定：卡片已摊开，等「下一词」/「记错了」。 */
  fuzzy: boolean
  /** 已判过并停卡（忘记 / 记错了 / 认识停留中），等「下一词」或自动推进。 */
  graded: boolean
  /** 按三键之一。 */
  answer: (grade: ReviewGrade) => void
  /** 模糊之后的出口：「下一词」/「记错了」。 */
  choose: (choice: ReviewFuzzyChoice) => void
  /** 换卡 / 重开一轮：清掉待定、已判与停留计时。 */
  reset: () => void
}

export function useStudyReviewStep(params: UseStudyReviewStepParams): StudyReviewStep {
  const { mode, active, ready, judge, showCard, advanceCard } = params
  const judgeRef = useRef(judge)
  const showCardRef = useRef(showCard)
  const advanceRef = useRef(advanceCard)
  judgeRef.current = judge
  showCardRef.current = showCard
  advanceRef.current = advanceCard

  const [fuzzy, setFuzzy] = useState(false)
  const [graded, setGraded] = useState(false)
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearHold = useCallback(() => {
    if (holdTimer.current !== null) {
      clearTimeout(holdTimer.current)
      holdTimer.current = null
    }
  }, [])

  // 换卡 / 关闭会话 / 卸载都要清掉停留计时，避免旧卡定时器推进新卡（或已关闭的会话）。
  useEffect(() => clearHold, [clearHold])
  useEffect(() => {
    if (active) return
    clearHold()
    setFuzzy(false)
    setGraded(false)
  }, [active, clearHold])

  /**
   * 把一次判定翻译成「写库 / 摊卡 / 停住（可选定时推进）」，两个入口（三键、模糊出口）共用。
   * 「已判」指**写完了库还停在卡上**；模糊待定时还没写库，归 `fuzzy` 管。
   */
  const run = useCallback(
    (plan: ReviewStepPlan) => {
      if (plan.commit) {
        const opts: ReviewJudgeOptions = { advance: plan.advance }
        if (plan.holdMs > 0) opts.holdMs = plan.holdMs
        const applied = judgeRef.current(plan.commit, opts)
        if (plan.showCard) showCardRef.current()
        // 押后等锤炼的「认识」还不算判完停卡（钻门禁要接管整页）；「忘记」保持原样停卡。
        setGraded(applied ? !plan.advance || plan.holdMs > 0 : !plan.advance)
        // 押后等锤炼的评分不在这里计时：锤炼通过后主 hook 会立刻落库并推进。
        if (plan.holdMs > 0 && applied) {
          clearHold()
          holdTimer.current = setTimeout(() => {
            holdTimer.current = null
            advanceRef.current()
          }, plan.holdMs)
        }
        return
      }
      if (plan.showCard) showCardRef.current()
      setGraded(false)
    },
    [clearHold],
  )

  const answer = useCallback(
    (grade: ReviewGrade) => {
      if (mode !== 'review' || !active || !ready || fuzzy || graded) return
      const plan = planReviewGrade(grade)
      // 模糊先不落库：只进「待定」态，等 choose 决定写 hard 还是 again
      if (!plan.commit) setFuzzy(true)
      run(plan)
    },
    [mode, active, ready, fuzzy, graded, run],
  )

  const choose = useCallback(
    (choice: ReviewFuzzyChoice) => {
      if (!fuzzy) return
      clearHold()
      setFuzzy(false)
      run(planReviewFuzzyChoice(choice))
    },
    [fuzzy, clearHold, run],
  )

  const reset = useCallback(() => {
    clearHold()
    setFuzzy(false)
    setGraded(false)
  }, [clearHold])

  const keysReady = mode === 'review' && active && ready && !fuzzy && !graded
  return { keysReady, fuzzy, graded, answer, choose, reset }
}
