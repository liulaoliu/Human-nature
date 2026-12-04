// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ArticlePicker from './ArticlePicker'
import type { ArticleBook } from '../core/matchArticle'
import type { SavedArticle } from '../core/ports'
import { clearRecentArticlesMemory } from '../state/recentArticles'
import { installFakeStorage } from './testStorage'

let restoreStorage: () => void = () => {}
let scrollIntoView: ReturnType<typeof vi.fn>
beforeEach(() => {
  restoreStorage = installFakeStorage()
  clearRecentArticlesMemory()
  scrollIntoView = vi.fn()
  // jsdom 没有 scrollIntoView；装一个假的，断言「定位到了哪一行」
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    writable: true,
    value: scrollIntoView,
  })
})
afterEach(() => {
  restoreStorage()
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
})

function saved(id: string, title: string): SavedArticle {
  return {
    id,
    title,
    sourceKey: null,
    text: '',
    paragraphs: [],
    sentences: [],
    updatedAt: '2026-10-19T00:00:00.000Z',
  }
}

function setup(savedList: SavedArticle[] = [saved('s1', 'Alpha saved'), saved('s2', 'Beta saved')]) {
  const onPick = vi.fn()
  render(
    <ArticlePicker
      book={{}}
      saved={savedList}
      savedGroups={[['单篇', savedList]]}
      builtinKeys={['Alpha builtin', 'Beta builtin']}
      currentValue=""
      onPick={onPick}
    />,
  )
  fireEvent.click(screen.getByTitle('选择文章'))
  return { onPick }
}

describe('ArticlePicker：最近打开', () => {
  it('置顶单独分组；点它就打开，同一条不会重复', () => {
    localStorage.setItem('reader:recentArticles', JSON.stringify(['s:s2', 's:s1']))
    const { onPick } = setup()

    expect(screen.getByText('最近打开（2）')).toBeTruthy()
    // 最近分组在最上面，目录里仍各有一份（Beta saved 出现两次）
    expect(screen.getAllByText('Beta saved')).toHaveLength(2)
    fireEvent.click(screen.getAllByText('Beta saved')[0]!)
    expect(onPick).toHaveBeenCalledWith('s:s2')
  })

  it('搜索 / 只看未读同样过滤最近分组；一篇都不匹配就不显示分组', () => {
    localStorage.setItem('reader:recentArticles', JSON.stringify(['s:s2']))
    setup()
    fireEvent.change(screen.getByPlaceholderText('搜索文章标题…'), { target: { value: 'alpha' } })
    expect(screen.queryByText('最近打开（1）')).toBeNull()
  })

  it('没有最近记录时不渲染空分组', () => {
    setup()
    expect(screen.queryByText(/最近打开/)).toBeNull()
  })

  it('当前文章一变就记进最近打开', () => {
    const list = [saved('s1', 'Alpha saved'), saved('s2', 'Beta saved')]
    render(
      <ArticlePicker
        book={{}}
        saved={list}
        savedGroups={[['单篇', list]]}
        builtinKeys={[]}
        currentValue="s:s2"
        onPick={vi.fn()}
      />,
    )
    expect(JSON.parse(localStorage.getItem('reader:recentArticles') ?? 'null')).toEqual(['s:s2'])
  })
})

