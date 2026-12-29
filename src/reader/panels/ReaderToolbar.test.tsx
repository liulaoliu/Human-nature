// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render as baseRender, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ReactElement, ReactNode } from 'react'
import type { ArticleBook } from '../../core/matchArticle'
import type { SavedArticle } from '../../core/ports'
import type { TtsAccent } from '../../core/ttsVoices'
import ReaderToolbar, { type ReaderToolbarProps } from './ReaderToolbar'

/** 工具栏里有返回跟读页的 `<Link>`，测试必须放在 Router 里。 */
function renderInRouter(ui: ReactElement) {
  return baseRender(ui, {
    wrapper: ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter>,
  })
}

const book: ArticleBook = {
  '009 Leaders - Interest-rate caps': { title: 'Leaders', words: 100, text: 'Text.' },
  '005-Leaders---The-green-boom': { title: 'Green', words: 100, text: 'Text.' },
}

const saved: SavedArticle[] = [
  {
    id: 'saved:1',
    title: 'Saved',
    sourceKey: null,
    text: 'Saved text.',
    paragraphs: [],
    sentences: [],
    updatedAt: '2026-10-20T00:00:00.000Z',
  },
]

const accents: TtsAccent[] = [
  { label: '美式', voices: [{ id: 'en-US-AriaNeural', name: 'Aria', gender: '女' }] },
  { label: '英式', voices: [{ id: 'en-GB-SoniaNeural', name: 'Sonia', gender: '女' }] },
]

function props(over: Partial<ReaderToolbarProps> = {}): ReaderToolbarProps {
  const noop = vi.fn()
  return {
    book: null,
    editions: [],
    edition: '全部',
    onEditionChange: noop,
    bookKeysCount: 0,
    saved: [],
    savedGroups: [],
    savedBooks: [],
    savedBook: '全部',
    onSavedBookChange: noop,
    savedHasMore: false,
    savedLoadingMore: false,
    onLoadMoreSaved: noop,
    savedQuery: '',
    onSavedQueryChange: noop,
    shownKeys: [],
    currentValue: '',
    onPickArticle: noop,
    prevArticle: null,
    nextArticle: null,
    hasDoc: false,
    editing: false,
    savedId: null,
    onSave: noop,
    onNewArticle: noop,
    vocabMode: false,
    onToggleVocab: noop,
    onTranslateAll: noop,
    vocabLevel: 'cet4',
    onVocabLevelChange: noop,
    onAutoVocab: noop,
    translateView: 'off',
    onTranslateViewChange: noop,
    autoSpeak: false,
    onAutoSpeakChange: noop,
    selectedId: null,
    onSpeakSelected: noop,
    readingAll: false,
    onToggleReadAll: noop,
    onSpeedRead: noop,
    onOpenGolden: noop,
    onOpenProduction: noop,
    productionDue: 0,
    productionWeak: 0,
    productionNew: 0,
    onOpenBack: noop,
    onOpenIntensive: noop,
    onOpenJournal: noop,
    onOpenGoals: noop,
    ttsState: 'idle',
    ttsVoice: 'en-US-AriaNeural',
    onTtsVoiceChange: noop,
    ttsAccents: accents,
    pregenRunning: false,
    pregenDone: 0,
    pregenTotal: 0,
    onPregenerate: noop,
    onCancelPregenerate: noop,
    pregenAllCached: false,
    onEnterEdit: noop,
    draft: '',
    onCleanupEdit: noop,
    onApplyEdit: noop,
    onCancelEdit: noop,
    vocabSeconds: 65,
    sessionPicked: 2,
    todayPicked: 5,
    streak: 3,
    totalPicked: 42,
    totalSeconds: 3600,
    studiedCount: 7,
    dailyGoal: 20,
    libraryCount: 88,
    fontSize: 18,
    onFontSizeChange: noop,
    bold: false,
    onBoldChange: noop,
    serif: false,
    onSerifChange: noop,
    eye: false,
    toolbarWidth: 'auto',
    onToolbarWidthChange: noop,
    toolbarRows: 4,
    onToolbarRowsChange: noop,
    onEyeChange: noop,
    confirmDelSave: false,
    onDeleteSave: noop,
    confirmDeleteData: false,
    onDeleteArticleData: noop,
    ...over,
  }
}

