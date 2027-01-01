// H: unit tests for the headless reading pipeline (run: node --test new/ai-pipeline/pipeline.test.mjs)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_ROUND_SENTENCE_LIMIT,
  DEFAULT_BATCH,
  MERGED_CHUNK,
  MAX_AUTO_WORDS,
  roundSentenceLimit,
  isHeadingOnly,
  autoPickRange,
  buildAutoVocabPrompt,
  extractAutoVocabTable,
  pickNextQueueEntry,
  parseAdvanceBlocks,
  saveModeOfLine,
  tallySaveModes,
} from './pure.mjs'

test('roundSentenceLimit: default, override, invalid', () => {
  assert.equal(roundSentenceLimit({}), DEFAULT_ROUND_SENTENCE_LIMIT)
  assert.equal(DEFAULT_ROUND_SENTENCE_LIMIT, 120)
  assert.equal(roundSentenceLimit({ ROUND_SENTENCE_LIMIT: '60' }), 60)
  assert.equal(roundSentenceLimit({ ROUND_SENTENCE_LIMIT: '0' }), DEFAULT_ROUND_SENTENCE_LIMIT)
  assert.equal(roundSentenceLimit({ ROUND_SENTENCE_LIMIT: 'abc' }), DEFAULT_ROUND_SENTENCE_LIMIT)
  assert.equal(roundSentenceLimit({ ROUND_SENTENCE_LIMIT: '-5' }), DEFAULT_ROUND_SENTENCE_LIMIT)
})

test('tuning constants', () => {
  assert.equal(MERGED_CHUNK, 48)
  assert.equal(MAX_AUTO_WORDS, 30)
  assert.equal(DEFAULT_BATCH, 4)
})

test('isHeadingOnly: section-heading lists are heading-only', () => {
  const headings = [
    { text: '§ 1.' }, { text: 'The Common Man in Ancient Times.' },
    { text: '§ 2.' }, { text: 'The Earliest Slaves.' },
    { text: '§ 3.' }, { text: 'The first “Independent” Persons.' },
    { text: '§ 4.' }, { text: 'Social Classes Three Thousand Years Ago.' },
    { text: '§ 5.' }, { text: 'Classes Hardening into Castes.' },
    { text: '§ 6.' }, { text: 'Caste in India.' },
    { text: '§ 7.' }, { text: 'The System of the Mandarins.' },
    { text: '§ 8.' }, { text: 'A Summary of Five Thousand Years.' },
  ]
  assert.equal(isHeadingOnly(headings), true)
  assert.equal(autoPickRange(true), '8-12')
})

test('isHeadingOnly: prose with inline § references is NOT heading-only', () => {
  const prose = [
    { text: '§ 1.' },
    { text: 'A third great group of causes influencing climate are to be found in the forces within the world itself.' },
    { text: 'Throughout the long history of the earth there has been a continuous wearing down of the hills and mountains by frost and rain.' },
    { text: 'The reverse process, a process of crumpling and upheaval, has also been in progress, but less regularly.' },
    { text: 'The forces of upheaval have been spasmodic; the forces of wearing down continuous.' },
    { text: 'For long ages there has been comparatively little volcanic upheaval, and then have come periods in which vast mountain chains have been thrust up.' },
    { text: 'Such a time was the opening stage of the Cainozoic period, in which the Alps, the Himalayas, and the Andes were all thrust up from the sea-level.' },
    { text: '§ 2.' },
    { text: 'Now, a time of high mountains and deep seas would mean a larger dry land surface for the world, and a more restricted sea surface.' },
    { text: 'High mountains precipitate moisture from the atmosphere and hold it out of circulation as snow and glaciers, while smaller oceans mean a lesser area for surface evaporation.' },
    { text: 'Other things being equal, lowland stages of the world’s history would be ages of more general atmospheric moisture than periods of relatively greater height of the mountains.' },
    { text: 'But even small increases in the amount of moisture in the air have a powerful influence upon the transmission of radiant heat through that air.' },
  ]
  assert.equal(isHeadingOnly(prose), false)
  assert.equal(autoPickRange(false), '20-30')
})

test('isHeadingOnly: empty / tiny lists', () => {
  assert.equal(isHeadingOnly([]), false)
  assert.equal(isHeadingOnly([{ text: 'A.' }, { text: 'B.' }]), true)
})

test('buildAutoVocabPrompt embeds range and full text', () => {
  const normal = buildAutoVocabPrompt({ headingOnly: false, fullText: 'Hello world.' })
  assert.match(normal, /pick 20-30 English words/)
  assert.match(normal, /ARTICLE:\nHello world\.$/)
  const heading = buildAutoVocabPrompt({ headingOnly: true, fullText: '§ 1. X.' })
  assert.match(heading, /pick 8-12 English words/)
  assert.doesNotMatch(heading, /20-30/)
})