describe('ArticlePicker：标题搜索', () => {
  it('按标题过滤内置与已保存列表（不区分大小写）', () => {
    setup()
    fireEvent.change(screen.getByPlaceholderText('搜索文章标题…'), { target: { value: 'ALPHA' } })

    expect(screen.getByText('Alpha builtin')).toBeTruthy()
    expect(screen.getByText('Alpha saved')).toBeTruthy()
    expect(screen.queryByText('Beta builtin')).toBeNull()
    expect(screen.queryByText('Beta saved')).toBeNull()
  })

  it('无匹配时给出空状态，不是「都读完了」', () => {
    setup()
    fireEvent.change(screen.getByPlaceholderText('搜索文章标题…'), { target: { value: 'zzz' } })

    expect(screen.getByText('没搜到匹配的文章')).toBeTruthy()
    expect(screen.queryByText('都读完了 🎉')).toBeNull()
  })

  it('搜索词不持久化：关掉再打开就清空', () => {
    setup()
    const input = screen.getByPlaceholderText('搜索文章标题…')
    fireEvent.change(input, { target: { value: 'alpha' } })
    expect((input as HTMLInputElement).value).toBe('alpha')

    // 点选择按钮关闭，再打开
    fireEvent.click(screen.getByTitle('选择文章'))
    fireEvent.click(screen.getByTitle('选择文章'))
    expect((screen.getByPlaceholderText('搜索文章标题…') as HTMLInputElement).value).toBe('')
  })

  it('已保存文章显示导入来源；旧文章没有来源就不标', () => {
    setup([
      saved('s1', 'Alpha saved'),
      { ...saved('s2', 'Beta saved'), origin: 'epub' },
    ])
    expect(screen.getByText('EPUB')).toBeTruthy()
    expect(screen.queryByText('原文库')).toBeNull()
  })

  it('搜索后点结果仍然能选中并关闭', () => {
    const { onPick } = setup()
    fireEvent.change(screen.getByPlaceholderText('搜索文章标题…'), { target: { value: 'alpha saved' } })
    fireEvent.click(screen.getByText('Alpha saved'))

    expect(onPick).toHaveBeenCalledWith('s:s1')
    expect(screen.queryByPlaceholderText('搜索文章标题…')).toBeNull()
  })

  it('受控时搜索词交给上层（服务端搜索），本组件只回调和按它过滤', () => {
    const onQueryChange = vi.fn()
    render(
      <ArticlePicker
        book={{}}
        saved={[saved('s1', 'Alpha saved'), saved('s2', 'Beta saved')]}
        savedGroups={[['单篇', [saved('s1', 'Alpha saved'), saved('s2', 'Beta saved')]]]}
        builtinKeys={[]}
        currentValue=""
        onPick={vi.fn()}
        query="beta"
        onQueryChange={onQueryChange}
      />,
    )
    fireEvent.click(screen.getByTitle('选择文章'))

    const input = screen.getByPlaceholderText('搜索文章标题…') as HTMLInputElement
    expect(input.value).toBe('beta')
    // 过滤按上层给的词走，不是组件自己攒的。
    expect(screen.queryByText('Alpha saved')).toBeNull()
    expect(screen.getByText('Beta saved')).toBeTruthy()

    fireEvent.change(input, { target: { value: 'gamma' } })
    expect(onQueryChange).toHaveBeenCalledWith('gamma')
    // 受控：上层没改值，输入框就还是 beta。
    expect(input.value).toBe('beta')
  })

  it('显示建立日期；真的改过才附带修改日期', () => {
    setup([
      {
        ...saved('s1', 'Alpha saved'),
        createdAt: '2026-10-01T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      {
        ...saved('s2', 'Beta saved'),
        createdAt: '2026-10-01T00:00:00.000Z',
        updatedAt: '2026-10-01T00:00:00.000Z',
      },
    ])

    expect(screen.getByText('2026-10-01 · 改 2026-10-24')).toBeTruthy()
    expect(screen.getByText('2026-10-01')).toBeTruthy()
  })
})

const pickerBook: ArticleBook = {
  'Alpha builtin': { title: 'Alpha builtin', words: 10, text: 'Alpha builtin text.' },
  'Beta builtin': { title: 'Beta builtin', words: 10, text: 'Beta builtin text.' },
}
const pickerSaved = [saved('s1', 'Alpha saved'), saved('s2', 'Beta saved')]

