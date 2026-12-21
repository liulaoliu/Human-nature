import { useEffect, useMemo, useRef, useState } from 'react'
import type { ArticleBook } from '../core/matchArticle'
import type { SavedArticle } from '../core/ports'
import { articleOriginLabel } from '../core/articleOrigin'
import { articleDateKeys } from '../core/articleMeta'
import { useHotkeys } from './useHotkeys'
import { useRecentArticles } from './hooks/useRecentArticles'

interface Props {
  book: ArticleBook | null
  saved: SavedArticle[]
  savedGroups: [string, SavedArticle[]][]
  builtinKeys: string[]
  currentValue: string
  onPick: (value: string) => void
  /** 文章标识（内置=book key，已保存=savedId）→ **第一次**读完的日期键 */
  readDays?: Record<string, string>
  /** 当前这本书还有没有没拉到目录里的下一页（目录按书 + 游标分页）。 */
  hasMore?: boolean
  loadingMore?: boolean
  onLoadMore?: () => void
  /**
   * 搜索词（受控时由外部持有）。
   *
   * 目录已经分页了，客户端手里只有当前几页 —— 本地过滤等于「只在已加载的
   * 几十篇里搜」，明明存在的标题也搜不到。所以搜索词交给上层发给服务端
   * （`?q=`），这里只负责显示和回调。
   */
  query?: string
  onQueryChange?: (value: string) => void
}

/**
 * 文章选择器：自定义下拉，内置 / 已保存（按书）分组都可展开收起。
 * 原生 <select> 的 <optgroup> 不能折叠，所以自己画。
 */
