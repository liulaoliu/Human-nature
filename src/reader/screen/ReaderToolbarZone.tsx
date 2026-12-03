import { useMemo } from 'react'
import ReaderToolbarHost from '../ReaderToolbarHost'
import type { ReaderScreenProps } from '../ReaderScreen'
import { productionReviewCounts } from '../../core/productionHistory'
import { productionTargetCandidates } from '../../core/production'
import { persistentString, useLocalStorageState } from '../hooks/useLocalStorageState'

/**
 * 顶栏槽位：只把「文章管理 / 朗读 / 预生成 / 统计 / 显示设置」映射到 `ReaderToolbarHost`。
 * 纯映射，不读存储、不发请求。
 */
export default function ReaderToolbarZone(props: ReaderScreenProps) {
  const {
    readingView,
    book,
    saved,
    doc,
    selectedId,
    ttsAccents,
    ttsState,
    studiedTodayIds,
    library,
    setComposing,
    setIntensiveOpen,
    setJournalOpen,
    setGoalOpen,
  } = props
  const {
    fontSize,
    bold,
    serif,
    eye,
    toolbarWidth,
    toolbarRows,
    setFontSize,
    setBold,
    setSerif,
    setEye,
    setToolbarWidth,
    setToolbarRows,
    vocabLevel,
    setVocabLevel,
    translateView,
    setTranslateView,
    autoSpeak,
    setAutoSpeak,
    ttsVoice,
    setTtsVoice,
    dailyGoal,
  } = props.prefs
  const { docApi, edition, setEdition, currentValue, editing, draft, savedId, copyCleanupPrompt, confirmDelSave } =
    props.workspace
  const { speak, startReadAll, stopReadAll, readingAll } = props.speaking
  const { vocabMode, toggleVocabMode, vocabSeconds, sessionPickedRef, openSpeedRead, openBack } = props.services
  const { savedGroups, dayStats, totals } = props.derived
  const savedBooks = useMemo<[string, number][]>(
    () => savedGroups.map(([name, list]) => [name, list.length]),
    [savedGroups],
  )
  const [savedBook, setSavedBook] = useLocalStorageState('reader:savedBook', '全部', persistentString)
  const activeSavedBook =
    savedBook === '全部' || savedGroups.some(([name]) => name === savedBook) ? savedBook : '全部'
  const visibleSavedGroups = useMemo(
    () => (activeSavedBook === '全部' ? savedGroups : savedGroups.filter(([name]) => name === activeSavedBook)),
    [savedGroups, activeSavedBook],
  )
  const { readDays } = props.learning
  const { aiTasksApi } = props.ai
  const { copyTranslateAll, copyAutoVocab } = aiTasksApi
  const { pregen, pregenerateAll, cancelPregenerate } = props.pregenApi
  const productionCandidates = useMemo(
    () => productionTargetCandidates(library.items, props.production.settings.types),
    [library.items, props.production.settings.types],
  )
  const productionCounts = useMemo(
    () =>
      productionReviewCounts(
        props.production.progress,
        new Date().toISOString(),
        productionCandidates,
      ),
    [props.production.progress, productionCandidates],
  )

  return (
    <ReaderToolbarHost
      visible={readingView}
      docApi={docApi}
      edition={edition}
      onEditionChange={setEdition}
      book={book}
      saved={saved}
      savedGroups={visibleSavedGroups}
      savedBooks={savedBooks}
      savedBook={activeSavedBook}
      onSavedBookChange={setSavedBook}
      readDays={readDays}
      currentValue={currentValue}
      doc={doc}
      selectedId={selectedId}
      speak={speak}
      editing={editing}
      savedId={savedId}
      onNewArticle={() => setComposing((v) => !v)}
      vocab={{
        mode: vocabMode,
        onToggle: toggleVocabMode,
        level: vocabLevel,
        onLevelChange: setVocabLevel,
        translateView,
        onTranslateViewChange: setTranslateView,
        autoSpeak,
        onAutoSpeakChange: setAutoSpeak,
        onTranslateAll: () => void copyTranslateAll(),
        onAutoVocab: () => void copyAutoVocab(),
      }}
      reading={{
        all: readingAll,
        onToggleAll: readingAll ? stopReadAll : startReadAll,
        onSpeedRead: openSpeedRead,
        onOpenGolden: props.golden.openGolden,
        onOpenProduction: props.production.openProduction,
        productionDue: productionCounts.due,
        productionWeak: productionCounts.weak,
        productionNew: productionCounts.newTargets,
        onOpenBack: openBack,
        onOpenIntensive: () => setIntensiveOpen(true),
        onOpenJournal: () => setJournalOpen(true),
        onOpenGoals: () => setGoalOpen(true),
      }}
      tts={{ state: ttsState, voice: ttsVoice, onVoiceChange: setTtsVoice, accents: ttsAccents }}
      pregen={{ ...pregen, onStart: () => void pregenerateAll(), onCancel: cancelPregenerate }}
      edit={{ draft, onCleanup: () => void copyCleanupPrompt(draft, '「完成」') }}
      stats={{
        vocabSeconds,
        sessionPicked: sessionPickedRef.current,
        todayPicked: dayStats.todayPicked,
        streak: dayStats.streak,
        totalPicked: totals.picked,
        totalSeconds: totals.seconds,
        studiedCount: studiedTodayIds.length,
        dailyGoal,
        libraryCount: library.items.length,
      }}
      display={{
        fontSize,
        onFontSizeChange: setFontSize,
        bold,
        onBoldChange: setBold,
        serif,
        onSerifChange: setSerif,
        eye,
        onEyeChange: setEye,
        toolbarWidth,
        onToolbarWidthChange: setToolbarWidth,
        toolbarRows,
        onToolbarRowsChange: setToolbarRows,
      }}
      confirmDelSave={confirmDelSave}
    />
  )
}
