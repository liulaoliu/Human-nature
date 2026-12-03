import { describe, it, expect } from 'vitest'
import {
  addWritingRecord,
  buildImitationTaskPrompt,
  countWritesOnDay,
  historyPage,
  isGoldenWritingRecord,
  normalizeWritingRecord,
  buildWritingFeedbackPrompt,
  parseImitationTask,
  parseWritingFeedback,
  parseWritingFeedbackDetailed,
  writingRecordKey,
  writingRecordLabel,
  writingAttemptsFor,
  WRITING_HISTORY_PAGE,
  WRITING_HISTORY_WARN_AT,
  type ImitationTask,
  type WritingRecord,
} from './writing'

describe('buildImitationTaskPrompt', () => {
  it('含范句、rubric、必须用上的词、JSON schema', () => {
    const p = buildImitationTaskPrompt({
      model: 'The more we learn, the less we know.',
      structure: 'the more… the more…',
      mustUse: ['the more', 'the less'],
    })
    expect(p).toContain('The more we learn, the less we know.')
    expect(p).toContain('the more')
    expect(p).toContain('"rubric"')
  })
})

describe('parseImitationTask', () => {
  it('解析合法 JSON（含栅欄）', () => {
    const raw =
      '```json\n{"task":"写 3 句","model":"M","structure":"S","mustUse":["a","b"],"rubric":[{"dimension":"语法","weight":40,"description":"..."}]}\n```'
    const t = parseImitationTask(raw)
    expect(t).toMatchObject({ task: '写 3 句', model: 'M', mustUse: ['a', 'b'] })
    expect(t?.rubric[0]).toMatchObject({ dimension: '语法', weight: 40 })
  })
  it('缺 task/model → null', () => {
    expect(parseImitationTask(JSON.stringify({ task: 'x' }))).toBeNull()
    expect(parseImitationTask('not json')).toBeNull()
  })
  it('恢复稿次与目标问题；坏目标过滤，稿次不超过上限', () => {
    const t = parseImitationTask(
      JSON.stringify({
        task: '写 3 句',
        model: 'M',
        round: 99,
        revisionTargets: [
          {
            id: 't1',
            key: 'tense-choice',
            rule: 'tense-choice',
            original: 'I runned',
            suggestion: 'I ran',
            severity: 'must-fix',
          },
          { id: 't2', key: 'bad', rule: 'bad', original: 'x', suggestion: 'y', severity: 'must-fix' },
        ],
      }),
    )
    expect(t?.round).toBe(3)
    expect(t?.revisionTargets).toHaveLength(1)
    expect(t?.revisionTargets?.[0]).toMatchObject({ id: 't1', rule: 'tense-choice' })
  })
})

describe('buildWritingFeedbackPrompt', () => {
  const task: ImitationTask = {
    task: '写 3 句',
    model: 'M',
    mustUse: ['a'],
    rubric: [{ dimension: '语法准确', weight: 40 }],
  }
  it('含严格规则、评分标准、学生作答、JSON schema', () => {
    const p = buildWritingFeedbackPrompt(task, 'I go to school yesterday.')
    expect(p).toContain('不要客套')
    expect(p).toContain('语法准确（满分 40）')
    expect(p).toContain('I go to school yesterday.')
    expect(p).toContain('"polished"')
    expect(p).toContain('"version":2')
    expect(p).toContain('chunk-sense')
    expect(p).toContain('"recommendations"')
  })
  it('没有范句时只写「要求用上」，不留空的「范句：」', () => {
    const p = buildWritingFeedbackPrompt({ ...task, model: '' }, 'I run every day.')
    expect(p).toContain('（要求用上：a）')
    expect(p).not.toContain('范句：')
  })
  it('给可选语言点时，把 id 和 from=article 的约束写进提示词', () => {
    const p = buildWritingFeedbackPrompt(task, 'I go to school.', {
      availablePoints: [{ id: 'lp:s1:come-to-an-end', en: 'come to an end', zh: '结束', kind: 'chunk' }],
    })
    expect(p).toContain('lp:s1:come-to-an-end')
    expect(p).toContain('from=article')
  })
  it('第二稿带上一轮 issues，要求逐条检查改了没', () => {
    const p = buildWritingFeedbackPrompt(task, 'I went to school.', {
      previousIssues: [
        {
          original: 'go',
          suggestion: 'went',
          reason: '过去时间用过去式',
          rule: 'tense-choice',
          key: 'tense-choice',
        },
      ],
    })
    expect(p).toContain('上一稿批改指出过这些问题')
    expect(p).toContain('tense-choice/tense-choice')
    expect(p).toContain('已经改掉的不要再报')
  })
  it('段落任务要求段落评分；单句仿写不硬套', () => {
    const paragraph = buildWritingFeedbackPrompt(task, 'I like reading. It helps me relax.')
    expect(paragraph).toContain('段落评分')
    expect(paragraph).toContain('"paragraphRubric"')
    expect(paragraph).toContain('不要写进 issues')

    const sentence = buildWritingFeedbackPrompt(
      { ...task, task: '用这个结构写一句' },
      'I ran fast.',
    )
    expect(sentence).not.toContain('"paragraphRubric"')
  })
})

