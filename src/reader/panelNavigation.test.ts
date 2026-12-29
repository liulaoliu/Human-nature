import { describe, expect, it, vi } from 'vitest'
import type { NavigateFunction } from 'react-router-dom'
import type { ReaderRoute } from './route'
import { createPanelActions } from './panelNavigation'

const route: ReaderRoute = { slug: 'my-article', panel: '', overlay: '', back: 'intensive' }

describe('createPanelActions：把面板动作接进 URL', () => {
  it('golden / production / write 都调用 navigate，仿写历史带 back=intensive', () => {
    const navigate = vi.fn() as unknown as NavigateFunction
    const actions = createPanelActions(navigate, 'my-article', route)

    actions.goldenNavigate({ view: 'bank' }, { replace: true })
    expect(navigate).toHaveBeenLastCalledWith('/reader/a/my-article/p/golden?gv=bank', { replace: true })

    actions.productionActions.onNavigate?.({ view: 'history', scope: 'all' })
    expect(navigate).toHaveBeenLastCalledWith('/reader/a/my-article/p/production?ph=1&pa=all', {
      replace: undefined,
    })

    actions.writingActions.onOpenHistory?.('rec:1', 'article')
    expect(navigate).toHaveBeenLastCalledWith(
      '/reader/a/my-article/p/write?wv=history&wr=rec%3A1&ws=article&back=intensive',
    )
  })
})