test('extractAutoVocabTable: caps lines, normalises column 1, returns word list', () => {
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const name = (i) => 'word' + letters[i % 26] + letters[Math.floor(i / 26) % 26];
  const raw = Array.from({ length: 35 }, (_, i) => `${name(i)} | /x/ | n. | 义 | ctx — 境 | ex — 例 | def`).join('\n')
  const { table, words, lines } = extractAutoVocabTable(raw, { normWord: (w) => w.toLowerCase() })
  assert.equal(lines, MAX_AUTO_WORDS)
  assert.equal(table.split('\n').length, MAX_AUTO_WORDS)
  assert.equal(words.split('\n').length, MAX_AUTO_WORDS)
  assert.match(table.split('\n')[0], /^wordaa \|\s+\/x\//)
})

test('extractAutoVocabTable: ignores non-word first columns and junk lines', () => {
  const raw = [
    '1. mitigate | /ˈmɪtɪɡeɪt/ | v. | 减轻 | to mitigate the damage — 减轻损害 | The new law mitigated the crisis. — 新法律缓和了危机。 | to make less harmful',
    'no pipe here',
    '--- | --- | --- | --- | --- | --- | ---',
    '  exacerbate | /ɪɡˈzæsəbeɪt/ | v. | 加剧 | to exacerbate the crisis — 加剧危机 | It exacerbated the problem. — 它加剧了问题。 | make worse',
  ].join('\n')
  const { table, words, lines } = extractAutoVocabTable(raw, { normWord: (w) => w.toLowerCase() })
  assert.equal(lines, 3)
  assert.deepEqual(words.split('\n'), ['mitigate', 'exacerbate'])
  assert.match(table.split('\n')[1], /^--- \|/)
})

test('parseAdvanceBlocks: splits multi-article blocks and marks crash-truncated tails', () => {
  const out = [
    '@@ADVANCE_BEGIN 7',
    'JOBS round=1 total=2',
    'PENDING round=1 total=2 pending=2',
    'ADVANCE waiting',
    '@@ADVANCE_END 7 waiting',
    '@@ADVANCE_BEGIN 8',
    'APPLIED round=1 ok=2 fail=0 save=delta translated=10',
    'DONE',
    'ADVANCE done',
    '@@ADVANCE_END 8 done',
    '@@ADVANCE_BEGIN 9',
    'PENDING round=1',
    '',
  ].join('\n')
  const blocks = parseAdvanceBlocks(out)
  assert.equal(blocks.length, 3)
  assert.equal(blocks[0].idx, 7)
  assert.equal(blocks[0].outcome, 'waiting')
  assert.equal(blocks[0].complete, true)
  assert.ok(blocks[0].lines.some((l) => l.startsWith('PENDING')))
  assert.equal(blocks[1].idx, 8)
  assert.equal(blocks[1].outcome, 'done')
  assert.equal(blocks[2].idx, 9)
  assert.equal(blocks[2].complete, false)
  assert.equal(blocks[2].outcome, null)
  assert.deepEqual(parseAdvanceBlocks('JOBS round=1\nPENDING round=1'), [])
})

test('saveModeOfLine/tallySaveModes: detects PUT fallbacks across APPLIED and dict lines', () => {
  const lines = [
    'APPLIED round=1 ok=5 fail=0 save=delta translated=20 lemmaFix=0',
    '  done book-001: picked=10 fresh=2 committed=2 filled=1 tatoeba=1 pairs=0 conf=1 items=12 save=put (321ms)',
    'APPLIED round=2 ok=1 fail=0 save=none translated=21 lemmaFix=0',
    '[dict] 007 picked=1 fresh=0 committed=0 save=put',
    'PENDING round=3 total=1 pending=1',
    'save=delta-not-a-mode',
  ]
  assert.equal(saveModeOfLine(lines[0]), 'delta')
  assert.equal(saveModeOfLine(lines[1]), 'put')
  assert.equal(saveModeOfLine(lines[5]), null)
  const stats = tallySaveModes(lines, { delta: 1, put: 0, none: 0 })
  assert.deepEqual(stats, { delta: 2, put: 2, none: 1 })
})

test('pickNextQueueEntry: next unfinished after current, skip completed/missing/current', () => {
  const entries = [
    { no: 1, key: 'book-one', status: '处理中' },
    { no: 2, key: null, status: '待导入' },
    { no: 3, key: 'book-three', status: '已完成' },
    { no: 4, key: 'book-four', status: '文件缺失' },
    { no: 5, key: 'book-five', status: '待导入' },
  ]
  assert.equal(pickNextQueueEntry(entries, 'book-one').no, 2)
  assert.equal(pickNextQueueEntry(entries, 'book-five').no, 1)
  assert.equal(pickNextQueueEntry(entries, '').no, 1)
  assert.equal(pickNextQueueEntry([{ no: 1, key: 'a', status: '已完成' }], 'a'), null)
  assert.equal(pickNextQueueEntry([], 'a'), null)
})