describe('parseWritingFeedback', () => {
  it('解析分数 + issues + polished', () => {
    const raw = JSON.stringify({
      version: 2,
      scores: [{ dimension: '语法准确', score: 30, max: 40, comment: '时态错' }],
      total: 30,
      max: 40,
      issues: [
        {
          original: 'go',
          suggestion: 'went',
          reason: '过去时间用过去式',
          rule: 'tense-choice',
          key: 'tense-choice',
          severity: 'must-fix',
        },
      ],
      recommendations: [
        {
          kind: 'chunk',
          point: 'go to school',
          zh: '上学',
          why: '这次时态错在 go，顺便把这个搭配练熟',
          priority: 2,
          from: 'error',
          issueKey: 'tense-choice',
        },
      ],
      polished: 'I went to school yesterday.',
      summary: '注意时态。',
    })
    const f = parseWritingFeedback(raw)
    expect(f?.version).toBe(2)
    expect(f?.total).toBe(30)
    expect(f?.issues[0]).toMatchObject({ original: 'go', suggestion: 'went', rule: 'tense-choice' })
    expect(f?.recommendations?.[0]).toMatchObject({ point: 'go to school', issueKey: 'tense-choice' })
    expect(f?.polished).toContain('went')
  })
  it('缺 rule/key 时用闭集补全，并计入 inferred', () => {
    const raw = JSON.stringify({
      issues: [{ original: 'bureacracy', suggestion: 'bureaucracy', reason: '拼写错误' }],
    })
    const parsed = parseWritingFeedbackDetailed(raw)
    expect(parsed?.feedback.issues[0]).toMatchObject({
      rule: 'word-spelling',
      key: 'spelling-bureaucracy',
      type: 'spelling',
    })
    expect(parsed?.dropped.inferred).toBeGreaterThan(0)
  })
  it('original 不在学生原文里 → 丢弃并计数', () => {
    const raw = JSON.stringify({
      issues: [
        { original: '编的原文', suggestion: 'x', rule: 'other', key: 'other', severity: 'must-fix' },
      ],
    })
    const parsed = parseWritingFeedbackDetailed(raw, { answer: 'I go to school.' })
    expect(parsed).toBeNull()
  })
  it('文章语言点 pointId 不在白名单 → 丢弃 recommendation', () => {
    const raw = JSON.stringify({
      scores: [{ dimension: '语法', score: 1, max: 2 }],
      issues: [],
      recommendations: [
        { kind: 'chunk', point: 'x', why: 'y', from: 'article', pointId: 'lp:missing' },
      ],
    })
    const parsed = parseWritingFeedbackDetailed(raw, { availablePointIds: new Set(['lp:ok']) })
    expect(parsed?.feedback.recommendations).toEqual([])
    expect(parsed?.dropped.recommendations).toBe(1)
  })
  it('解析段落评分；坏评分整块丢弃并计数', () => {
    const base = {
      scores: [{ dimension: '语法', score: 8, max: 10 }],
      issues: [],
    }
    const good = parseWritingFeedbackDetailed(
      JSON.stringify({
        ...base,
        paragraphRubric: {
          scores: {
            topicFocus: 2,
            support: 2,
            specificity: 1,
            organization: 2,
            closure: 1,
          },
          summary: '补一个具体例子',
        },
      }),
    )
    expect(good?.feedback.paragraphRubric).toMatchObject({
      priority: 'specificity',
      summary: '补一个具体例子',
    })
    expect(good?.dropped.paragraphRubric).toBe(0)

    const bad = parseWritingFeedbackDetailed(
      JSON.stringify({
        ...base,
        paragraphRubric: { scores: { topicFocus: 2, support: 4 } },
      }),
    )
    expect(bad?.feedback.paragraphRubric).toBeUndefined()
    expect(bad?.dropped.paragraphRubric).toBe(1)
  })
  it('没有 scores/issues → null；非法 JSON → null', () => {
    expect(parseWritingFeedback(JSON.stringify({ summary: 'x' }))).toBeNull()
    expect(parseWritingFeedback('nope')).toBeNull()
  })
})

