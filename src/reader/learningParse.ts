import { normalizeLearningSection, type LearningData, type LearningSection } from '../core/learning'

/**
 * 单个学习 section 的 localStorage 解析守卫。
 *
 * 备份 JSON、旧版本残留、手改数据都可能不是数组/对象；坏数据必须回到空值，
 * 不能让 `readDone.map(...)` / `history.map(...)` 在首帧直接崩掉。
 */
export function parseLearningSection<K extends LearningSection>(key: K) {
  return (raw: string): LearningData[K] => {
    try {
      return normalizeLearningSection(key, JSON.parse(raw))
    } catch {
      return normalizeLearningSection(key, null)
    }
  }
}