describe('ReaderToolbar：没有文章', () => {
  it('开发版标题旁有 (dev) 标记', () => {
    renderInRouter(<ReaderToolbar {...props()} />)
    expect(screen.getByText('D老师帮你办')).toBeTruthy()
    expect(screen.getByText('(dev)')).toBeTruthy()
  })

  it('只保留保存（禁用）/新建/目标/统计/显示设置', () => {
    renderInRouter(<ReaderToolbar {...props()} />)
    expect((screen.getByRole('button', { name: '保存这篇' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByRole('button', { name: '＋ 新建文章' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /目标/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /选词模式/ })).toBeNull()
    expect(screen.queryByRole('button', { name: '⚡ 速读' })).toBeNull()
    expect(screen.queryByRole('button', { name: /精读/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /日志/ })).toBeNull()
    expect(screen.getByText('88 个生词')).toBeTruthy()
    expect(screen.getByText(/🎯 7\/20 · 🔥3/)).toBeTruthy()
  })

  it('期次筛选只在多于一期且已有原文库时出现', () => {
    const onEditionChange = vi.fn()
    const { rerender } = renderInRouter(<ReaderToolbar {...props({ book, editions: [] })} />)
    expect(screen.queryByTitle('按期次筛选内置文章')).toBeNull()

    const editions: [string, number][] = [
      ['2021-06-12', 1],
      ['2016-09-10', 1],
    ]
    rerender(<ReaderToolbar {...props({ book, editions, onEditionChange })} />)
    fireEvent.change(screen.getByTitle('按期次筛选内置文章'), { target: { value: '2021-06-12' } })
    expect(onEditionChange).toHaveBeenCalledWith('2021-06-12')
  })
})

describe('ReaderToolbar：上一篇 / 下一篇', () => {
  it('把相邻文章的 ref 交给 onPickArticle', () => {
    const onPickArticle = vi.fn()
    renderInRouter(
      <ReaderToolbar
        {...props({
          hasDoc: true,
          saved,
          onPickArticle,
          prevArticle: { ref: 'b:009 Leaders - Interest-rate caps', title: 'Leaders' },
          nextArticle: { ref: 's:saved:1', title: 'Saved' },
        })}
      />,
    )
    fireEvent.click(screen.getByTitle('上一篇：Leaders'))
    fireEvent.click(screen.getByTitle('下一篇：Saved'))
    expect(onPickArticle).toHaveBeenNthCalledWith(1, 'b:009 Leaders - Interest-rate caps')
    expect(onPickArticle).toHaveBeenNthCalledWith(2, 's:saved:1')
  })

  it('第一篇 / 最后一篇时对应按钮禁用', () => {
    renderInRouter(<ReaderToolbar {...props({ hasDoc: true, prevArticle: null, nextArticle: null })} />)
    expect((screen.getByTitle('已经是第一篇') as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByTitle('已经是最后一篇') as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('ReaderToolbar：阅读操作', () => {
  it('选词模式高亮并显示计时统计；全文翻译/自动标词/级别切换', () => {
    const onToggleVocab = vi.fn()
    const onTranslateAll = vi.fn()
    const onVocabLevelChange = vi.fn()
    const onAutoVocab = vi.fn()
    const { rerender } = renderInRouter(
      <ReaderToolbar
        {...props({ hasDoc: true, onToggleVocab, onTranslateAll, onVocabLevelChange, onAutoVocab })}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '选词模式(1)' }))
    expect(onToggleVocab).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '全文翻译' }))
    expect(onTranslateAll).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '自动标词' }))
    expect(onAutoVocab).toHaveBeenCalled()
    fireEvent.change(screen.getByTitle('自动标词的词汇标准'), { target: { value: 'cet6' } })
    expect(onVocabLevelChange).toHaveBeenCalledWith('cet6')

    rerender(<ReaderToolbar {...props({ hasDoc: true, vocabMode: true })} />)
    expect((screen.getByRole('button', { name: '选词模式(1) · 开' }) as HTMLButtonElement).className).toContain('primary')
    expect(screen.getByText(/本轮 2 · 今日 5 ·🔥3 · 累计 42 词/)).toBeTruthy()
  })

  it('译文视图/选中朗读/朗读全文/语音选择', () => {
    const onTranslateViewChange = vi.fn()
    const onAutoSpeakChange = vi.fn()
    const onSpeakSelected = vi.fn()
    const onToggleReadAll = vi.fn()
    const onTtsVoiceChange = vi.fn()
    const { rerender } = renderInRouter(
      <ReaderToolbar
        {...props({
          hasDoc: true,
          selectedId: 's1',
          onTranslateViewChange,
          onAutoSpeakChange,
          onSpeakSelected,
          onToggleReadAll,
          onTtsVoiceChange,
        })}
      />,
    )
    fireEvent.change(screen.getByTitle(/译文显示/), { target: { value: 'below' } })
    expect(onTranslateViewChange).toHaveBeenCalledWith('below')
    fireEvent.click(screen.getByLabelText('选中朗读'))
    expect(onAutoSpeakChange).toHaveBeenCalledWith(true)
    fireEvent.click(screen.getByRole('button', { name: '🔊 读本句' }))
    expect(onSpeakSelected).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '🔊 朗读全文' }))
    expect(onToggleReadAll).toHaveBeenCalled()
    fireEvent.change(screen.getByTitle(/朗读音色/), { target: { value: 'en-GB-SoniaNeural' } })
    expect(onTtsVoiceChange).toHaveBeenCalledWith('en-GB-SoniaNeural')

    rerender(<ReaderToolbar {...props({ hasDoc: true, ttsState: 'loading' })} />)
    expect(screen.getByRole('button', { name: '🔊 合成中…' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '🔊 准备中…' })).toBeTruthy()

    rerender(<ReaderToolbar {...props({ hasDoc: true, ttsState: 'playing' })} />)
    expect(screen.getAllByRole('button', { name: '🔊 朗读中' }).length).toBeGreaterThan(0)
    rerender(<ReaderToolbar {...props({ hasDoc: true, readingAll: true })} />)
    expect(screen.getByRole('button', { name: '⏹ 停止朗读' })).toBeTruthy()
  })

  it('离线音色提示无逐词高亮（Edge 音色不提示）', () => {
    const { rerender } = renderInRouter(<ReaderToolbar {...props({ hasDoc: true })} />)
    expect(screen.queryByText('无逐词高亮')).toBeNull()
    rerender(<ReaderToolbar {...props({ hasDoc: true, ttsVoice: 'local:piper-us' })} />)
    expect(screen.getByText('无逐词高亮')).toBeTruthy()
  })

  it('没有选中句时「读本句」禁用', () => {
    renderInRouter(<ReaderToolbar {...props({ hasDoc: true })} />)
    expect((screen.getByRole('button', { name: '🔊 读本句' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('预生成朗读三态：普通/生成中可取消/已缓存', () => {
    const onPregenerate = vi.fn()
    const onCancelPregenerate = vi.fn()
    const { rerender } = renderInRouter(
      <ReaderToolbar {...props({ hasDoc: true, onPregenerate, onCancelPregenerate })} />,
    )
    fireEvent.click(screen.getByRole('button', { name: '⬇ 预生成朗读' }))
    expect(onPregenerate).toHaveBeenCalled()

    rerender(
      <ReaderToolbar
        {...props({ hasDoc: true, pregenRunning: true, pregenDone: 3, pregenTotal: 9, onCancelPregenerate })}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '⏳ 生成中 3/9' }))
    expect(onCancelPregenerate).toHaveBeenCalled()

    rerender(<ReaderToolbar {...props({ hasDoc: true, pregenAllCached: true })} />)
    expect(screen.getByRole('button', { name: '✅ 已全部缓存' })).toBeTruthy()
  })

  it('速读/精读/日志/目标/编辑/删除保存都走回调', () => {
    const callbacks = {
      onSpeedRead: vi.fn(),
      onOpenGolden: vi.fn(),
      onOpenProduction: vi.fn(),
      onOpenBack: vi.fn(),
      onOpenIntensive: vi.fn(),
      onOpenJournal: vi.fn(),
      onOpenGoals: vi.fn(),
      onEnterEdit: vi.fn(),
      onDeleteSave: vi.fn(),
      onDeleteArticleData: vi.fn(),
    }
    renderInRouter(<ReaderToolbar {...props({ hasDoc: true, savedId: 'saved:1', ...callbacks })} />)
    fireEvent.click(screen.getByRole('button', { name: '⚡ 速读' }))
    fireEvent.click(screen.getByRole('button', { name: '🖋 D老师小课堂' }))
    fireEvent.click(screen.getByRole('button', { name: 'D老师🐄 奶牛工棚' }))
    fireEvent.click(screen.getByRole('button', { name: '🔁 回译' }))
    fireEvent.click(screen.getByRole('button', { name: '🎯 精读' }))
    fireEvent.click(screen.getByRole('button', { name: '📅 日志' }))
    fireEvent.click(screen.getByRole('button', { name: '📌 目标' }))
    fireEvent.click(screen.getByRole('button', { name: '编辑正文' }))
    fireEvent.click(screen.getByRole('button', { name: '删除保存' }))
    fireEvent.click(screen.getByRole('button', { name: '删除本篇文章数据' }))
    for (const fn of Object.values(callbacks)) expect(fn).toHaveBeenCalled()
  })

  it('删除本篇文章数据：未保存不显示；两步确认换文案', () => {
    const onDeleteArticleData = vi.fn()
    const { rerender } = renderInRouter(
      <ReaderToolbar {...props({ hasDoc: true, onDeleteArticleData })} />,
    )
    expect(screen.queryByRole('button', { name: /删除本篇文章数据/ })).toBeNull()

    rerender(
      <ReaderToolbar
        {...props({ hasDoc: true, savedId: 'saved:1', onDeleteArticleData, confirmDeleteData: true })}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '确认删除本篇文章数据' }))
    expect(onDeleteArticleData).toHaveBeenCalled()
  })
})