describe('countWritesOnDay', () => {
  const rec = (at: string): WritingRecord => ({
    at,
    articleId: 'a',
    model: 'M',
    text: 'T',
    feedback: { scores: [], issues: [], total: 0, max: 0 },
  })
  it('只数逻辑日当天（04:00 结算）', () => {
    const list = [rec(new Date(2026, 9, 20, 9).toISOString()), rec(new Date(2026, 9, 20, 2).toISOString())]
    expect(countWritesOnDay(list, '2026-10-20')).toBe(1)
    expect(countWritesOnDay(list, '2026-10-19')).toBe(1)
  })
  it('坏时间戳忽略，不抛错', () => {
    expect(countWritesOnDay([rec('不是时间')], '2026-10-20')).toBe(0)
  })
})

describe('isGoldenWritingRecord', () => {
  const rec = (source?: WritingRecord['source']): WritingRecord => ({
    at: '2026-10-28T00:00:00.000Z',
    articleId: 'a',
    model: 'M',
    text: 'T',
    feedback: { scores: [], issues: [], total: 0, max: 0 },
    ...(source ? { source } : {}),
  })
  it('单句仿写 / 整课考试 / 错因订正都算金句课记录', () => {
    expect(isGoldenWritingRecord(rec('goldenSentence'))).toBe(true)
    expect(isGoldenWritingRecord(rec('goldenExam'))).toBe(true)
    expect(isGoldenWritingRecord(rec('goldenError'))).toBe(true)
    expect(isGoldenWritingRecord(rec())).toBe(false)
    expect(isGoldenWritingRecord(rec('writing'))).toBe(false)
  })
})

describe('writingRecordKey', () => {
  it('同一内容稳定；换句/换稿/换正文会变', () => {
    const base = {
      at: '2026-10-31T00:00:00.000Z',
      articleId: 'a',
      text: 'I go to school.',
      sentenceId: 's1',
      task: { task: 't', model: 'm', mustUse: [], rubric: [], round: 1 },
    }
    expect(writingRecordKey(base)).toBe(writingRecordKey({ ...base }))
    expect(writingRecordKey(base)).not.toBe(writingRecordKey({ ...base, text: 'I went to school.' }))
    expect(writingRecordKey(base)).not.toBe(writingRecordKey({ ...base, sentenceId: 's2' }))
    expect(writingRecordKey(base)).not.toBe(
      writingRecordKey({ ...base, task: { ...base.task, round: 2 } }),
    )
  })
})