export default function ArticlePicker({
  book,
  saved,
  savedGroups,
  builtinKeys,
  currentValue,
  onPick,
  readDays = {},
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  query: queryProp,
  onQueryChange,
}: Props) {
  const [open, setOpen] = useState(false)
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const [hideRead, setHideRead] = useState(false)
  /**
   * 标题搜索。受控（传了 `onQueryChange`）时值存在上层 —— 因为搜索要发到服务端，
   * 上层得知道搜的是什么；没传就还是本组件内存里，关掉下拉即清空。
   */
  const [queryLocal, setQueryLocal] = useState('')
  const query = queryProp ?? queryLocal
  const setQuery = onQueryChange ?? setQueryLocal
  /** 最近打开：独立分组，不改下面的目录顺序。 */
  const recentRefs = useRecentArticles(currentValue)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const popRef = useRef<HTMLDivElement | null>(null)

  const close = () => {
    setOpen(false)
    setQuery('')
  }

  /**
   * 打开下拉时先把当前文章所在分组展开：分组收起来的话，列表里根本没有
   * 那一行可定位，自动滚动就落空了。
   */
  const revealCurrent = () => {
    setClosed((prev) => {
      let next = prev
      const expand = (key: string) => {
        if (!next.has(key)) return
        if (next === prev) next = new Set(prev)
        next.delete(key)
      }
      if (currentValue.startsWith('b:')) expand('builtin')
      if (currentValue.startsWith('s:')) {
        const id = currentValue.slice(2)
        expand('saved')
        const group = savedGroups.find(([, list]) => list.some((a) => a.id === id))
        if (group) expand(`book:${group[0]}`)
      }
      return next
    })
  }

  const toggleOpen = () => {
    if (open) {
      close()
      return
    }
    revealCurrent()
    setOpen(true)
  }

  /**
   * 打开后把当前选中的文章滚到可视区中间。列表很长（内置 + 多本书），
   * 默认停在顶部会看不到自己。「最近打开」里有同一篇，但定位以目录里的
   * 那一行为准——最近分组只是快捷入口。
   */
  useEffect(() => {
    if (!open) return
    const pop = popRef.current
    const item =
      pop?.querySelector<HTMLElement>('.picker-item.on:not([data-recent])') ??
      pop?.querySelector<HTMLElement>('.picker-item.on')
    item?.scrollIntoView?.({ block: 'center' })
  }, [open])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        // 不用外层 `close`：它每次渲染都是新函数，放进来会让这个监听反复重装。
        setOpen(false)
        setQuery('')
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open, setQuery])

  // Esc 关下拉：走全局键盘分发，最高优先级（弹层打开时先关它）
  useHotkeys(
    (e) => {
      if (e.key === 'Escape') close()
    },
    open,
    100,
  )

  const label = useMemo(() => {
    if (currentValue.startsWith('b:')) return currentValue.slice(2)
    if (currentValue.startsWith('s:')) {
      const a = saved.find((x) => x.id === currentValue.slice(2))
      return a ? a.title : '已保存文章'
    }
    return '选择文章…'
  }, [currentValue, saved])

  const toggle = (key: string) =>
    setClosed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  const expanded = (key: string) => !closed.has(key)

  const choose = (value: string) => {
    onPick(value)
    close()
  }

  /** 已读完（会带上「第一次读完」的日期）。 */
  const readOf = (id: string) => readDays[id]
  const q = query.trim().toLowerCase()
  const matchTitle = (title: string) => !q || title.toLowerCase().includes(q)
  const shownBuiltin = builtinKeys.filter((k) => matchTitle(k) && (!hideRead || !readOf(k)))
  const shownGroups: [string, SavedArticle[]][] = savedGroups
    .map(([name, list]): [string, SavedArticle[]] => [
      name,
      list.filter((a) => matchTitle(a.title) && (!hideRead || !readOf(a.id))),
    ])
    .filter(([, list]) => list.length > 0)

  /** 最近打开（最近的在前）：只留目录里还在的文章，并跟随搜索 / 只看未读过滤。 */
  const recentItems = recentRefs.flatMap((ref) => {
    const id = ref.slice(2)
    if (ref.startsWith('b:')) {
      return book?.[id] ? [{ ref, id, title: id }] : []
    }
    const a = saved.find((x) => x.id === id)
    return a ? [{ ref, id: a.id, title: a.title }] : []
  }).filter((x) => matchTitle(x.title) && (!hideRead || !readOf(x.id)))

  const readBadge = (id: string) =>
    readOf(id) ? (
      <span className="picker-read" title={`已于 ${readOf(id)} 读完（同一篇不再重复计入）`}>
        ✓ {readOf(id).slice(5)}
      </span>
    ) : null

  return (
    <div className="picker" ref={rootRef}>
      <button
        className={'picker-btn' + (open ? ' open' : '')}
        onClick={toggleOpen}
        title="选择文章"
        aria-expanded={open}
      >
        <span className="picker-label">{label}</span>
        <span className={'caret' + (open ? ' up' : '')}>▾</span>
      </button>

      {open && (
        <div className="picker-pop" role="listbox" ref={popRef}>
          <div className="picker-search">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索文章标题…"
              aria-label="搜索文章标题"
              autoFocus
            />
          </div>

          <div className="picker-filter">
            <label className="check-inline" title="把已经读完的文章藏起来（同一篇不会重复计入）">
              <input type="checkbox" checked={hideRead} onChange={(e) => setHideRead(e.target.checked)} />
              只看未读
            </label>
            <span className="muted">
              已读 {Object.keys(readDays).length} 篇
              {hideRead ? ` · 未读 ${shownBuiltin.length + shownGroups.reduce((n, [, l]) => n + l.length, 0)} 篇` : ''}
            </span>
          </div>

          {recentItems.length > 0 && (
            <div className="picker-section">
              <div className="picker-head as-label">最近打开（{recentItems.length}）</div>
              {recentItems.map((item) => (
                <button
                  key={item.ref}
                  data-recent="1"
                  className={
                    'picker-item' + (currentValue === item.ref ? ' on' : '') + (readOf(item.id) ? ' read' : '')
                  }
                  onClick={() => choose(item.ref)}
                  title={item.title}
                >
                  {item.title}
                  {readBadge(item.id)}
                </button>
              ))}
            </div>
          )}

          {book && shownBuiltin.length > 0 && (
            <div className="picker-section">
              <button className="picker-head" onClick={() => toggle('builtin')}>
                <span className={'caret' + (expanded('builtin') || q ? '' : ' closed')}>▾</span>
                内置（{shownBuiltin.length}）
              </button>
              {(expanded('builtin') || q) &&
                shownBuiltin.map((k) => (
                  <button
                    key={k}
                    className={'picker-item' + (currentValue === `b:${k}` ? ' on' : '') + (readOf(k) ? ' read' : '')}
                    onClick={() => choose(`b:${k}`)}
                    title={readOf(k) ? `${k}\n已读：${readOf(k)}` : k}
                  >
                    {k}
                    {readBadge(k)}
                  </button>
                ))}
            </div>
          )}

          {shownGroups.length > 0 && (
            <div className="picker-section">
              <button className="picker-head" onClick={() => toggle('saved')}>
                <span className={'caret' + (expanded('saved') || q ? '' : ' closed')}>▾</span>
                已保存（{shownGroups.reduce((n, [, l]) => n + l.length, 0)}）
              </button>
              {(expanded('saved') || q) &&
                shownGroups.map(([bookName, list]) => {
                  const gkey = `book:${bookName}`
                  const single = bookName === '单篇'
                  const isOpenGroup = expanded(gkey) || !!q
                  return (
                    <div key={gkey}>
                      <button
                        className="picker-sub"
                        onClick={() => (single ? undefined : toggle(gkey))}
                        disabled={single}
                        title={single ? '' : '展开 / 收起这本书'}
                      >
                        {!single && <span className={'caret' + (isOpenGroup ? '' : ' closed')}>▾</span>}
                        {single ? '单篇' : `📖 ${bookName}`}（{list.length}）
                      </button>
                      {(single || isOpenGroup) &&
                        list.map((a) => {
                          const { created, updated, edited } = articleDateKeys(a)
                          const origin = articleOriginLabel(a.origin)
                          return (
                            <button
                              key={a.id}
                              className={
                                'picker-item sub' + (currentValue === `s:${a.id}` ? ' on' : '') + (readOf(a.id) ? ' read' : '')
                              }
                              onClick={() => choose(`s:${a.id}`)}
                              title={`${a.title}${created ? `\n建立：${created}` : ''}${
                                edited ? `\n最后修改：${updated}` : ''
                              }${origin ? `\n来源：${origin}` : ''}${readOf(a.id) ? `\n已读：${readOf(a.id)}` : ''}`}
                            >
                              <span className="picker-item-title">{single ? a.title : a.title.replace(`${bookName} · `, '')}</span>
                              {origin && <span className="picker-origin">{origin}</span>}
                              {created && (
                                <span className="picker-item-date">
                                  {created}
                                  {edited ? ` · 改 ${updated}` : ''}
                                </span>
                              )}
                              {readBadge(a.id)}
                            </button>
                          )
                        })}
                    </div>
                  )
                })}
            </div>
          )}

          {onLoadMore && hasMore && (
            <div className="picker-section">
              <button className="picker-more" onClick={onLoadMore} disabled={loadingMore}>
                {loadingMore ? '正在加载…' : '加载更多 ↓'}
              </button>
            </div>
          )}

          {shownBuiltin.length === 0 && shownGroups.length === 0 && !hasMore && (
            <div className="muted picker-empty">{q ? '没搜到匹配的文章' : '都读完了 🎉'}</div>
          )}
        </div>
      )}
    </div>
  )
}
