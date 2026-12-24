import { useSyncExternalStore } from 'react'
import type { VocabItem } from '../../types/document'
import type { useStudySession } from '../hooks/useStudySession'
import type { StudyTimerSnapshot } from '../studyTimerStore'
import StudyPanel from './StudyPanel'
import type { StudyPanelModel } from './studyPanelModel'

export interface StudyPanelFromModelProps {
  study: {
    api: ReturnType<typeof useStudySession>
    /** 已落盘的累计时长（未落盘部分由计时 store 实时叠加）。 */
    baseGrandSeconds: number
    newLimit: number
    newToday: number
    onNewLimitChange: (n: number) => void
  }
  items: VocabItem[]
  speak: (word: string) => void
  onExam: () => void
}

/**
 * 背单词面板的唯一翻译层：会话 hook + 外部动作 → 视图模型。
 *
 * 这样 `StudyPanel` 不用认识 `useStudySession` 的 80 个字段，
 * `SessionHost` 也不再铺 80 行 props。规则仍留在 hook，这里只做映射。
 *
 * `timers` 是每秒跳动的计时快照：**由组件订阅**（`useSyncExternalStore`），
 * 翻译层本体仍是纯函数，只有真正显示秒数的面板会因秒表重渲染。
 */
export function toStudyPanelModel(
  { study, items, speak, onExam }: StudyPanelFromModelProps,
  timers: StudyTimerSnapshot,
): StudyPanelModel {
  const api = study.api
  return {
    round: {
      card: api.card,
      items,
      queueLength: api.queue?.length ?? 0,
      roundTotal: api.roundTotal,
      extraCount: api.extraCount,
      retrying: api.retrying,
      relearnTotal: api.relearnTotal,
      relearnRemaining: api.relearnRemaining,
      index: api.index,
      mode: api.mode,
      deck: api.deck,
      scope: api.scope,
      counts: api.counts,
      cardSeconds: timers.cardSeconds,
      liveSeconds: timers.liveSeconds,
      grandSeconds: study.baseGrandSeconds + timers.unflushedSeconds,
      forgotCount: api.forgotCount,
      canRetryForgot: api.canRetryForgot,
    },
    settings: {
      spelling: api.spelling,
      newCount: api.newCount,
      dueCount: api.dueCount,
      newLimit: study.newLimit,
      newToday: study.newToday,
      groupSize: api.groupSize,
      drillAfter: api.drillAfter,
    },
    cardUi: {
      revealed: api.revealed,
      checked: api.checked,
      input: api.input,
    },
    modes: {
      drillReason: api.drillReason,
      meaningGate: api.meaningGate,
      learnPhase: api.learnPhase,
      learnReveal: api.learnReveal,
      learnGraded: api.learnGraded,
      reviewKeys: api.reviewKeys,
      reviewFuzzy: api.reviewFuzzy,
      reviewGraded: api.reviewGraded,
      relearning: api.relearning,
      spellMiss: api.spellMiss,
      roundTest: api.roundTest,
      roundMiss: api.roundMiss,
      navLocked: api.navLocked,
    },
    edit: {
      editOpen: api.editOpen,
      draft: api.draft,
      delArmed: api.delArmed,
      gradeInfo: api.gradeInfo,
    },
    actions: {
      onClose: api.close,
      onExam,
      onSwitchMode: api.switchMode,
      onSwitchDeck: api.switchDeck,
      onSwitchScope: api.switchScope,
      onStartArticleAll: api.startArticleAll,
      onNewLimitChange: study.onNewLimitChange,
      onDrillAfterChange: api.setDrillAfter,
      onSpellingChange: api.changeSpelling,
      onGroupSizeChange: api.setGroupSize,
      onReveal: () => api.setRevealed(true),
      onCheckSpelling: api.checkSpelling,
      onSpeak: speak,
      onOpenEdit: api.openEdit,
      onDelete: api.removeCard,
      onDraftChange: api.setDraft,
      onSaveEdit: api.saveEdit,
      onCancelEdit: api.cancelEdit,
      onGrade: api.grade,
      onBack: api.back,
      onNext: api.forward,
      onMarkUnknown: api.markUnknown,
      onDrillCleared: api.clearDrill,
      onMeaningCleared: api.clearMeaningGate,
      onRoundCheck: api.onRoundCheck,
      onLearnReveal: api.revealLearnAnswer,
      onLearnPick: api.answerLearn,
      onLearnContinue: api.continueLearn,
      onReviewAnswer: api.answerReview,
      onReviewChoice: api.chooseReview,
      onAckSpellMiss: api.ackSpellMiss,
      onSpellMiss: api.applySpellingMiss,
      onRetryForgot: api.retryForgot,
      onRestart: api.start,
    },
  }
}

/**
 * 计时 store 的订阅：秒表只重渲染这个组件（面板），不重渲染阅读页。
 * store 存在 ref 里、`subscribe/getSnapshot` 引用恒定，直接传给 `useSyncExternalStore`。
 */
export default function StudyPanelFromModel(props: StudyPanelFromModelProps) {
  const timersStore = props.study.api.timers
  const timers = useSyncExternalStore(timersStore.subscribe, timersStore.getSnapshot)
  return <StudyPanel model={toStudyPanelModel(props, timers)} />
}
