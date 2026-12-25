/**
 * `PATCH /api/store/vocab/delta` 的线协议字段清单。
 *
 * 客户端对应 `src/core/vocab/delta.ts` 的 `VocabDelta`
 * （`HybridVocabRepo` 发请求时另加 `baseUpdatedAt`）。
 * 服务端代码不能 import `src/`，所以这里和客户端各写一份；
 * 改字段必须两边同步，契约测试 `src/core/vocab/delta.contract.test.ts` 会钉住。
 */
export const VOCAB_DELTA_FIELDS = [
  'upserts',
  'removes',
  'articleEntries',
  'removeArticleEntries',
  'sentenceTexts',
  'removeSentenceTexts',
  'tombstones',
  'removeTombstones',
] as const
