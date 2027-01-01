#!/usr/bin/env node
// 导出「便携阅读包」：把 AI 生成的内容（翻译 / 语言点 / 金句课 / 听力 / 相关生词）
// 从 stutter 的 DB 里抽出来，写成与 DB 无关的独立 JSON 文件，键用文本内容哈希。
// 用法：node new/ai-pipeline/export-pack.mjs [book-key ...] [--out new/reading-packs]
// 不传 book-key 时导出已完成的全部书。不修改任何 DB / src。
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const API = process.env.APP_API || 'http://127.0.0.1:5173/api/store';
const argv = process.argv.slice(2);
let outDir = 'new/reading-packs';
const booksArg = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--out') { outDir = argv[++i]; continue; }
  booksArg.push(argv[i]);
}

const sha1 = (s) => createHash('sha1').update(s, 'utf8').digest('hex');
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
// 对齐用归一化：Unicode NFC、弯引号/破折号转 ASCII、空白折叠
export function normText(t) {
  return String(t ?? '')
    .normalize('NFC')
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
export const sentenceKey = (text) => 'sha1:' + sha1(normText(text));
export const articleKey = (title, sentences) =>
  'sha1:' + sha1(normText(title) + '|' + normText(sentences?.[0]?.text ?? ''));

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
async function getJson(url) {
  for (let a = 0; a < 4; a++) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
      if (r.status === 404) return null;
    } catch {}
    sleep(500);
  }
  throw new Error('GET failed: ' + url);
}

const readJsonFile = (p) => JSON.parse(readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));

function listDoneBooks() {
  const dir = join(ROOT, 'new', 'reading-progress');
  const out = [];
  for (const f of readdirSafe(dir)) {
    if (!f.endsWith('.json') || f === 'book-queue.json') continue;
    const m = readJsonFile(join(dir, f));
    if (!m || !Array.isArray(m.manifest)) continue;
    const book = f.slice(0, -5);
    const allDone = m.manifest.every((a) => {
      const sp = join(ROOT, 'new', 'ai-pipeline', 'state', book, String(a.index).padStart(3, '0') + '.json');
      if (!existsSync(sp)) return false;
      try { return !!readJsonFile(sp).stages?.done; } catch { return false; }
    });
    if (allDone) out.push(book);
  }
  return out;
}
function readdirSafe(d) {
  try { return requireReaddir(d); } catch { return []; }
}
import { readdirSync } from 'node:fs';
function requireReaddir(d) { return readdirSync(d); }

async function exportBook(book, libRaw) {
  const mp = join(ROOT, 'new', 'reading-progress', book + '.json');
  if (!existsSync(mp)) throw new Error('no manifest for ' + book);
  const m = readJsonFile(mp);
  let fileHash = null;
  const file = String(m.file || '').replace(/^I:\\Examples\\Stutterer\\/, '');
  const abs = existsSync(file) ? file : join(ROOT, file);
  try { fileHash = 'sha256:' + sha256(readFileSync(abs)); } catch {}

  const articles = [];
  let included = 0, skipped = 0;
  for (const ent of m.manifest || []) {
    const id = ent.id || `saved:book:${book}:${String(ent.index).padStart(3, '0')}`;
    const res = await getJson(`${API}/articles/${encodeURIComponent(id)}`);
    const doc = res?.value;
    if (!doc || !Array.isArray(doc.sentences)) { skipped++; continue; }
    const stPath = join(ROOT, 'new', 'ai-pipeline', 'state', book, String(ent.index).padStart(3, '0') + '.json');
    let st = null;
    try { st = existsSync(stPath) ? readJsonFile(stPath) : null; } catch {}
    const hasAI = doc.sentences.some((s) => s.translation || (Array.isArray(s.languages) && s.languages.length) || s.grammarNote || (s.vocab && s.vocab.length)) || doc.golden || st?.stages?.listenQuiz;
    if (!hasAI) { skipped++; continue; }
    included++;
    const sents = doc.sentences.map((s) => {
      const langs = Array.isArray(s.languages) ? s.languages : [];
      const aiLang = langs.find((l) => l && l.source === 'ai') || langs[0] || null;
      const out = {
        key: sentenceKey(s.text),
        text: s.text,
        translation: s.translation ?? '',
      };
      if (aiLang) {
        out.language = {
          structure: aiLang.structure ?? '',
          grammar: aiLang.grammar ?? '',
          idioms: aiLang.idioms ?? [],
          phrases: aiLang.phrases ?? [],
          usage: aiLang.usage ?? [],
          source: aiLang.source ?? 'ai',
          at: aiLang.at ?? null,
        };
      }
      if (s.grammarNote) out.grammarNote = s.grammarNote;
      if (s.vocab?.length) out.vocab = s.vocab;
      return out;
    });
    const art = {
      key: articleKey(doc.title ?? ent.title, doc.sentences),
      ordinal: ent.index,
      title: doc.title ?? ent.title ?? '',
      sentenceCount: sents.length,
      sentences: sents,
    };
    if (doc.golden) art.golden = doc.golden;
    if (st?.stages?.listenQuiz) art.listening = st.stages.listenQuiz;
    // 仅用于回溯到 stutter DB 的提示，跨应用对齐不要用它们
    art.legacyIds = { articleId: doc.id, book: book };
    articles.push(art);
  }

  // 本书相关的生词表
  const lib = libRaw;
  const bookIds = new Set((m.manifest || []).map((e) => e.id || `saved:book:${book}:${String(e.index).padStart(3, '0')}`));
  const entries = Array.isArray(lib?.articleEntries) ? lib.articleEntries.filter((e) => bookIds.has(e.articleId)) : [];
  const lemmas = new Set(entries.map((e) => e.lemma).filter(Boolean));
  const items = Array.isArray(lib?.items)
    ? lib.items.filter((it) => lemmas.has(it.lemma ?? it.word) || lemmas.has(String(it.word || '').toLowerCase()))
    : [];

  const pack = {
    format: 'dteacher-reading-pack',
    version: 1,
    generatedAt: new Date().toISOString(),
    generator: 'new/ai-pipeline/export-pack.mjs',
    book: {
      key: book,
      title: m.title || book,
      sourceFile: m.file || null,
      sourceSha256: fileHash,
      epubImportedAt: m.importedAt || null,
    },
    stats: { articlesInPack: included, articlesSkippedNoAI: skipped, sentences: articles.reduce((n, a) => n + a.sentenceCount, 0), vocabEntries: entries.length },
    articles,
    vocabulary: { entries, items },
  };
  mkdirSync(join(ROOT, outDir), { recursive: true });
  const outPath = join(ROOT, outDir, book + '.pack.json');
  writeFileSync(outPath, JSON.stringify(pack, null, 1), 'utf8');
  console.log(`[pack] ${book}: articles=${included} skipped(no AI)=${skipped} sentences=${pack.stats.sentences} vocabEntries=${entries.length} → ${outPath}`);
  return pack;
}

const vr = await getJson(`${API}/vocab`);
const raw = vr?.value;
const libRaw = typeof raw === 'string' ? JSON.parse(raw) : raw;
const books = booksArg.length ? booksArg : listDoneBooks();
if (!books.length) { console.log('没有找到已完成的书'); process.exit(0); }
for (const b of books) {
  try { await exportBook(b, libRaw); } catch (e) { console.error(`[pack] ${b} FAILED: ${e?.message || e}`); process.exitCode = 1; }
}
