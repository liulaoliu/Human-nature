import type { SavedArticle } from './ports'

/**
 * 「已保存文章」列表的局部增减 —— **存 / 删 / 改名之后不再回读整库**。
 *
 * 以前这几个动作做完都要 `repo.list()` 拉一遍全量（1,000 篇 = 一份完整正文目录），
 * 只为把列表里那几条换成新的。写操作本身已经知道变了哪一篇，于情于理都该就地改：
 * 走这里，写一次只动受影响的那几条。
 *
 * 目录顺序与 `ArticleRepoPort.list()` 保持一致（`updatedAt` 倒序，同时间再按标题 / id），
 * 否则「存完之后选择器里的位置」和「刷新之后的位置」会对不上。
 */
export interface SavedPatch {
  /** 存过的文章（已存在的按 id 替换，新的追加）。 */
  upsert?: readonly SavedArticle[]
  /** 删掉的 id。 */
  remove?: readonly string[]
}

/** 允许「整份替换」和「基于上一版的增量」两种写法，和 React 的 setState 同形。 */
export type SavedListUpdate = SavedArticle[] | ((prev: SavedArticle[]) => SavedArticle[])

/** 目录排序：最近改过的在前；时间相同按标题 / id，保证同一份数据每次顺序一致。 */
export function orderSavedArticles(list: readonly SavedArticle[]): SavedArticle[] {
  return [...list].sort(
    (a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id),
  )
}

/**
 * 把一次写操作的结果应用到目录上。
 *
 * 不读存储、不碰时间：`updatedAt` 由写入方给（它刚刚才 `save` 过），这里只负责摆位置。
 * 返回新数组（上游是 React state，不能原地改）。
 */
export function applySavedPatch(list: readonly SavedArticle[], patch: SavedPatch): SavedArticle[] {
  const remove = patch.remove
  const upsert = patch.upsert
  if (!remove?.length && !upsert?.length) return list as SavedArticle[]
  const dropped = remove?.length ? new Set(remove) : null
  const next = dropped ? list.filter((a) => !dropped.has(a.id)) : [...list]
  if (upsert?.length) {
    const at = new Map(next.map((a, i) => [a.id, i]))
    for (const a of upsert) {
      const i = at.get(a.id)
      if (i === undefined) {
        at.set(a.id, next.length)
        next.push(a)
      } else {
        next[i] = a
      }
    }
  }
  return orderSavedArticles(next)
}
