import type { NavigateFunction } from 'react-router-dom'
import { goldenPanelPath, productionPanelPath, writePanelPath, type ReaderRoute } from './route'
import type { ProductionPanelActions } from './panels/ProductionPanel'
import type { WritingPanelActions } from './panels/WritingPanel'

/** 把面板子视图 / 历史详情导航统一接进 URL query（路由纯函数在 route.ts）。 */
export function createPanelActions(navigate: NavigateFunction, currentSlug: string, route: ReaderRoute) {
  const goldenNavigate = (
    state: Parameters<typeof goldenPanelPath>[1],
    opts?: { replace?: boolean },
  ) => navigate(goldenPanelPath(currentSlug, state), { replace: opts?.replace })

  const productionActions: ProductionPanelActions = {
    route: route.production,
    onNavigate: (state, opts) =>
      navigate(productionPanelPath(currentSlug, state), { replace: opts?.replace }),
  }

  /**
   * 仿写面板的 URL 接线：历史列表 / 详情都写进 `/p/write?wv=…&wr=…&ws=…`。
   * 从精读面板点「练习历史」进来时 `back` 必须是 `intensive`，否则关掉仿写会掉回主界面。
   */
  const writingActions: WritingPanelActions = {
    route: route.write,
    onNavigate: (state, opts) =>
      navigate(writePanelPath(currentSlug, state, route.back ?? ''), { replace: opts?.replace }),
    onOpenHistory: (recordKey, scope) =>
      navigate(writePanelPath(currentSlug, { view: 'history', recordKey, scope }, 'intensive')),
  }

  return { goldenNavigate, productionActions, writingActions }
}