function openPicker(currentValue: string, book: ArticleBook = pickerBook) {
  render(
    <ArticlePicker
      book={book}
      saved={pickerSaved}
      savedGroups={[['单篇', pickerSaved]]}
      builtinKeys={Object.keys(book)}
      currentValue={currentValue}
      onPick={vi.fn()}
    />,
  )
  fireEvent.click(screen.getByTitle('选择文章'))
  return document.querySelector<HTMLElement>('.picker-pop')!
}

describe('ArticlePicker：目录分页的「加载更多」', () => {
  function openPaging(props: { hasMore?: boolean; loadingMore?: boolean; onLoadMore?: () => void }) {
    const list = [saved('s1', 'Alpha saved')]
    render(
      <ArticlePicker
        book={{}}
        saved={list}
        savedGroups={[['单篇', list]]}
        builtinKeys={[]}
        currentValue=""
        onPick={vi.fn()}
        {...props}
      />,
    )
    fireEvent.click(screen.getByTitle('选择文章'))
  }

  it('还有下一页时露出按钮，点它回调一次', () => {
    const onLoadMore = vi.fn()
    openPaging({ hasMore: true, onLoadMore })

    fireEvent.click(screen.getByText('加载更多 ↓'))
    expect(onLoadMore).toHaveBeenCalledTimes(1)
  })

  it('正在拉时按钮禁用并换成「正在加载…」', () => {
    const onLoadMore = vi.fn()
    openPaging({ hasMore: true, loadingMore: true, onLoadMore })

    const btn = screen.getByText('正在加载…') as HTMLButtonElement
    expect(btn.disabled).toBe(true)
    fireEvent.click(btn)
    expect(onLoadMore).not.toHaveBeenCalled()
  })

  it('到头了（hasMore=false）就不显示按钮', () => {
    openPaging({ hasMore: false, onLoadMore: vi.fn() })
    expect(screen.queryByText('加载更多 ↓')).toBeNull()
  })

  it('还有下一页时，空分组不显示「都读完了」', () => {
    render(
      <ArticlePicker
        book={{}}
        saved={[]}
        savedGroups={[]}
        builtinKeys={[]}
        currentValue=""
        onPick={vi.fn()}
        hasMore
        onLoadMore={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByTitle('选择文章'))
    expect(screen.queryByText('都读完了 🎉')).toBeNull()
    expect(screen.getByText('加载更多 ↓')).toBeTruthy()
  })
})

describe('ArticlePicker：打开时定位当前文章', () => {
  it('定位目录里的当前行，而不是「最近打开」里的副本', () => {
    localStorage.setItem('reader:recentArticles', JSON.stringify(['s:s2']))
    const pop = openPicker('s:s2')

    const rows = within(pop).getAllByRole('button', { name: /^Beta saved/ })
    expect(rows).toHaveLength(2)
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    expect(scrollIntoView.mock.instances[0]).toBe(rows[1])
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' })
  })

  it('当前文章的分组收起了，打开时先展开再定位', () => {
    openPicker('b:Beta builtin')
    // 收起「内置」：最近打开里还剩一份，目录里那行消失
    fireEvent.click(screen.getByRole('button', { name: /内置（2）/ }))
    expect(
      within(document.querySelector<HTMLElement>('.picker-pop')!).getAllByRole('button', { name: 'Beta builtin' }),
    ).toHaveLength(1)

    // 关掉再打开：自动展开当前文章所在分组
    fireEvent.click(screen.getByTitle('选择文章'))
    fireEvent.click(screen.getByTitle('选择文章'))

    const pop = document.querySelector<HTMLElement>('.picker-pop')!
    const rows = within(pop).getAllByRole('button', { name: 'Beta builtin' })
    expect(rows).toHaveLength(2)
    expect(scrollIntoView.mock.instances.at(-1)).toBe(rows[1])
  })

  it('没有当前文章时不滚动', () => {
    openPicker('')
    expect(scrollIntoView).not.toHaveBeenCalled()
  })
})