describe('addWritingRecord', () => {
  const rec = (at: string): WritingRecord => ({
    at,
    articleId: 'a',
    model: 'M',
    text: 'T',
    feedback: { scores: [], issues: [], total: 0, max: 0 },
  })
  it('新记录插到最前', () => {
    expect(addWritingRecord([rec('1')], rec('2')).map((r) => r.at)).toEqual(['2', '1'])
  })
  it('默认不截断（真丢数据），只在超过提醒线时提示导出', () => {
    let list: WritingRecord[] = []
    for (let i = 0; i < 300; i++) list = addWritingRecord(list, rec(String(i)))
    expect(list).toHaveLength(300)
    for (let i = 300; i < WRITING_HISTORY_WARN_AT + 5; i++) list = addWritingRecord(list, rec(String(i)))
    // 超过提醒线也照收，不能悄悄把旧批改截掉
    expect(list).toHaveLength(WRITING_HISTORY_WARN_AT + 5)
  })

  it('超过上限截断', () => {
    let list: WritingRecord[] = []
    for (let i = 0; i < 5; i++) list = addWritingRecord(list, rec(String(i)), 3)
    expect(list).toHaveLength(3)
    expect(list.map((r) => r.at)).toEqual(['4', '3', '2'])
  })
})

describe('writingRecordLabel：一条记录叫什么', () => {
  it('普通仿写 / 整课考试 / 单句仿写 / 语言点造句各叫各的', () => {
    expect(writingRecordLabel({ source: 'writing', task: undefined })).toBe('仿写')
    expect(writingRecordLabel({ source: 'goldenExam', task: undefined })).toBe('整课考试')
    expect(writingRecordLabel({ source: 'goldenError', task: undefined })).toBe('错因订正')
    expect(writingRecordLabel({ source: 'goldenSentence', task: { task: 'x', model: 'm', mustUse: [], rubric: [] } })).toBe('单句仿写')
    expect(
      writingRecordLabel({
        source: 'goldenSentence',
        task: { task: 'x', model: 'm', mustUse: ['come with'], rubric: [], focus: 'come with' },
      }),
    ).toBe('语言点造句 · come with')
    expect(writingRecordLabel({ source: 'drillSentence', task: undefined })).toBe('拷打造句')
    expect(writingRecordLabel({ source: 'production', task: undefined })).toBe('奶牛工棚')
    expect(
      writingRecordLabel({
        source: 'production',
        task: { task: 'x', model: 'm', mustUse: ['follow up'], rubric: [], focus: 'follow up' },
      }),
    ).toBe('奶牛工棚 · follow up')
  })
  it('第二稿在名字里标出来（第 2 稿）', () => {
    expect(
      writingRecordLabel({
        source: 'goldenSentence',
        task: { task: 'x', model: 'm', mustUse: ['come with'], rubric: [], focus: 'come with', round: 2 },
      }),
    ).toBe('语言点造句 · come with（第 2 稿）')
    expect(writingRecordLabel({ source: 'goldenSentence', task: { task: 'x', model: 'm', mustUse: [], rubric: [], round: 2 } })).toBe(
      '单句仿写（第 2 稿）',
    )
  })

})

