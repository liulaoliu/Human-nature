import { Navigate, Route, Routes } from 'react-router-dom'
import ReaderRoot from './reader/ReaderRoot'

/**
 * 全站路由树（单入口 SPA）。
 *
 * 阅读页是唯一页面，直接静态 import：`/` 也立刻 replace 到 `/reader`，
 * 再套一层 `lazy()` 只会多一次「入口 JS → ReaderRoot chunk」的瀑布。
 * 词典 / PDF / 会话面板仍然在 ReaderRoot 内部按需加载，首屏不会带上它们。
 *
 *   /            直接进阅读页（replace 到 /reader）
 *   /reader/**   精读 / 生词本
 *
 * 旧的跟读页（`/`，`src/ui`）已经下线：项目从「跟读 + 精读两套页面」
 * 收敛成只有一个阅读页，速读里的「🎧 复读」接替了原来跟读的练习场景。
 *
 * 保留 `/reader/**` 这一层而不是把阅读页直接挂在 `/`：收藏夹、旧链接、
 * `panelPath()` 生成的地址都还指着它；`/` 只做一次跳转，历史里不留空页。
 */
export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/reader" replace />} />
      <Route path="/reader/*" element={<ReaderRoot />} />
      {/* 认不出的地址回阅读页；旧 /reader.html、/index.html 在启动时已换成干净路径 */}
      <Route path="*" element={<Navigate to="/reader" replace />} />
    </Routes>
  )
}