describe('ReaderToolbar：编辑态与显示设置', () => {
  it('编辑态替换阅读操作：清洗（空草稿禁用）/完成/取消', () => {
    const onCleanupEdit = vi.fn()
    const onApplyEdit = vi.fn()
    const onCancelEdit = vi.fn()
    const { rerender } = renderInRouter(
      <ReaderToolbar
        {...props({ hasDoc: true, editing: true, onCleanupEdit, onApplyEdit, onCancelEdit })}
      />,
    )
    expect(screen.queryByRole('button', { name: '⚡ 速读' })).toBeNull()
    expect(screen.queryByRole('button', { name: '保存这篇' })).toBeTruthy()
    expect((screen.getByRole('button', { name: '生成清洗提示词' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '完成' }))
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(onApplyEdit).toHaveBeenCalled()
    expect(onCancelEdit).toHaveBeenCalled()

    rerender(
      <ReaderToolbar {...props({ hasDoc: true, editing: true, draft: 'text', onCleanupEdit })} />,
    )
    fireEvent.click(screen.getByRole('button', { name: '生成清洗提示词' }))
    expect(onCleanupEdit).toHaveBeenCalled()
  })

  it('显示设置：字号滑杆/加减步进/加粗/衬线/护眼', () => {
    const onFontSizeChange = vi.fn()
    const onBoldChange = vi.fn()
    const onSerifChange = vi.fn()
    const onEyeChange = vi.fn()
    const { rerender } = renderInRouter(
      <ReaderToolbar
        {...props({ fontSize: 18, onFontSizeChange, onBoldChange, onSerifChange, onEyeChange })}
      />,
    )
    const range = screen.getByTitle('正文字号') as HTMLInputElement
    expect(range.value).toBe('18')
    expect(range.min).toBe('12')
    expect(range.max).toBe('32')
    expect(range.step).toBe('0.5')
    expect(screen.getByText('18px')).toBeTruthy()
    fireEvent.change(range, { target: { value: '21.5' } })
    expect(onFontSizeChange).toHaveBeenLastCalledWith(21.5)
    fireEvent.click(screen.getByRole('button', { name: '增大字号' }))
    expect(onFontSizeChange).toHaveBeenLastCalledWith(18.5)
    fireEvent.click(screen.getByRole('button', { name: '减小字号' }))
    expect(onFontSizeChange).toHaveBeenLastCalledWith(17.5)

    rerender(
      <ReaderToolbar
        {...props({ fontSize: 12, onFontSizeChange, onBoldChange, onSerifChange, onEyeChange })}
      />,
    )
    expect((screen.getByRole('button', { name: '减小字号' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: '增大字号' }) as HTMLButtonElement).disabled).toBe(false)

    rerender(
      <ReaderToolbar
        {...props({ fontSize: 32, onFontSizeChange, onBoldChange, onSerifChange, onEyeChange })}
      />,
    )
    expect((screen.getByRole('button', { name: '增大字号' }) as HTMLButtonElement).disabled).toBe(true)

    fireEvent.click(screen.getByLabelText('加粗'))
    fireEvent.click(screen.getByLabelText('衬线'))
    fireEvent.click(screen.getByLabelText('护眼'))
    expect(onBoldChange).toHaveBeenCalledWith(true)
    expect(onSerifChange).toHaveBeenCalledWith(true)
    expect(onEyeChange).toHaveBeenCalledWith(true)
  })

  it('保存按钮在有文档时可点；删除保存两步文案', () => {
    const onSave = vi.fn()
    const { rerender } = renderInRouter(<ReaderToolbar {...props({ hasDoc: true, onSave })} />)
    fireEvent.click(screen.getByRole('button', { name: '保存这篇' }))
    expect(onSave).toHaveBeenCalled()

    rerender(<ReaderToolbar {...props({ hasDoc: true, savedId: 'saved:1', confirmDelSave: true })} />)
    expect(screen.getByRole('button', { name: '确认删除保存' })).toBeTruthy()
  })

  it('顶栏宽度：自适应时按钮区按内容宽（不铺满），改了档位走回调', () => {
    const onToolbarWidthChange = vi.fn()
    const { container, rerender } = renderInRouter(<ReaderToolbar {...props({ hasDoc: true, onToolbarWidthChange })} />)
    // 默认自适应 = fit-content：窗口再宽，这一块也不会被拉满
    expect((container.querySelector('.tb-inner') as HTMLElement).style.width).toBe('fit-content')

    fireEvent.change(screen.getByTitle(/顶栏按钮区的宽度/), { target: { value: 'full' } })
    expect(onToolbarWidthChange).toHaveBeenCalledWith('full')

    // 存档被读回来时（比如选了「铺满」），直接体现成 100%
    rerender(<ReaderToolbar {...props({ hasDoc: true, toolbarWidth: 'full' })} />)
    expect((container.querySelector('.tb-inner') as HTMLElement).style.width).toBe('100%')
  })

  it('顶栏行数：4 行各自一行，3 / 2 行把相邻组并起来（控件不丢，「显示」仍在最后）', () => {
    const { container, rerender } = renderInRouter(<ReaderToolbar {...props({ hasDoc: true })} />)
    expect(container.querySelectorAll('.tb-row')).toHaveLength(4)
    expect(container.querySelectorAll('.tb-sep')).toHaveLength(0)
    // 「选中朗读」不再占视图行，跟在「显示 ⚙」右边
    expect(container.querySelectorAll('.tb-row')[1].querySelector('.tb-autospeak')).toBeNull()

    rerender(<ReaderToolbar {...props({ hasDoc: true, toolbarRows: 3 })} />)
    const rows3 = container.querySelectorAll('.tb-row')
    expect(rows3).toHaveLength(3)
    expect(rows3[2].className).toContain('tb-row-action-status')
    // 合并处一条竖线，说明这两组本来各占一行
    expect(container.querySelectorAll('.tb-sep')).toHaveLength(1)
    expect(container.querySelector('.tb-settings')).toBeTruthy()

    rerender(<ReaderToolbar {...props({ hasDoc: true, toolbarRows: 2 })} />)
    const rows2 = container.querySelectorAll('.tb-row')
    expect(rows2).toHaveLength(2)
    expect(rows2[0].className).toContain('tb-row-doc-view')
    expect(container.querySelectorAll('.tb-sep')).toHaveLength(2)
    // 统计组恒在最后一行；「显示 ⚙」后面紧跟「选中朗读」，都贴在顶栏右端
    expect(rows2[1].querySelector('.tb-settings')).toBeTruthy()
    expect(rows2[1].lastElementChild?.className).toContain('tb-autospeak')
  })

  it('顶栏行数：改了档位走回调（值为数字）', () => {
    const onToolbarRowsChange = vi.fn()
    renderInRouter(<ReaderToolbar {...props({ hasDoc: true, onToolbarRowsChange })} />)
    fireEvent.change(screen.getByTitle(/顶栏按钮区分几行/), { target: { value: '2' } })
    expect(onToolbarRowsChange).toHaveBeenCalledWith(2)
  })

  it('有原文库/已保存文章时渲染文章选择器', () => {
    const { container } = renderInRouter(
      <ReaderToolbar {...props({ book, saved, savedGroups: [['未分组', saved]] })} />,
    )
    expect(container.querySelector('.picker')).toBeTruthy()
    expect(screen.getByRole('button', { name: /选择文章/ })).toBeTruthy()
  })

  it('多本书时渲染书名筛选下拉，选择后走回调', () => {
    const onSavedBookChange = vi.fn()
    renderInRouter(
      <ReaderToolbar
        {...props({
          saved,
          savedGroups: [
            ['economist20260905', saved],
            ['economist20260912', saved],
          ],
          savedBooks: [
            ['economist20260905', 78],
            ['economist20260912', 71],
          ],
          savedBook: '全部',
          onSavedBookChange,
        })}
      />,
    )
    const select = screen.getByTitle('按书 / 期次筛选已保存文章')
    fireEvent.change(select, { target: { value: 'economist20260912' } })
    expect(onSavedBookChange).toHaveBeenCalledWith('economist20260912')
  })

  it('还有下一页时选择器里有「加载更多」，点它走回调', () => {
    const onLoadMoreSaved = vi.fn()
    renderInRouter(
      <ReaderToolbar
        {...props({
          saved,
          savedGroups: [['单篇', saved]],
          savedHasMore: true,
          onLoadMoreSaved,
        })}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /选择文章/ }))
    fireEvent.click(screen.getByText('加载更多 ↓'))
    expect(onLoadMoreSaved).toHaveBeenCalledTimes(1)
  })
})