describe('normalizeWritingRecord：外部数据里的来源只认白名单', () => {
  const base: WritingRecord = {
    at: '2026-10-30T00:00:00.000Z',
    articleId: 'a1',
    model: 'M',
    text: 'T',
    feedback: { scores: [], issues: [], total: 0, max: 0 },
  }
  it('合法来源原样保留（金句课历史才会出现在 D老师小课堂）', () => {
    expect(normalizeWritingRecord({ ...base, source: 'goldenExam', examId: 'e1' }).source).toBe('goldenExam')
    expect(normalizeWritingRecord({ ...base, source: 'goldenSentence', sentenceId: 's1' }).sentenceId).toBe('s1')
    expect(normalizeWritingRecord({ ...base, source: 'goldenError', sentenceId: 's1' }).source).toBe('goldenError')
    expect(normalizeWritingRecord({ ...base, source: 'writing' }).source).toBe('writing')
    expect(normalizeWritingRecord({ ...base, source: 'production' }).source).toBe('production')
    expect(normalizeWritingRecord({ ...base, source: 'drillSentence' }).source).toBe('drillSentence')
  })

  it('坏来源当普通仿写；id 不是字符串就丢掉（和服务端 sqliteLearning 同一口径）', () => {
    const bad = normalizeWritingRecord({
      ...base,
      source: 'bogus' as WritingRecord['source'],
      sentenceId: 42 as unknown as string,
      examId: { x: 1 } as unknown as string,
    })
    expect(bad.source).toBeUndefined()
    expect(bad.sentenceId).toBeUndefined()
    expect(bad.examId).toBeUndefined()
  })

  it('历史里的坏段落评分清掉，不让脏 JSON 炸界面', () => {
    const bad = normalizeWritingRecord({
      ...base,
      feedback: {
        ...base.feedback,
        paragraphRubric: { scores: { topicFocus: 9 } } as never,
      },
    })
    expect(bad.feedback.paragraphRubric).toBeUndefined()
  })
})

describe('historyPage：学习历史只分页显示，不删记录', () => {
  it('默认一页 100 条，返回剩余条数和下一页上限', () => {
    const list = Array.from({ length: 250 }, (_, i) => i)
    const res = historyPage(list, WRITING_HISTORY_PAGE)
    expect(res.rows).toHaveLength(100)
    expect(res.rows[0]).toBe(0)
    expect(res.rest).toBe(150)
    expect(res.next).toBe(200)
  })

  it('点「显示更多」翻倍；到底了 rest = 0', () => {
    const list = Array.from({ length: 250 }, (_, i) => i)
    expect(historyPage(list, 200).rest).toBe(50)
    const done = historyPage(list, 300)
    expect(done.rows).toHaveLength(250)
    expect(done.rest).toBe(0)
  })

  it('空列表 / 坏入参不崩（shown 非数字按一页算，小于一页按一页算）', () => {
    expect(historyPage([], 200)).toEqual({ rows: [], rest: 0, next: 300 })
    expect(historyPage([1, 2, 3], Number.NaN).rows).toHaveLength(3)
    expect(historyPage([1, 2, 3], 0).rows).toHaveLength(3)
  })
})

describe('writingAttemptsFor：同一题的历史批改', () => {
  const r = (at: string, over: Record<string, unknown> = {}) => ({
    at,
    articleId: 'a1',
    sentenceId: 's1',
    model: 'M',
    text: 'T',
    feedback: { scores: [], issues: [], total: 0, max: 0 },
    ...over,
  })
  it('只取同篇同句同 focus，按时间正序（最后一条是最新）', () => {
    const list = [
      r('2026-10-29T02:00:00.000Z', { text: 'second', task: { task: 'x', model: 'M', mustUse: [], rubric: [], focus: 'come with' } }),
      r('2026-10-29T01:00:00.000Z', { text: 'first', task: { task: 'x', model: 'M', mustUse: [], rubric: [], focus: 'come with' } }),
      r('2026-10-29T03:00:00.000Z', { text: 'other focus', task: { task: 'x', model: 'M', mustUse: [], rubric: [], focus: 'served' } }),
      r('2026-10-29T04:00:00.000Z', { articleId: 'a2', text: 'other article' }),
      r('2026-10-29T05:00:00.000Z', { sentenceId: 's2', text: 'other sentence' }),
    ]
    expect(writingAttemptsFor(list, { articleId: 'a1', sentenceId: 's1', focus: 'come with' }).map((x) => x.text)).toEqual(['first', 'second'])
  })
  it('整课考试按 examId 取', () => {
    const list = [r('2026-10-29T01:00:00.000Z', { examId: 'e1' }), r('2026-10-29T02:00:00.000Z', { examId: 'e2' })]
    expect(writingAttemptsFor(list, { articleId: 'a1', examId: 'e1' })).toHaveLength(1)
  })
})
