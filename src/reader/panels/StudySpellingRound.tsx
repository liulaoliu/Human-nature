import { useEffect, useRef } from 'react'
import type { VocabItem } from '../../types/document'
import { normalizePos } from '../../core/vocab'
import { useSpellingDraft } from '../hooks/useSpellingDraft'
import type { SpellingRoundMiss } from '../hooks/useStudySpellingRound'

export interface StudySpellingRoundProps {
  card: VocabItem
  /** 组内进度（1 起） */
  index: number
  total: number
  /** 拼错的卡：显示原文 + 你写的；重打对才放行。 */
  miss: SpellingRoundMiss | null
  /** 回车 / 点「检查」：由会话判定这一次输入。 */
  onCheck: (typed: string) => void
  onSpeak: (text: string) => void
}

/**
 * 组末拼写测试（学习模式每组结束）：本组学了多少就拼多少，不封顶。
 *
 * 输入草稿是**本组件的本地状态**，不放到会话 hook 里：
 * 状态在 `ReaderApp` 根部时，每敲一个字都会重渲染整个阅读页（侧栏五个面板 + 正文），
 * 词库一大就明显卡顿；判卷只需要「提交那一刻」的值。
 */
export default function StudySpellingRound({
  card,
  index,
  total,
  miss,
  onCheck,
  onSpeak,
}: StudySpellingRoundProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const { draft, change, clear } = useSpellingDraft(`${card.id}:${index}`)
  useEffect(() => {
    inputRef.current?.focus()
  }, [card.id])

  /** 原文只在「还没有开始重新输入」时显示：一打字就消失，逼你凭记忆打完。 */
  const showAnswer = !!miss && draft.trim() === ''
  /** 进度数字：拼错重打时 index 不动，进度也停在同一词（判定已定，不算往前走）。 */
  const position = Math.min(index + 1, total)
  const remaining = Math.max(0, total - position)
  const submit = () => {
    onCheck(draft)
    // 不论对错都清空：对 → 下一词从空开始；错 → 原文重新显示，按提示再打一遍。
    clear()
  }

  return (
    <div className="study-card spelling-round">
      <div className="drill-head">
        <b>⌨ 组末拼写</b>
        <span className="spelling-count" aria-label={`组末拼写进度：第 ${position} 个，共 ${total} 个`}>
          第 <b>{position}</b> / {total} 个{remaining > 0 ? ` · 还剩 ${remaining} 个` : ' · 最后一个'}
        </span>
        <span className="muted">本组全部过一遍，认识且拼对才算记住</span>
      </div>
      <div
        className="spelling-progress"
        role="progressbar"
        aria-label="组末拼写进度"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={position}
      >
        <div style={{ width: `${total > 0 ? (position / total) * 100 : 0}%` }} />
      </div>
      <div className="study-prompt">
        <div className="study-meaning">
          {normalizePos(card.partOfSpeech) && <span className="cell-pos">{normalizePos(card.partOfSpeech)} </span>}
          {card.meaning || '（无释义）'}
          <button
            className="speak"
            onClick={() => onSpeak(card.word)}
            title="朗读释义对应的单词（拼错了才会自动给你看）"
            aria-label="朗读"
          >
            🔊
          </button>
        </div>

        {miss ? (
          <>
            <div className="study-result bad">✘ 拼写错误：你写的是「{miss.typed || '（空）'}」</div>
            {showAnswer && <div className="spelling-answer">{miss.word}</div>}
            {miss.meaning && <div className="muted">释义：{miss.meaning}</div>}
            <div className="muted">
              已判为「不认识」。照着再拼一遍加深印象——一开始输入，原文就会消失。
            </div>
          </>
        ) : null}

        <input
          ref={inputRef}
          className="study-input"
          autoFocus
          placeholder={miss ? '凭记忆再拼一遍，回车检查' : '拼出这个英文单词，回车检查'}
          value={draft}
          onChange={(e) => change(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              submit()
            }
          }}
        />
      </div>
      <button className="primary" onClick={submit}>
        {miss ? '再检查（回车）' : '检查（回车）'}
      </button>
    </div>
  )
}
