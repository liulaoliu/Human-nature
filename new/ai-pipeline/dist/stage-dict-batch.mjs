var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/core/entryKind.ts
function isSingleEnglishWord(text) {
  const w = (text ?? "").trim();
  if (!w || CJK.test(w)) return false;
  return /^[A-Za-z][A-Za-z'’\-]*$/.test(w);
}
function kindOf(item) {
  const kind = item?.kind ?? "word";
  if (kind === "word") return "word";
  return isSingleEnglishWord(item?.word) ? "word" : kind;
}
function isWordEntry(item) {
  return kindOf(item) === "word";
}
var CJK;
var init_entryKind = __esm({
  "src/core/entryKind.ts"() {
    "use strict";
    CJK = /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/;
  }
});

// src/core/vocab/word.ts
function normalizeWord(raw) {
  return raw.normalize("NFKC").replace(/[\u2018\u2019\u02bc\u2032]/g, "'").replace(/[\u2010-\u2015\u2212]/g, "-").replace(/[^A-Za-z'\- ]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
}
function lemmaOf(raw) {
  const w = normalizeWord(raw);
  if (!w) return "";
  if (w.includes(" ")) return w;
  if (IRREGULAR[w]) return IRREGULAR[w];
  let s = w.replace(/'s$/, "");
  if (s.length <= 2) return s;
  if (/(s|x|z|ch|sh)es$/.test(s)) s = s.slice(0, -2);
  else if (/ies$/.test(s) && s.length > 4) s = s.slice(0, -3) + "y";
  else if (/[^s]s$/.test(s) && !/(us|ss|is|os)$/.test(s)) s = s.slice(0, -1);
  if (/ing$/.test(s) && s.length > 4) {
    let base = s.slice(0, -3);
    if (/([bcdgklmnprtvz])\1$/.test(base)) base = base.slice(0, -1);
    else if (/[^aeiou][aeiou][^aeiouwxy]$/.test(base)) base += "e";
    s = base;
  } else if (/ed$/.test(s) && s.length > 3) {
    let base = s.slice(0, -2);
    if (/([bcdgklmnprtvz])\1$/.test(base)) base = base.slice(0, -1);
    else if (/[^aeiou][aeiou][^aeiouwxy]$/.test(base)) base += "e";
    s = base;
  }
  return s;
}
function normalizePos(pos) {
  const p = (pos ?? "").trim();
  if (!p) return "";
  const key = p.toLowerCase().replace(/\.+$/, "").trim();
  return POS_ABBR[key] ?? p;
}
function cleanGloss(s) {
  return (s ?? "").replace(/\\+/g, " ").replace(/\s+/g, " ").replace(/^[\s;,.，、]+/, "").replace(/[\s;,，、]+$/, "").trim();
}
var IRREGULAR, POS_ABBR;
var init_word = __esm({
  "src/core/vocab/word.ts"() {
    "use strict";
    IRREGULAR = {
      am: "be",
      is: "be",
      are: "be",
      was: "be",
      were: "be",
      been: "be",
      being: "be",
      has: "have",
      had: "have",
      having: "have",
      does: "do",
      did: "do",
      done: "do",
      doing: "do",
      goes: "go",
      went: "go",
      gone: "go",
      ran: "run",
      runs: "run",
      children: "child",
      men: "man",
      women: "woman",
      people: "person",
      mice: "mouse",
      feet: "foot",
      teeth: "tooth",
      geese: "goose",
      better: "good",
      best: "good",
      worse: "bad",
      worst: "bad",
      made: "make",
      took: "take",
      gave: "give",
      came: "come",
      became: "become",
      saw: "see",
      knew: "know",
      said: "say",
      found: "find",
      told: "tell",
      thought: "think",
      got: "get",
      wrote: "write",
      drove: "drive",
      using: "use",
      uses: "use",
      used: "use"
    };
    POS_ABBR = {
      noun: "n.",
      verb: "v.",
      adjective: "adj.",
      adverb: "adv.",
      preposition: "prep.",
      conjunction: "conj.",
      pronoun: "pron.",
      numeral: "num.",
      article: "art.",
      interjection: "interj."
    };
  }
});

// src/core/vocabConfusables.ts
function cleanConfusableWord(raw, baseWord) {
  let word = raw.replace(/^[\-*•\d.、\s]+/, "").trim();
  if (!word) return null;
  if (CJK2.test(word)) {
    const tokens = word.match(ENGLISH_TOKEN);
    word = tokens?.[tokens.length - 1] ?? "";
    if (word && normalizeWord(word) === normalizeWord(baseWord)) return null;
  }
  word = word.trim();
  if (!word || word.length > MAX_CONFUSABLE_WORD_LENGTH) return null;
  return word;
}
function sanitizeConfusables(baseWord, list, opts = {}) {
  if (!list?.length) return list;
  const baseLemma = opts.dropSameLemma ? lemmaOf(baseWord) : "";
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  let changed = false;
  for (const c of list) {
    const word = cleanConfusableWord(c.word, baseWord);
    if (!word || baseLemma && lemmaOf(word) === baseLemma) {
      changed = true;
      continue;
    }
    const key = word.toLowerCase();
    if (seen.has(key)) {
      changed = true;
      continue;
    }
    seen.add(key);
    const meaning = cleanGloss(c.meaning) || void 0;
    if (word !== c.word || c.meaning !== void 0 && meaning !== c.meaning) changed = true;
    out.push(meaning ? { word, meaning } : { word });
  }
  if (!out.length) return void 0;
  return changed ? out : list;
}
var VOCAB_CONFUSABLE_SOURCES, SOURCES, MAX_CONFUSABLE_WORD_LENGTH, CJK2, ENGLISH_TOKEN;
var init_vocabConfusables = __esm({
  "src/core/vocabConfusables.ts"() {
    "use strict";
    init_word();
    VOCAB_CONFUSABLE_SOURCES = ["ai", "dict"];
    SOURCES = new Set(VOCAB_CONFUSABLE_SOURCES);
    MAX_CONFUSABLE_WORD_LENGTH = 32;
    CJK2 = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
    ENGLISH_TOKEN = /[A-Za-z][A-Za-z'’\-]*/g;
  }
});

// src/core/vocab/merge.ts
function sourceHasText(s) {
  return !!s && (!!s.sentenceText?.trim() || !!s.sentenceId);
}
function betterSource(a, b) {
  return sourceHasText(a) ? a : b;
}
function upsertContext(list, ctx, cap = 20) {
  const cur = list ?? [];
  if (!ctx.fileName && !ctx.sentenceText) return cur;
  const key = (c) => `${c.fileName ?? c.articleId}|${c.sentenceId ?? c.sentenceText}`;
  const k = key(ctx);
  const i = cur.findIndex((c) => key(c) === k);
  if (i >= 0) {
    const prev = cur[i];
    const next = {
      ...prev,
      ...ctx,
      meaning: ctx.meaning ?? prev.meaning,
      at: prev.at || ctx.at
    };
    if (next.meaning === prev.meaning && next.sentenceText === prev.sentenceText) return cur;
    return cur.map((c, j) => j === i ? next : c);
  }
  return [...cur, ctx].slice(-cap);
}
function contextFromSource(source, at, meaning) {
  return {
    articleId: source.articleId,
    fileName: source.fileName,
    sentenceId: source.sentenceId,
    sentenceText: source.sentenceText,
    meaning,
    at
  };
}
function mergeExamples(a, b) {
  const out = [...a];
  for (const e of b) {
    const key = (x) => x.sentenceId ?? `${x.text}`;
    if (!out.some((x) => key(x) === key(e))) out.push(e);
  }
  return out;
}
function mergeUnique(a, b) {
  const out = [...a];
  for (const x of b) if (!out.includes(x)) out.push(x);
  return out;
}
function mergeOptionalList(a, b) {
  if (a === void 0 && b === void 0) return void 0;
  return mergeUnique(a ?? [], b ?? []);
}
function indexRowsByMatch(rows) {
  const firstByLemma = /* @__PURE__ */ new Map();
  const firstByWord = /* @__PURE__ */ new Map();
  rows.forEach((row, index) => {
    const lemma = lemmaOf(row.word);
    if (!firstByLemma.has(lemma)) firstByLemma.set(lemma, { row, index });
    const word = normalizeWord(row.word);
    if (!firstByWord.has(word)) firstByWord.set(word, { row, index });
  });
  return (item) => {
    const byLemma = firstByLemma.get(item.lemma);
    const byWord = firstByWord.get(normalizeWord(item.word));
    if (!byLemma) return byWord?.row;
    if (!byWord) return byLemma.row;
    return byLemma.index <= byWord.index ? byLemma.row : byWord.row;
  };
}
function applyExamples(library, rows, now = /* @__PURE__ */ new Date(), origin = "ai") {
  if (!rows.length) return library;
  const iso = now.toISOString();
  let changed = false;
  const findRow = indexRowsByMatch(rows);
  const items = library.items.map((it) => {
    const row = findRow(it);
    if (!row) return it;
    const next = [...it.examples];
    let touched = false;
    for (const inc of row.examples) {
      const text = inc.text.trim();
      if (!text) continue;
      const i = next.findIndex((x) => x.text.trim() === text);
      if (i >= 0) {
        const cur = next[i];
        const claim = origin === "ai" && cur.origin !== "ai";
        const fillTr = !cur.translation && !!inc.translation;
        if (claim || fillTr) {
          next[i] = { ...cur, origin: claim ? "ai" : cur.origin, translation: fillTr ? inc.translation : cur.translation };
          touched = true;
        }
      } else {
        next.push({ text, translation: inc.translation, origin });
        touched = true;
      }
    }
    if (!touched) return it;
    const capped = next.length > MAX_EXAMPLES ? next.slice(0, MAX_EXAMPLES) : next;
    const same = capped.length === it.examples.length && capped.every(
      (x, i) => x.text === it.examples[i].text && x.origin === it.examples[i].origin && x.translation === it.examples[i].translation
    );
    if (same) return it;
    changed = true;
    return { ...it, examples: capped, updatedAt: iso };
  });
  return changed ? { ...library, items } : library;
}
function ownExamples(item) {
  const src = (item.source?.sentenceText ?? "").trim();
  return item.examples.filter((e) => e.text?.trim() && e.text.trim() !== src);
}
function hasOwnExamples(item) {
  return ownExamples(item).length > 0;
}
function pickOfflineExamples(item, candidates, target = TARGET_OFFLINE_EXAMPLES) {
  const have = new Set(item.examples.map((e) => e.text.trim()));
  const offline = item.examples.filter((e) => e.origin === "tatoeba").length;
  const room = MAX_EXAMPLES - item.examples.length;
  const want = Math.min(Math.max(0, target - offline), Math.max(0, room));
  if (want <= 0) return [];
  return candidates.filter((c) => c.text.trim() && !have.has(c.text.trim())).slice(0, want);
}
function mergeConfusables(a, b) {
  const out = [...a ?? []];
  for (const c of b ?? []) {
    if (!out.some((x) => x.word.toLowerCase() === c.word.toLowerCase())) out.push(c);
  }
  return out.length ? out : void 0;
}
function mergeConfusableSource(a, b, merged) {
  if (!merged?.length) return void 0;
  const aHas = !!a.confusables?.length;
  const bHas = !!b.confusables?.length;
  if (aHas && !bHas) return a.confusablesSource;
  if (bHas && !aHas) return b.confusablesSource;
  return a.confusablesSource && a.confusablesSource === b.confusablesSource ? a.confusablesSource : void 0;
}
function mergeItem(a, b) {
  const rank = { unqueried: 0, queried: 1, edited: 2, mastered: 3 };
  const stronger = rank[a.status] >= rank[b.status] ? a : b;
  const confusables = mergeConfusables(a.confusables, b.confusables);
  const fieldSources = {};
  const pick = (key) => {
    const av = a[key];
    const bv = b[key];
    const aHas = !!av?.trim();
    const bHas = !!bv?.trim();
    if (aHas) {
      if (a.fieldSources?.[key]) fieldSources[key] = a.fieldSources[key];
      return av;
    }
    if (bHas) {
      if (b.fieldSources?.[key]) fieldSources[key] = b.fieldSources[key];
      return bv;
    }
    return av ?? bv;
  };
  return {
    ...a,
    phonetic: pick("phonetic") ?? null,
    partOfSpeech: pick("partOfSpeech") ?? null,
    meaning: pick("meaning") ?? null,
    definition: pick("definition"),
    fieldSources: Object.keys(fieldSources).length ? fieldSources : void 0,
    usage: mergeUnique(a.usage, b.usage),
    phrases: mergeOptionalList(a.phrases, b.phrases),
    idioms: mergeOptionalList(a.idioms, b.idioms),
    grammarMarks: mergeOptionalList(a.grammarMarks, b.grammarMarks),
    examples: mergeExamples(a.examples, b.examples),
    tags: [.../* @__PURE__ */ new Set([...a.tags, ...b.tags])],
    confusables,
    confusablesSource: mergeConfusableSource(a, b, confusables),
    contexts: (a.contexts ?? []).concat(b.contexts ?? []).reduce((acc, c) => upsertContext(acc, c), []),
    priorityUntil: [a.priorityUntil, b.priorityUntil].filter(Boolean).sort().pop() ?? null,
    note: a.note || b.note,
    source: a.source ?? b.source,
    status: stronger.status,
    reviewState: stronger.reviewState,
    createdAt: a.createdAt < b.createdAt ? a.createdAt : b.createdAt,
    updatedAt: a.updatedAt > b.updatedAt ? a.updatedAt : b.updatedAt
  };
}
function dedupeLibrary(library) {
  const byLemma = /* @__PURE__ */ new Map();
  for (const it of library.items) {
    const prev = byLemma.get(it.lemma);
    byLemma.set(it.lemma, prev ? mergeItem(prev, it) : it);
  }
  return { ...library, items: [...byLemma.values()] };
}
var MAX_EXAMPLES, TARGET_OFFLINE_EXAMPLES;
var init_merge = __esm({
  "src/core/vocab/merge.ts"() {
    "use strict";
    init_vocabConfusables();
    init_word();
    MAX_EXAMPLES = 6;
    TARGET_OFFLINE_EXAMPLES = 3;
  }
});

// src/types/document.ts
function defaultReviewState() {
  return { ease: 2.5, due: null, interval: 0, repetitions: 0 };
}
var init_document = __esm({
  "src/types/document.ts"() {
    "use strict";
  }
});

// src/core/vocab/tombstones.ts
var init_tombstones = __esm({
  "src/core/vocab/tombstones.ts"() {
    "use strict";
  }
});

// src/core/articleVocab.ts
function articleEntries(library) {
  return library.articleEntries ?? [];
}
function articleEntryViews(library, articleId, includeLang = false) {
  return articleEntryViewsFrom(library.items, articleEntries(library), [articleId], { includeLang });
}
function articleEntryViewsFrom(items, entries, articleIds, opts = {}) {
  const wanted = new Set(articleIds);
  const byLemma = new Map(items.map((it) => [it.lemma, it]));
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const entry of entries) {
    if (!wanted.has(entry.articleId) || seen.has(entry.lemma)) continue;
    const item = byLemma.get(entry.lemma);
    if (!item) continue;
    if (!opts.includeMastered && item.status === "mastered") continue;
    if (!opts.includeLang && kindOf(item) !== "word") continue;
    seen.add(entry.lemma);
    out.push({ entry, item });
  }
  return out;
}
function addArticleEntry(library, input, now = /* @__PURE__ */ new Date()) {
  const articleId = input.articleId.trim();
  const lemma = input.lemma.trim();
  if (!articleId || !lemma) return library;
  const item = library.items.find((it) => it.lemma === lemma);
  if (!item || item.status === "mastered") return library;
  const list = articleEntries(library);
  const idx = list.findIndex((e) => e.articleId === articleId && e.lemma === lemma);
  if (idx >= 0) {
    const prev = list[idx];
    const next = {
      ...prev,
      // 旧条目没有 via 时，后来的动作可以补上；已有来源不覆盖（保留第一次收录方式）
      via: prev.via ?? input.via,
      sentenceId: prev.sentenceId ?? input.sentenceId ?? null,
      sentenceText: prev.sentenceText || input.sentenceText || "",
      meaning: prev.meaning || input.meaning || null,
      meaningSource: prev.meaningSource ?? input.meaningSource
    };
    if (next.via === prev.via && next.sentenceId === prev.sentenceId && next.sentenceText === prev.sentenceText && next.meaning === prev.meaning && next.meaningSource === prev.meaningSource) {
      return library;
    }
    return { ...library, articleEntries: list.map((e, i) => i === idx ? next : e) };
  }
  const entry = {
    articleId,
    lemma,
    origin: input.origin,
    via: input.via,
    addedAt: now.toISOString(),
    sentenceId: input.sentenceId ?? null,
    sentenceText: input.sentenceText ?? "",
    meaning: input.meaning ?? null,
    meaningSource: input.meaning ? input.meaningSource ?? "manual" : void 0
  };
  return { ...library, articleEntries: [...list, entry] };
}
var init_articleVocab = __esm({
  "src/core/articleVocab.ts"() {
    "use strict";
    init_entryKind();
    init_tombstones();
  }
});

// src/core/vocabFields.ts
var VOCAB_FIELDS, VOCAB_FIELD_SOURCES, FIELDS, SOURCES2;
var init_vocabFields = __esm({
  "src/core/vocabFields.ts"() {
    "use strict";
    VOCAB_FIELDS = ["phonetic", "partOfSpeech", "meaning", "definition"];
    VOCAB_FIELD_SOURCES = ["ai", "dict", "manual"];
    FIELDS = new Set(VOCAB_FIELDS);
    SOURCES2 = new Set(VOCAB_FIELD_SOURCES);
  }
});

// src/core/vocab/sense.ts
function posClassOf(pos) {
  const raw = String(pos ?? "").trim().toLowerCase().replace(/\.+$/, "");
  if (!raw) return "";
  if (CLASS[raw]) return CLASS[raw];
  for (const part of raw.split(/[/、,，]/)) {
    const key = part.trim().replace(/\.+$/, "");
    if (CLASS[key]) return CLASS[key];
  }
  return raw;
}
function posFromGloss(meaning) {
  const m = /^([a-z]{1,6})\.\s*\S/i.exec(String(meaning ?? "").trim());
  if (!m) return null;
  const cls = CLASS[m[1].toLowerCase()];
  if (!cls) return null;
  return cls === "adj" ? "adj." : `${cls}.`;
}
function isWordCard(item) {
  if (item.kind) return false;
  return !String(item.word ?? "").trim().includes(" ");
}
function reconcileSense(item) {
  if (!isWordCard(item)) return item;
  if (item.fieldSources?.partOfSpeech === "manual") return item;
  const fromGloss = posFromGloss(item.meaning);
  if (!fromGloss) return item;
  if (item.partOfSpeech && posClassOf(item.partOfSpeech) === posClassOf(fromGloss)) return item;
  return {
    ...item,
    partOfSpeech: fromGloss,
    fieldSources: {
      ...item.fieldSources,
      // 释义是 AI 给的，说明这个标记出自 AI 那行答案；否则只能是词典行
      partOfSpeech: item.fieldSources?.meaning === "ai" ? "ai" : "dict"
    }
  };
}
var CLASS;
var init_sense = __esm({
  "src/core/vocab/sense.ts"() {
    "use strict";
    CLASS = {
      n: "n",
      noun: "n",
      v: "v",
      vt: "v",
      vi: "v",
      verb: "v",
      a: "adj",
      adj: "adj",
      adjective: "adj",
      ad: "adv",
      adv: "adv",
      adverb: "adv",
      prep: "prep",
      preposition: "prep",
      conj: "conj",
      conjunction: "conj",
      pron: "pron",
      pronoun: "pron",
      num: "num",
      numeral: "num",
      art: "art",
      article: "art",
      interj: "interj",
      interjection: "interj"
    };
  }
});

// src/core/vocab/analysis.ts
function replaceItem(library, item) {
  return {
    ...library,
    items: library.items.map((it) => it.id === item.id ? item : it)
  };
}
function collectToArticle(library, input, item, iso) {
  if (input.kind && input.kind !== "word") return library;
  if (/\s/.test(input.word.trim())) return library;
  const articleId = input.fileName?.trim() || input.articleId?.trim() || "";
  if (!articleId) return library;
  return addArticleEntry(
    library,
    {
      articleId,
      lemma: item.lemma,
      origin: input.origin ?? "manual",
      via: input.via,
      sentenceId: input.sentenceId ?? null,
      sentenceText: input.sentenceText ?? "",
      meaning: input.meaning?.trim() || null,
      meaningSource: input.meaning?.trim() ? "manual" : void 0
    },
    new Date(iso)
  );
}
function markWord(library, input, now = /* @__PURE__ */ new Date()) {
  const lemma = lemmaOf(input.word);
  if (!lemma) throw new Error("markWord: \u7A7A\u7684\u5355\u8BCD");
  const iso = now.toISOString();
  const example = {
    text: input.sentenceText ?? input.word,
    articleId: input.articleId,
    fileName: input.fileName ?? void 0,
    sentenceId: input.sentenceId ?? void 0,
    origin: "article"
  };
  const source = {
    articleId: input.articleId,
    fileName: input.fileName ?? null,
    sentenceId: input.sentenceId ?? null,
    sentenceText: input.sentenceText ?? ""
  };
  const existing = library.items.find((it) => it.lemma === lemma);
  const given = input.meaning?.trim() || null;
  const kind = input.kind && input.kind !== "word" ? input.kind : void 0;
  if (existing) {
    const meaning = existing.meaning ?? given;
    const fieldSources = !existing.meaning && given ? { ...existing.fieldSources, meaning: "manual" } : existing.fieldSources;
    const upgradeToWord = !kind && isSingleEnglishWord(existing.word);
    const merged = {
      ...existing,
      kind: upgradeToWord ? void 0 : existing.kind ?? kind,
      langPointId: upgradeToWord ? void 0 : existing.langPointId,
      examples: mergeExamples(existing.examples, [example]),
      source: betterSource(existing.source, source),
      contexts: upsertContext(existing.contexts, contextFromSource(source, iso, given ?? void 0)),
      meaning,
      fieldSources,
      updatedAt: iso
    };
    return {
      library: collectToArticle(replaceItem(library, merged), input, merged, iso),
      item: merged,
      created: false
    };
  }
  const item = {
    id: `vocab:${lemma}`,
    word: input.word.trim(),
    lemma,
    kind,
    phonetic: null,
    partOfSpeech: null,
    meaning: given,
    fieldSources: given ? { meaning: "manual" } : void 0,
    usage: [],
    examples: [example],
    source,
    // 词组/习语/用法笔记是语言点里直接带释义收过来的，没有「待查」这一步
    status: given || kind ? "queried" : "unqueried",
    note: "",
    tags: [],
    contexts: [contextFromSource(source, iso, given ?? void 0)],
    reviewState: defaultReviewState(),
    createdAt: iso,
    updatedAt: iso
  };
  return {
    library: collectToArticle({ ...library, items: [...library.items, item] }, input, item, iso),
    item,
    created: true
  };
}
function applyConfusables(library, results, source, now = /* @__PURE__ */ new Date()) {
  if (!results.length) return library;
  const iso = now.toISOString();
  const byLemma = /* @__PURE__ */ new Map();
  for (const r of results) {
    const lemma = lemmaOf(r.word);
    const cleaned = sanitizeConfusables(r.word, r.confusables, { dropSameLemma: source === "ai" });
    if (lemma && cleaned?.length) byLemma.set(lemma, cleaned);
  }
  return {
    ...library,
    items: library.items.map((it) => {
      const c = byLemma.get(it.lemma);
      return c ? { ...it, confusables: c, confusablesSource: source, updatedAt: iso } : it;
    })
  };
}
function applyLemmaMap(library, pairs, now = /* @__PURE__ */ new Date()) {
  if (!pairs.length) return library;
  const iso = now.toISOString();
  const map = /* @__PURE__ */ new Map();
  for (const p of pairs) {
    const f = normalizeWord(p.from);
    const to = p.to.trim();
    if (f && to) map.set(f, to);
  }
  return {
    ...library,
    items: library.items.map((it) => {
      const to = map.get(normalizeWord(it.word)) ?? map.get(it.lemma);
      if (!to) return it;
      const lemma = lemmaOf(to);
      return { ...it, word: to, lemma, id: `vocab:${lemma}`, updatedAt: iso };
    })
  };
}
var init_analysis = __esm({
  "src/core/vocab/analysis.ts"() {
    "use strict";
    init_document();
    init_articleVocab();
    init_entryKind();
    init_vocabFields();
    init_sense();
    init_word();
    init_vocabConfusables();
    init_merge();
  }
});

// src/core/activity.ts
var init_activity = __esm({
  "src/core/activity.ts"() {
    "use strict";
  }
});

// src/core/vocab/library.ts
var init_library = __esm({
  "src/core/vocab/library.ts"() {
    "use strict";
    init_document();
    init_activity();
    init_articleVocab();
    init_vocabFields();
    init_word();
    init_tombstones();
  }
});

// src/core/vocab/review.ts
var init_review = __esm({
  "src/core/vocab/review.ts"() {
    "use strict";
    init_library();
    init_word();
  }
});

// src/core/vocab/studyView.ts
var init_studyView = __esm({
  "src/core/vocab/studyView.ts"() {
    "use strict";
    init_review();
  }
});

// src/core/vocab/extra.ts
var init_extra = __esm({
  "src/core/vocab/extra.ts"() {
    "use strict";
  }
});

// src/core/textKey.ts
var init_textKey = __esm({
  "src/core/textKey.ts"() {
    "use strict";
  }
});

// src/core/vocab/spelling.ts
var init_spelling = __esm({
  "src/core/vocab/spelling.ts"() {
    "use strict";
    init_textKey();
    init_review();
  }
});

// src/core/vocab/meaningOptions.ts
var init_meaningOptions = __esm({
  "src/core/vocab/meaningOptions.ts"() {
    "use strict";
    init_word();
  }
});

// src/core/vocab/learnStep.ts
var init_learnStep = __esm({
  "src/core/vocab/learnStep.ts"() {
    "use strict";
  }
});

// src/core/vocab/reviewStep.ts
var init_reviewStep = __esm({
  "src/core/vocab/reviewStep.ts"() {
    "use strict";
  }
});

// src/core/vocab/progress.ts
var init_progress = __esm({
  "src/core/vocab/progress.ts"() {
    "use strict";
  }
});

// src/core/vocab/drill.ts
var init_drill = __esm({
  "src/core/vocab/drill.ts"() {
    "use strict";
  }
});

// src/core/vocab.ts
var init_vocab = __esm({
  "src/core/vocab.ts"() {
    "use strict";
    init_word();
    init_merge();
    init_analysis();
    init_library();
    init_review();
    init_studyView();
    init_extra();
    init_spelling();
    init_meaningOptions();
    init_learnStep();
    init_reviewStep();
    init_progress();
    init_drill();
    init_sense();
  }
});

// src/core/ecdict.ts
function unesc(s) {
  return s.replace(/\\n/g, "\n").replace(/\\t/g, "	").replace(/\\\\/g, "\\");
}
function parseEcdict(wordsTsv, formsTsv, nearTsv = "") {
  const entries = /* @__PURE__ */ new Map();
  for (const line of wordsTsv.split("\n")) {
    if (!line) continue;
    const c = line.split("	");
    if (c.length < 2 || c[0] === "word") continue;
    const word = c[0];
    entries.set(word.toLowerCase(), {
      word,
      phonetic: unesc(c[1] ?? ""),
      pos: unesc(c[2] ?? ""),
      en: unesc(c[3] ?? ""),
      zh: unesc(c[4] ?? ""),
      tag: unesc(c[5] ?? ""),
      collins: Number(c[6] || 0),
      oxford: Number(c[7] || 0),
      bnc: Number(c[8] || 0),
      frq: Number(c[9] || 0)
    });
  }
  const forms = /* @__PURE__ */ new Map();
  for (const line of formsTsv.split("\n")) {
    if (!line) continue;
    const i = line.indexOf("	");
    if (i <= 0) continue;
    forms.set(line.slice(0, i), line.slice(i + 1));
  }
  const near = /* @__PURE__ */ new Map();
  for (const line of nearTsv.split("\n")) {
    if (!line) continue;
    const i = line.indexOf("	");
    if (i <= 0) continue;
    near.set(
      line.slice(0, i),
      line.slice(i + 1).split(",").filter(Boolean)
    );
  }
  return { entries, forms, near };
}
function resolveWord(dict2, word) {
  const lower = word.trim().toLowerCase();
  if (!lower) return null;
  const lemma = dict2.forms.get(lower) ?? lower;
  const entry = dict2.entries.get(lemma) ?? dict2.entries.get(lower);
  if (!entry) return null;
  return { lemma, entry };
}
function dictLemmaOf(dict2, word) {
  const lower = word.trim().toLowerCase();
  if (!lower) return null;
  const lemma = dict2.forms.get(lower);
  if (lemma) return lemma;
  return dict2.entries.has(lower) ? lower : null;
}
function isDictWord(item) {
  if (kindOf(item) !== "word") return false;
  const w = normalizeWord(item.word);
  return !!w && !w.includes(" ");
}
function dictLemmaPairs(dict2, items, opts = {}) {
  const out = [];
  for (const it of items) {
    if (opts.skipLocked && (it.status === "edited" || it.status === "mastered")) continue;
    if (!isDictWord(it)) continue;
    const to = dictLemmaOf(dict2, it.word);
    if (!to || normalizeWord(it.word) === to) continue;
    out.push({ from: it.word, to });
  }
  return out;
}
function dictConfusables(dict2, word, n = 3) {
  const lemma = dictLemmaOf(dict2, word) ?? word.trim().toLowerCase();
  const cands = dict2.near.get(lemma) ?? [];
  const out = [];
  for (const c of cands) {
    const e = dict2.entries.get(c);
    if (!e) continue;
    out.push({ word: e.word, meaning: firstLine(e.zh) || void 0 });
    if (out.length >= n) break;
  }
  return out;
}
function levelVerdict(dict2, word, level) {
  const hit = resolveWord(dict2, word);
  if (!hit) return "unknown";
  const e = hit.entry;
  const tags = e.tag.split(/\s+/).filter(Boolean);
  if (WITHIN[level].some((t) => tags.includes(t))) return "within";
  if (!tags.length) {
    const ranks = [e.bnc, e.frq].filter((n) => n > 0);
    if (ranks.length && Math.min(...ranks) <= CORE_FREQ_RANK) return "within";
  }
  const common = tags.length > 0 || e.collins >= 1 || e.oxford === 1 || e.frq > 0 || e.bnc > 0;
  return common ? "above" : "rare";
}
function isAboveLevel(dict2, word, level) {
  return levelVerdict(dict2, word, level) === "above";
}
function firstLine(s) {
  for (const line of s.split(/\\n|\n/)) {
    const t = line.trim();
    if (t) return t;
  }
  return "";
}
function posClass(pos) {
  const p = normalizePos(pos);
  if (!p) return "";
  const hit = LINE_POS.find(([re]) => re.test(p + " "));
  return hit ? hit[1] : "";
}
function glossForPos(zh, pos) {
  const cls = posClass(pos);
  if (!cls) return firstLine(zh);
  for (const line of zh.split(/\\n|\n/)) {
    const t = line.trim();
    if (!t) continue;
    const hit = LINE_POS.find(([re]) => re.test(t));
    if (hit && hit[1] === cls) return t;
  }
  return firstLine(zh);
}
function guessCompoundPos(word) {
  const w = String(word ?? "").trim();
  if (!w.includes("-")) return null;
  const last = w.split("-").filter(Boolean).pop() ?? "";
  if (last.length < 3 || !/^[a-z]+$/i.test(last)) return null;
  for (const [re, pos] of COMPOUND_SUFFIX) if (re.test(last)) return pos;
  return null;
}
function isSentenceStart(text, index) {
  let i = index - 1;
  while (i >= 0 && /\s/.test(text[i])) i--;
  if (i < 0) return true;
  return /[.!?…。！？"'“”‘’)\]】）]/.test(text[i]);
}
function pickAboveLevelWords(dict2, text, level, max = 40) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const m of text.matchAll(WORD_RE)) {
    const surface = m[0];
    const lower = surface.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    if (/^[A-Z]{2,}$/.test(surface)) continue;
    if (/^[A-Z]/.test(surface) && !isSentenceStart(text, m.index)) continue;
    const hit = resolveWord(dict2, surface);
    if (!hit) continue;
    if (hit.lemma.length < 3) continue;
    if (!isAboveLevel(dict2, surface, level)) continue;
    if (out.includes(hit.lemma)) continue;
    out.push(hit.lemma);
    if (out.length >= max) break;
  }
  return out;
}
var WITHIN, CORE_FREQ_RANK, LINE_POS, COMPOUND_SUFFIX, WORD_RE;
var init_ecdict = __esm({
  "src/core/ecdict.ts"() {
    "use strict";
    init_entryKind();
    init_vocab();
    WITHIN = {
      cet4: ["zk", "gk", "cet4"],
      cet6: ["zk", "gk", "cet4", "cet6"],
      kaoyan: ["zk", "gk", "cet4", "cet6", "ky"],
      ielts: ["zk", "gk", "cet4", "cet6", "ielts"],
      ielts65: ["zk", "gk", "cet4", "cet6", "ielts", "toefl"]
    };
    CORE_FREQ_RANK = 5e3;
    LINE_POS = [
      [/^(n|noun)\.?\s/i, "n"],
      [/^(v|vt|vi|verb|t)\.?\s/i, "v"],
      [/^(a|adj|s|satellite)\.?\s/i, "adj"],
      [/^(ad|adv|adverb)\.?\s/i, "adv"],
      [/^(prep|preposition)\.?\s/i, "prep"]
    ];
    COMPOUND_SUFFIX = [
      [/(?:ed|ing)$/i, "adj."],
      [/(?:less|ful|ous|ive|able|ible|ant|ent|al)$/i, "adj."],
      [/(?:like|free|made|blind|proof|wide|odd|worthy)$/i, "adj."],
      [/ly$/i, "adv."]
    ];
    WORD_RE = /[A-Za-z][A-Za-z'-]*/g;
  }
});

// src/core/mwld.ts
function parseMwld(tsv) {
  const m = /* @__PURE__ */ new Map();
  for (const line of tsv.split("\n")) {
    if (!line) continue;
    const c = line.split("	");
    if (c.length < 2) continue;
    m.set(c[0].toLowerCase(), { word: c[0], phonetic: c[1] ?? "", pos: c[2] ?? "", en: c[3] ?? "" });
  }
  return m;
}
function mwldLookup(m, word, forms) {
  const lower = word.trim().toLowerCase();
  if (!lower) return null;
  const direct = m.get(lower);
  if (direct) return direct;
  const lemma = forms?.get(lower);
  if (lemma) return m.get(lemma) ?? null;
  return null;
}
var init_mwld = __esm({
  "src/core/mwld.ts"() {
    "use strict";
  }
});

// src/adapters/dictionary.ts
var dictionary_exports = {};
__export(dictionary_exports, {
  dictionary: () => dictionary,
  dictionaryReady: () => dictionaryReady,
  loadDictionary: () => loadDictionary,
  mwldDict: () => mwldDict,
  mwldLookupWord: () => mwldLookupWord,
  setDictionary: () => setDictionary
});
function dictionary() {
  return dict;
}
function dictionaryReady() {
  return !!dict;
}
function mwldDict() {
  return mwld;
}
function mwldLookupWord(word) {
  return mwld ? mwldLookup(mwld, word, dict?.forms) : null;
}
function setDictionary(d) {
  dict = d;
}
async function loadDictionary(base = "") {
  if (dict) return true;
  if (loading) return loading;
  loading = (async () => {
    try {
      const [w, f, n, m] = await Promise.all([
        fetch(`${base}/ecdict.tsv`).then((r) => r.ok ? r.text() : ""),
        fetch(`${base}/ecdict-forms.tsv`).then((r) => r.ok ? r.text() : ""),
        fetch(`${base}/ecdict-near.tsv`).then((r) => r.ok ? r.text() : ""),
        fetch(`${base}/mwld.tsv`).then((r) => r.ok ? r.text() : "")
      ]);
      if (!w) return false;
      dict = parseEcdict(w, f, n);
      mwld = m ? parseMwld(m) : null;
      return true;
    } catch {
      return false;
    } finally {
      loading = null;
    }
  })();
  return loading;
}
var dict, mwld, loading;
var init_dictionary = __esm({
  "src/adapters/dictionary.ts"() {
    "use strict";
    init_ecdict();
    init_mwld();
    dict = null;
    mwld = null;
    loading = null;
  }
});

// new/ai-pipeline/stage-dict-batch.ts
import path3 from "node:path";
import { existsSync as existsSync2, readdirSync, readFileSync } from "node:fs";

// new/ai-pipeline/lib.ts
import { readFile, writeFile, mkdir, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

// src/core/vocab/sentenceTexts.ts
function sentenceTextKey(ref) {
  if (!ref) return "";
  const sentenceId = String(ref.sentenceId ?? "").trim();
  if (!sentenceId) return "";
  const article = String(ref.articleId || ref.fileName || "").trim();
  return `${article}\0${sentenceId}`;
}
function textOf(ref) {
  return typeof ref?.sentenceText === "string" ? ref.sentenceText : "";
}
function isEmptyText(text) {
  return !text.trim();
}
function addText(texts, conflicts, key, text) {
  if (!key || isEmptyText(text)) return;
  const prev = texts.get(key);
  if (prev !== void 0 && prev !== text) {
    conflicts.add(key);
    return;
  }
  texts.set(key, text);
}
function addRef(texts, conflicts, ref) {
  addText(texts, conflicts, sentenceTextKey(ref), textOf(ref));
}
function* librarySentenceRefs(library) {
  for (const item of library.items) {
    yield item.source;
    for (const ctx of item.contexts ?? []) yield ctx;
  }
  for (const entry of library.articleEntries ?? []) yield entry;
}
function* referencedKeyList(library) {
  for (const ref of librarySentenceRefs(library)) {
    const key = sentenceTextKey(ref);
    if (key) yield key;
  }
}
function createTable() {
  return { texts: /* @__PURE__ */ new Map(), conflicts: /* @__PURE__ */ new Set() };
}
function addSharedEntry(table, key, text) {
  if (!key || typeof text !== "string") return;
  addText(table.texts, table.conflicts, key, text);
}
function addRefToTable(table, ref) {
  addRef(table.texts, table.conflicts, ref);
}
function dropConflicts(table) {
  for (const key of table.conflicts) table.texts.delete(key);
}
function pruneUnreferenced(table, referenced) {
  for (const key of [...table.texts.keys()]) {
    if (!referenced.has(key)) table.texts.delete(key);
  }
}
function compactItem(item, table) {
  const source = stripRef(item.source, table.texts, table.conflicts);
  const contexts = item.contexts?.map((ctx) => stripRef(ctx, table.texts, table.conflicts));
  if (source === item.source && contexts === item.contexts) return item;
  return { ...item, source, contexts };
}
function compactEntry(entry, table) {
  return stripRef(
    entry,
    table.texts,
    table.conflicts
  );
}
function assembleCompact(library, items, articleEntries2, texts) {
  return {
    ...library,
    items,
    ...articleEntries2 ? { articleEntries: articleEntries2 } : {},
    sentenceTexts: Object.fromEntries(texts)
  };
}
function collect(library) {
  const table = createTable();
  for (const [key, text] of Object.entries(library.sentenceTexts ?? {})) {
    addSharedEntry(table, key, text);
  }
  for (const ref of librarySentenceRefs(library)) addRefToTable(table, ref);
  dropConflicts(table);
  return table;
}
function referencedKeys(library) {
  const keys = /* @__PURE__ */ new Set();
  for (const key of referencedKeyList(library)) keys.add(key);
  return keys;
}
function stripRef(ref, texts, conflicts) {
  const key = sentenceTextKey(ref);
  if (!ref || !key || conflicts.has(key) || !texts.has(key)) return ref;
  if (isEmptyText(textOf(ref))) return ref;
  return { ...ref, sentenceText: "" };
}
function withoutUnusedTexts(library) {
  if (!library.sentenceTexts || Object.keys(library.sentenceTexts).length === 0) return library;
  const next = { ...library };
  delete next.sentenceTexts;
  return next;
}
function compactSentenceTexts(library) {
  const table = collect(library);
  pruneUnreferenced(table, referencedKeys(library));
  if (!table.texts.size) return withoutUnusedTexts(library) ?? library;
  const items = library.items.map((item) => compactItem(item, table));
  const articleEntries2 = library.articleEntries?.map((entry) => compactEntry(entry, table));
  return assembleCompact(library, items, articleEntries2, table.texts);
}
function hydrateSentenceTexts(library) {
  const map = library.sentenceTexts;
  if (!map || !Object.keys(map).length) return library;
  let changed = false;
  const fill = (ref) => {
    if (!ref) return ref;
    if (!isEmptyText(textOf(ref))) return ref;
    const text = map[sentenceTextKey(ref)];
    if (!text) return ref;
    changed = true;
    return { ...ref, sentenceText: text };
  };
  const items = library.items.map((item) => {
    const source = fill(item.source);
    const contexts = item.contexts?.map((ctx) => fill(ctx));
    if (source === item.source && contexts === item.contexts) return item;
    return { ...item, source, contexts };
  });
  const articleEntries2 = library.articleEntries?.map(
    (entry) => fill(entry)
  );
  if (articleEntries2 && articleEntries2.some((e, i) => e !== library.articleEntries?.[i])) changed = true;
  if (!changed) return library;
  return { ...library, items, ...articleEntries2 ? { articleEntries: articleEntries2 } : {} };
}

// src/core/vocab/delta.ts
var KNOWN_TOP_KEYS = /* @__PURE__ */ new Set([
  "schemaVersion",
  "items",
  "articleEntries",
  "sentenceTexts",
  "tombstones"
]);
function own(lib, key) {
  return Object.prototype.hasOwnProperty.call(lib, key) && lib[key] !== void 0;
}
function sameJsonSlow(a, b) {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}
function isPlainObject(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
function jsonKeysOf(value) {
  return Object.keys(value).filter((key) => {
    const v = value[key];
    return v !== void 0 && typeof v !== "function" && typeof v !== "symbol";
  });
}
function jsonEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (a === null || b === null) return false;
  const ta = typeof a;
  const tb = typeof b;
  if (ta === "string" || ta === "boolean") return a === b;
  if (ta === "number" && tb === "number" && Number.isFinite(a) && Number.isFinite(b)) return a === b;
  if (ta !== "object" || tb !== "object") return sameJsonSlow(a, b);
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!(i in a) || !(i in b)) return sameJsonSlow(a, b);
      const va = a[i];
      const vb = b[i];
      if (va === void 0 || vb === void 0) return sameJsonSlow(a, b);
      if (!jsonEqual(va, vb)) return false;
    }
    return true;
  }
  if (!isPlainObject(a) || !isPlainObject(b)) return sameJsonSlow(a, b);
  if (typeof a.toJSON === "function" || typeof b.toJSON === "function") return sameJsonSlow(a, b);
  const ak = jsonKeysOf(a);
  const bk = jsonKeysOf(b);
  if (ak.length !== bk.length) return false;
  for (const key of ak) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
    if (!jsonEqual(a[key], b[key])) return false;
  }
  return true;
}
function sameJson(a, b) {
  if (Object.is(a, b)) return true;
  try {
    return jsonEqual(a, b);
  } catch {
    return false;
  }
}
function hasUnknownTopKeys(lib) {
  for (const key of Object.keys(lib)) {
    if (!KNOWN_TOP_KEYS.has(key)) return true;
  }
  return false;
}
function itemIdOf(item) {
  const id = item?.id;
  return typeof id === "string" && id ? id : null;
}
function entryKeyOf(entry) {
  const articleId = entry?.articleId;
  const lemma = entry?.lemma;
  return typeof articleId === "string" && articleId && typeof lemma === "string" && lemma ? `${articleId}\0${lemma}` : null;
}
function tombKeyOf(tomb) {
  const key = tomb?.key;
  return typeof key === "string" && key ? key : null;
}
function diffOrdered(prev, next, keyOf, changedKeys) {
  const prevKeys = /* @__PURE__ */ new Map();
  const prevOrder = [];
  for (const item of prev) {
    const key = keyOf(item);
    if (!key || prevKeys.has(key)) return null;
    prevKeys.set(key, item);
    prevOrder.push(key);
  }
  const nextKeys = /* @__PURE__ */ new Set();
  const nextOrder = [];
  for (const item of next) {
    const key = keyOf(item);
    if (!key || nextKeys.has(key)) return null;
    nextKeys.add(key);
    nextOrder.push(key);
  }
  const expected = [];
  for (const key of prevOrder) if (nextKeys.has(key)) expected.push(key);
  for (const key of nextOrder) if (!prevKeys.has(key)) expected.push(key);
  if (expected.length !== nextOrder.length || expected.some((key, i) => key !== nextOrder[i])) {
    return null;
  }
  const removes = [];
  for (const key of prevOrder) if (!nextKeys.has(key)) removes.push(key);
  const upserts = [];
  for (const item of next) {
    const key = keyOf(item);
    const before = prevKeys.get(key);
    if (before === void 0) upserts.push(item);
    else if (changedKeys && !changedKeys.has(key)) continue;
    else if (before !== item && !sameJson(before, item)) upserts.push(item);
  }
  return { upserts, removes };
}
function diffVocabLibraries(prev, next, hints) {
  if (hasUnknownTopKeys(prev) || hasUnknownTopKeys(next)) return null;
  if (!sameJson(prev.schemaVersion, next.schemaVersion)) return null;
  const optionalKeys = ["articleEntries", "sentenceTexts", "tombstones"];
  for (const key of optionalKeys) {
    if (own(prev, key) !== own(next, key)) return null;
  }
  const itemDiff = diffOrdered(prev.items, next.items, itemIdOf, hints?.changedItemIds);
  if (!itemDiff) return null;
  if (prev.items.some((it) => itemIdOf(it) === null) || next.items.some((it) => itemIdOf(it) === null)) {
    return null;
  }
  const delta = {
    upserts: itemDiff.upserts,
    removes: itemDiff.removes
  };
  if (own(next, "articleEntries")) {
    if (!Array.isArray(prev.articleEntries) || !Array.isArray(next.articleEntries)) return null;
    const entryDiff = diffOrdered(
      prev.articleEntries,
      next.articleEntries,
      entryKeyOf,
      hints?.changedEntryKeys
    );
    if (!entryDiff) return null;
    const entryByKey = /* @__PURE__ */ new Map();
    for (const entry of prev.articleEntries) {
      const key = entryKeyOf(entry);
      if (key) entryByKey.set(key, entry);
    }
    if (entryDiff.upserts.length) delta.articleEntries = entryDiff.upserts;
    if (entryDiff.removes.length) {
      delta.removeArticleEntries = entryDiff.removes.map((key) => {
        const entry = entryByKey.get(key);
        return { articleId: entry?.articleId ?? "", lemma: entry?.lemma ?? "" };
      });
    }
  }
  if (own(next, "sentenceTexts")) {
    const p = prev.sentenceTexts;
    const n = next.sentenceTexts;
    if (!p || !n || typeof p !== "object" || Array.isArray(p) || typeof n !== "object" || Array.isArray(n)) {
      return null;
    }
    const upserts = {};
    const removes = [];
    for (const [key, value] of Object.entries(p)) {
      if (typeof value !== "string") return null;
      if (!Object.prototype.hasOwnProperty.call(n, key)) removes.push(key);
    }
    for (const [key, value] of Object.entries(n)) {
      if (typeof value !== "string") return null;
      if (!Object.prototype.hasOwnProperty.call(p, key) || p[key] !== value) upserts[key] = value;
    }
    if (Object.keys(upserts).length) delta.sentenceTexts = upserts;
    if (removes.length) delta.removeSentenceTexts = removes;
  }
  if (own(next, "tombstones")) {
    if (!Array.isArray(prev.tombstones) || !Array.isArray(next.tombstones)) return null;
    const tombDiff = diffOrdered(
      prev.tombstones,
      next.tombstones,
      tombKeyOf,
      hints?.changedTombstoneKeys
    );
    if (!tombDiff) return null;
    if (tombDiff.upserts.length) delta.tombstones = tombDiff.upserts;
    if (tombDiff.removes.length) delta.removeTombstones = tombDiff.removes;
  }
  return delta;
}
function countVocabDeltaChanges(delta) {
  return delta.upserts.length + delta.removes.length + (delta.articleEntries?.length ?? 0) + (delta.removeArticleEntries?.length ?? 0) + Object.keys(delta.sentenceTexts ?? {}).length + (delta.removeSentenceTexts?.length ?? 0) + (delta.tombstones?.length ?? 0) + (delta.removeTombstones?.length ?? 0);
}

// new/ai-pipeline/lib.ts
var ROOT = process.cwd();
var API = process.env.APP_API || "http://127.0.0.1:5173/api/store";
var PIPE_DIR = path.join(ROOT, "new", "ai-pipeline");
var STATE_DIR = path.join(PIPE_DIR, "state");
var WORK_DIR = path.join(PIPE_DIR, "work");
var BACKUP_DIR = path.join(PIPE_DIR, "backup");
var realFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith("/")) {
    const file = path.join(ROOT, "public", decodeURIComponent(url.split("?")[0]));
    try {
      const buf = await readFile(file);
      return new Response(buf, { status: 200 });
    } catch {
      return new Response("", { status: 404 });
    }
  }
  return realFetch(input, init);
};
var memStore = /* @__PURE__ */ new Map();
globalThis.localStorage = {
  getItem: (k) => memStore.has(k) ? memStore.get(k) : null,
  setItem: (k, v) => {
    memStore.set(k, String(v));
  },
  removeItem: (k) => {
    memStore.delete(k);
  },
  clear: () => {
    memStore.clear();
  },
  key: (i) => [...memStore.keys()][i] ?? null,
  get length() {
    return memStore.size;
  }
};
async function ensureDir(dir) {
  await mkdir(dir, { recursive: true });
}
async function readJson(file) {
  const text = await readFile(file, "utf8");
  return JSON.parse(text.replace(/^\uFEFF/, ""));
}
async function writeJson(file, data) {
  await ensureDir(path.dirname(file));
  await writeFile(file, JSON.stringify(data, null, 1), "utf8");
}
async function http(url, init) {
  const res = await realFetch(url, init);
  const text = await res.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  return { status: res.status, ok: res.ok, body, text };
}
var libraryCache = null;
async function loadLibrary() {
  if (libraryCache) {
    const meta = await http(`${API}/vocab/meta`);
    if (meta.ok && String(meta.body?.updatedAt ?? "") === libraryCache.base) return libraryCache;
  }
  const r = await http(`${API}/vocab`);
  if (!r.ok) throw new Error(`GET /vocab failed ${r.status} ${r.text.slice(0, 200)}`);
  const raw = r.body?.value;
  if (!raw) throw new Error("GET /vocab: empty value");
  const compact = typeof raw === "string" ? JSON.parse(raw) : raw;
  const lib = hydrateSentenceTexts(compact);
  libraryCache = { lib, compact, base: String(r.body?.updatedAt ?? "") };
  return libraryCache;
}
async function putVocabCompact(compact, base) {
  const body = JSON.stringify(compact);
  const r = await http(`${API}/vocab`, {
    method: "PUT",
    headers: { "content-type": "application/json", "X-Vocab-Base": base },
    body
  });
  if (r.status === 409) throw new Error(`PUT /vocab 409 conflict (base=${base}); re-read and retry`);
  if (!r.ok) throw new Error(`PUT /vocab failed ${r.status} ${r.text.slice(0, 300)}`);
  return String(r.body?.updatedAt ?? "");
}
function isConflictError(e) {
  return e instanceof Error && /409 conflict/.test(e.message);
}
function canonicalizeForDelta(prev, next) {
  const keyOfItem = (x) => typeof x?.id === "string" && x.id ? x.id : null;
  const keyOfEntry = (x) => typeof x?.articleId === "string" && x.articleId && typeof x?.lemma === "string" && x.lemma ? x.articleId + "\0" + x.lemma : null;
  const keyOfTomb = (x) => typeof x?.key === "string" && x.key ? x.key : null;
  const reorder = (pa, nb, keyOf) => {
    if (!Array.isArray(nb)) return nb;
    const prevPos = /* @__PURE__ */ new Map();
    if (Array.isArray(pa)) {
      pa.forEach((x, i) => {
        const k = keyOf(x);
        if (k && !prevPos.has(k)) prevPos.set(k, i);
      });
    }
    const seen = /* @__PURE__ */ new Set();
    const kept = [];
    const fresh = [];
    for (const x of nb) {
      const k = keyOf(x);
      if (k) {
        if (seen.has(k)) continue;
        seen.add(k);
      }
      if (k && prevPos.has(k)) kept.push(x);
      else fresh.push(x);
    }
    kept.sort((a, b) => prevPos.get(keyOf(a)) - prevPos.get(keyOf(b)));
    return [...kept, ...fresh];
  };
  const out = { ...next, items: reorder(prev?.items, next.items, keyOfItem) };
  if ("articleEntries" in next) out.articleEntries = reorder(prev?.articleEntries, next.articleEntries, keyOfEntry);
  if ("tombstones" in next) out.tombstones = reorder(prev?.tombstones, next.tombstones, keyOfTomb);
  return out;
}
function diffHintsFromHydrated(prev, next) {
  const changedItemIds = /* @__PURE__ */ new Set();
  const prevItems = /* @__PURE__ */ new Map();
  for (const it of prev.items ?? []) {
    if (typeof it?.id === "string" && it.id) prevItems.set(it.id, it);
  }
  for (const it of next.items ?? []) {
    if (typeof it?.id === "string" && it.id && prevItems.get(it.id) !== it) changedItemIds.add(it.id);
  }
  const changedEntryKeys = /* @__PURE__ */ new Set();
  const prevEntries = /* @__PURE__ */ new Map();
  for (const e of prev.articleEntries ?? []) {
    if (typeof e?.articleId === "string" && e.articleId && typeof e?.lemma === "string" && e.lemma) {
      prevEntries.set(e.articleId + "\0" + e.lemma, e);
    }
  }
  for (const e of next.articleEntries ?? []) {
    if (typeof e?.articleId === "string" && e.articleId && typeof e?.lemma === "string" && e.lemma) {
      const key = e.articleId + "\0" + e.lemma;
      if (prevEntries.get(key) !== e) changedEntryKeys.add(key);
    }
  }
  const changedTombstoneKeys = /* @__PURE__ */ new Set();
  const prevTombs = /* @__PURE__ */ new Map();
  for (const t of prev.tombstones ?? []) {
    if (typeof t?.key === "string" && t.key) prevTombs.set(t.key, t);
  }
  for (const t of next.tombstones ?? []) {
    if (typeof t?.key === "string" && t.key && prevTombs.get(t.key) !== t) changedTombstoneKeys.add(t.key);
  }
  return { changedItemIds, changedEntryKeys, changedTombstoneKeys };
}
async function saveLibrarySmart(prev, next, base, opts = {}) {
  const t0 = Date.now();
  const prevCompact = opts.prevCompact ?? compactSentenceTexts(prev);
  const nextCompact = canonicalizeForDelta(prevCompact, compactSentenceTexts(next));
  const delta = diffVocabLibraries(prevCompact, nextCompact, diffHintsFromHydrated(prev, next));
  if (!delta) {
    const p = prevCompact;
    const n = nextCompact;
    const KNOWN = /* @__PURE__ */ new Set(["schemaVersion", "items", "articleEntries", "sentenceTexts", "tombstones"]);
    const unkP = Object.keys(p).filter((k) => !KNOWN.has(k));
    const unkN = Object.keys(n).filter((k) => !KNOWN.has(k));
    const presDiff = ["articleEntries", "sentenceTexts", "tombstones"].filter((k) => k in p !== k in n);
    const nullIdsP = (p.items ?? []).filter((it) => !it?.id).length;
    const nullIdsN = (n.items ?? []).filter((it) => !it?.id).length;
    const orderIssue = (a, b, keyOf) => {
      const ka = a.map(keyOf);
      const kb = b.map(keyOf);
      const prevSet = new Set(ka);
      const nextSet = new Set(kb);
      const expected = [...ka.filter((k) => nextSet.has(k)), ...kb.filter((k) => !prevSet.has(k))];
      const dupA = ka.length - new Set(ka).size;
      const dupB = kb.length - new Set(kb).size;
      let first = -1;
      for (let i = 0; i < Math.max(expected.length, kb.length); i++) {
        if (expected[i] !== kb[i]) {
          first = i;
          break;
        }
      }
      if (first < 0) return `ok(len=${kb.length},dupA=${dupA},dupB=${dupB})`;
      return `mismatch@${first} expected=${expected[first]} actual=${kb[first]} dupA=${dupA} dupB=${dupB}`;
    };
    console.error(
      "[vocab] delta null: " + JSON.stringify({
        unkP,
        unkN,
        schemaP: p.schemaVersion,
        schemaN: n.schemaVersion,
        presDiff,
        nullIdsP,
        nullIdsN,
        itemsP: p.items?.length,
        itemsN: n.items?.length,
        entriesP: p.articleEntries?.length,
        entriesN: n.articleEntries?.length,
        itemsOrder: orderIssue(p.items ?? [], n.items ?? [], (x) => String(x?.id)),
        entriesOrder: orderIssue(
          p.articleEntries ?? [],
          n.articleEntries ?? [],
          (x) => String(x?.articleId) + "\0" + String(x?.lemma)
        ),
        tombsOrder: orderIssue(p.tombstones ?? [], n.tombstones ?? [], (x) => String(x?.key))
      })
    );
  }
  if (delta) {
    const r = await http(`${API}/vocab/delta`, {
      method: "PATCH",
      headers: { "content-type": "application/json", "X-Vocab-Base": base },
      body: JSON.stringify({ ...delta, baseUpdatedAt: base })
    });
    if (r.status === 409) {
      libraryCache = null;
      throw new Error(`PATCH /vocab/delta 409 conflict (base=${base}); re-read and retry`);
    }
    if (r.ok) {
      const updatedAt2 = String(r.body?.updatedAt ?? base);
      libraryCache = { lib: next, compact: nextCompact, base: updatedAt2 };
      console.error(
        `[vocab] delta saved changes=${countVocabDeltaChanges(delta)} items+${delta.upserts.length}/-${delta.removes.length} ${Date.now() - t0}ms`
      );
      return { updatedAt: updatedAt2, mode: "delta", deltaChanges: countVocabDeltaChanges(delta), compact: nextCompact };
    }
    console.error(`[vocab] delta rejected status=${r.status}; fallback to full PUT`);
  }
  const fallbackCompact = compactSentenceTexts(next);
  let updatedAt;
  try {
    updatedAt = await putVocabCompact(fallbackCompact, base);
  } catch (e) {
    libraryCache = null;
    throw e;
  }
  libraryCache = { lib: next, compact: fallbackCompact, base: updatedAt };
  console.error(
    `[vocab] WARN saveMode=put \u6574\u5E93 PUT \u56DE\u9000 ${Date.now() - t0}ms\uFF08\u67E5\u4E0A\u9762\u7684 [vocab] delta null / delta rejected\uFF09`
  );
  return { updatedAt, mode: "put", compact: fallbackCompact };
}
async function backupVocab(lib, book) {
  const file = path.join(BACKUP_DIR, `vocab-baseline-${book}.json.gz`);
  if (!existsSync(file)) {
    await ensureDir(BACKUP_DIR);
    const packed = gzipSync(Buffer.from(JSON.stringify(lib), "utf8"), { level: 6 });
    await writeFile(file, packed);
  }
  return file;
}
async function loadDoc(id) {
  const r = await http(`${API}/articles/${encodeURIComponent(id)}`);
  if (!r.ok || !r.body?.value) throw new Error(`GET /articles/${id} failed ${r.status} ${r.text.slice(0, 200)}`);
  return r.body.value;
}
async function backupDoc(doc) {
  const safe = String(doc.id).replace(/[^a-zA-Z0-9_-]/g, "_");
  const file = path.join(BACKUP_DIR, `doc-${safe}.before-pipeline.json`);
  if (!existsSync(file)) await writeJson(file, doc);
  return file;
}
async function ensureDict() {
  const { loadDictionary: loadDictionary2, dictionary: dictionary2 } = await Promise.resolve().then(() => (init_dictionary(), dictionary_exports));
  const ok = await loadDictionary2("");
  if (!ok || !dictionary2()) throw new Error("offline dictionary failed to load (public/ecdict.tsv)");
}
function articleIdOf(book, index) {
  return `saved:book:${book}:${String(index).padStart(3, "0")}`;
}
function statePath(book, idx) {
  return path.join(STATE_DIR, book, `${String(idx).padStart(3, "0")}.json`);
}
async function loadState(book, idx) {
  const p = statePath(book, idx);
  if (existsSync(p)) return readJson(p);
  return { book, index: idx, id: articleIdOf(book, idx), stages: {}, updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
}
async function saveState(state) {
  state.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  await writeJson(statePath(state.book, state.index), state);
}

// new/ai-pipeline/lock.ts
import { mkdir as mkdir2, readFile as readFile2, rename, rm, stat as stat2, writeFile as writeFile2 } from "node:fs/promises";
import path2 from "node:path";
var OWNERLESS_GRACE_MS = 3e4;
var POLL_MS = 500;
function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e?.code === "EPERM";
  }
}
async function reclaimStale(dir) {
  const tomb = `${dir}.stale-${process.pid}-${Date.now()}`;
  try {
    await rename(dir, tomb);
  } catch {
    return false;
  }
  await rm(tomb, { recursive: true, force: true });
  return true;
}
async function acquireLock(dir, timeoutMs = 30 * 60 * 1e3) {
  const t0 = Date.now();
  for (; ; ) {
    try {
      await mkdir2(dir);
      try {
        await writeFile2(
          path2.join(dir, "owner.json"),
          JSON.stringify({ pid: process.pid, startedAt: (/* @__PURE__ */ new Date()).toISOString(), script: process.argv[1] ?? "" }),
          "utf8"
        );
      } catch (e) {
        await rm(dir, { recursive: true, force: true });
        throw e;
      }
      return;
    } catch (e) {
      if (e?.code !== "EEXIST") throw e;
    }
    let ownerPid = null;
    try {
      const raw = JSON.parse(await readFile2(path2.join(dir, "owner.json"), "utf8"));
      if (typeof raw?.pid === "number") ownerPid = raw.pid;
    } catch {
    }
    if (ownerPid !== null) {
      if (!pidAlive(ownerPid)) {
        await reclaimStale(dir);
        continue;
      }
    } else {
      try {
        const st = await stat2(dir);
        if (Date.now() - st.mtimeMs > OWNERLESS_GRACE_MS) {
          await reclaimStale(dir);
          continue;
        }
      } catch {
      }
    }
    if (Date.now() - t0 > timeoutMs) {
      throw new Error(`lock timeout: ${dir}` + (ownerPid !== null ? ` (held by live pid ${ownerPid})` : ""));
    }
    await new Promise((r) => setTimeout(r, POLL_MS + Math.floor(Math.random() * POLL_MS)));
  }
}
async function releaseLock(dir) {
  try {
    const raw = JSON.parse(await readFile2(path2.join(dir, "owner.json"), "utf8"));
    if (typeof raw?.pid === "number" && raw.pid !== process.pid) return;
  } catch {
  }
  await rm(dir, { recursive: true, force: true });
}

// new/ai-pipeline/pure.mjs
var DEFERRED_TITLE_RE = /(footnotes?|chronological table|time charts?|^index\b|\bindex of\b|appendix|bibliograph\w*|glossary|transcriber'?s? note|脚注|索引|附录|年表|图表|版权|致谢)/i;
function isDeferredArticle(a) {
  return DEFERRED_TITLE_RE.test(String(a?.title ?? ""));
}

// new/ai-pipeline/stage-dict-batch.ts
init_dictionary();

// src/core/tatoeba.ts
function parseTatoeba(tsv, cap = 6) {
  const byWord = /* @__PURE__ */ new Map();
  for (const line of tsv.split("\n")) {
    if (!line) continue;
    const c = line.split("	");
    if (c.length < 3) continue;
    const w = c[0].trim().toLowerCase();
    const en = c[1].trim();
    const zh = c[2].trim();
    if (!w || !en) continue;
    const arr = byWord.get(w);
    if (arr) {
      if (arr.length >= cap || arr.some((x) => x.en === en)) continue;
      arr.push({ en, zh });
    } else {
      byWord.set(w, [{ en, zh }]);
    }
  }
  return { byWord };
}
function examplesFor(t, word, lemma) {
  const keys = [word.trim().toLowerCase(), (lemma ?? "").trim().toLowerCase()];
  for (const k of keys) {
    if (!k) continue;
    const hit = t.byWord.get(k);
    if (hit?.length) return hit;
  }
  return [];
}

// src/adapters/tatoeba.ts
var tatoeba = null;
var loading2 = null;
function tatoebaExamples(word, lemma) {
  return tatoeba ? examplesFor(tatoeba, word, lemma) : [];
}
async function loadTatoeba(base = "") {
  if (tatoeba) return true;
  if (loading2) return loading2;
  loading2 = (async () => {
    try {
      const r = await fetch(`${base}/tatoeba-en.tsv`);
      if (!r.ok) return false;
      const text = await r.text();
      if (!text.trim()) return false;
      tatoeba = parseTatoeba(text);
      return true;
    } catch {
      return false;
    } finally {
      loading2 = null;
    }
  })();
  return loading2;
}

// src/core/dictEnrich.ts
init_ecdict();
init_sense();
init_vocab();
function needsDictEnrich(item) {
  const sources = item.fieldSources;
  return !item.phonetic && sources?.phonetic !== "manual" || !item.partOfSpeech || !item.meaning && sources?.meaning !== "manual" || !item.definition && sources?.definition !== "manual";
}
function enrichWithDict(library, dict2, mwld2, now = /* @__PURE__ */ new Date()) {
  const iso = now.toISOString();
  let filled = 0;
  let changed = false;
  const items = library.items.map((it) => {
    const hit = resolveWord(dict2, it.word) ?? resolveWord(dict2, it.lemma);
    const mw = mwld2?.(it.word) ?? mwld2?.(it.lemma) ?? null;
    const compoundPos = hit || mw ? null : guessCompoundPos(it.word);
    if (!hit && !mw && !compoundPos) return it;
    const patch = {};
    const fieldSources = { ...it.fieldSources };
    const ph = mw?.phonetic || hit?.entry.phonetic;
    if (it.fieldSources?.phonetic !== "manual" && !it.phonetic && ph) {
      patch.phonetic = `/${ph.replace(/^\/+|\/+$/g, "")}/`;
      fieldSources.phonetic = "dict";
    }
    const pos = normalizePos(mw?.pos || hit?.entry.pos || "");
    const meaningFromDict = !it.meaning && !!(hit?.entry.zh || mw?.en);
    if (it.fieldSources?.partOfSpeech !== "manual" && !it.partOfSpeech && pos && meaningFromDict) {
      patch.partOfSpeech = pos;
      fieldSources.partOfSpeech = "dict";
    }
    if (!it.partOfSpeech && !patch.partOfSpeech && compoundPos) {
      patch.partOfSpeech = compoundPos;
    }
    const meaning = hit?.entry.zh ? cleanGloss(glossForPos(hit.entry.zh, pos || hit.entry.pos)) : "";
    if (it.fieldSources?.meaning !== "manual" && !it.meaning && meaning) {
      patch.meaning = meaning;
      fieldSources.meaning = "dict";
    }
    const definition = cleanGloss(mw?.en || glossForPos(hit?.entry.en || "", pos));
    if (it.fieldSources?.definition !== "manual" && !it.definition && definition) {
      patch.definition = definition;
      fieldSources.definition = "dict";
    }
    if (!Object.keys(patch).length) return it;
    filled++;
    changed = true;
    if (it.status === "unqueried" && (patch.meaning || it.meaning)) patch.status = "queried";
    patch.fieldSources = fieldSources;
    return reconcileSense({ ...it, ...patch, updatedAt: iso });
  });
  return { library: changed ? { ...library, items } : library, filled };
}

// new/ai-pipeline/stage-dict-batch.ts
init_ecdict();
init_articleVocab();
init_entryKind();

// src/core/libraryAutoFill.ts
init_vocab();

// src/core/langPoints.ts
init_document();
init_entryKind();
init_articleVocab();
init_vocab();

// src/core/libraryAutoFill.ts
init_entryKind();
init_ecdict();
function collectOfflineExampleRows(items, lookup) {
  const rows = [];
  for (const it of items) {
    if (!it.meaning) continue;
    const add = pickOfflineExamples(it, lookup(it));
    if (add.length) rows.push({ word: it.word, examples: add });
  }
  return rows;
}

// new/ai-pipeline/stage-dict-batch.ts
init_vocab();

// src/core/wordSelect.ts
var HYPHEN = /^[-\u2010]$/;
function mergeHyphenated(text, spans) {
  const out = [];
  for (const w of spans) {
    const prev = out[out.length - 1];
    if (prev && HYPHEN.test(text.slice(prev.end, w.start))) {
      prev.end = w.end;
      prev.text = text.slice(prev.start, prev.end);
    } else {
      out.push({ ...w });
    }
  }
  return out;
}
var SPAN_CACHE_MAX = 500;
var spanCache = /* @__PURE__ */ new Map();
function wordSpans(text) {
  const hit = spanCache.get(text);
  if (hit) {
    spanCache.delete(text);
    spanCache.set(text, hit);
    return hit;
  }
  const spans = computeWordSpans(text);
  if (spanCache.size >= SPAN_CACHE_MAX) {
    const oldest = spanCache.keys().next().value;
    if (oldest !== void 0) spanCache.delete(oldest);
  }
  spanCache.set(text, spans);
  return spans;
}
function computeWordSpans(text) {
  const Segmenter = Intl.Segmenter;
  if (typeof Segmenter === "function") {
    const seg = new Segmenter("en", {
      granularity: "word"
    });
    const out2 = [];
    for (const s of seg.segment(text)) {
      if (/[\p{L}\p{N}]/u.test(s.segment)) {
        out2.push({ start: s.index, end: s.index + s.segment.length, text: s.segment });
      }
    }
    return mergeHyphenated(text, out2);
  }
  const out = [];
  const re = /[\p{L}\p{N}]+/gu;
  let m;
  while (m = re.exec(text)) out.push({ start: m.index, end: m.index + m[0].length, text: m[0] });
  return mergeHyphenated(text, out);
}

// new/ai-pipeline/stage-dict-batch.ts
function batchItemsFromWords(sentences, words, via) {
  return words.map((w) => {
    const key = lemmaOf(w);
    const s = sentences.find(
      (x) => wordSpans(x.text).some((t) => t.text.toLowerCase() === w.toLowerCase() || lemmaOf(t.text) === key)
    );
    return { word: w, sentence: s?.text ?? "", sentenceId: s?.id ?? null, via };
  });
}
async function dictOne(book, idx, dictReady, cache) {
  const level = "cet6";
  const id = articleIdOf(book, idx);
  const state = await loadState(book, idx);
  const out = (s) => process.stdout.write(s + "\n");
  const lock = path3.join(WORK_DIR, ".apply-lock");
  await acquireLock(lock);
  try {
    const dict2 = dictReady.dict;
    if (!dict2) throw new Error("dictionary not loaded");
    const tatoebaOk = dictReady.tatoebaOk;
    const doc = await loadDoc(id);
    if (process.env.ALLOW_NONBODY !== "1" && isDeferredArticle({ title: doc.title })) {
      out(`[dict-batch] skip non-body ${id}: ${doc.title}`);
      return;
    }
    const sentences = doc.sentences;
    const words = pickAboveLevelWords(dict2, sentences.map((s) => s.text).join(" "), level, Number.POSITIVE_INFINITY);
    const picked = batchItemsFromWords(sentences, words, "dict");
    for (let attempt = 1; attempt <= 2; attempt++) {
      const t0 = Date.now();
      out(`[dict] ${id} (${(/* @__PURE__ */ new Date()).toISOString()})`);
      const loaded = cache.loaded ?? (cache.loaded = await loadLibrary());
      await backupVocab(loaded.lib, book);
      await backupDoc(doc);
      const prevLib = loaded.lib;
      const prevCompact = loaded.compact;
      let lib = loaded.lib;
      let base = loaded.base;
      let changed = false;
      let committed = 0;
      const libLemmas = new Set(lib.items.map((it) => it.lemma));
      const fresh = [];
      const seen = /* @__PURE__ */ new Set();
      for (const b of picked) {
        const key = lemmaOf(b.word);
        if (libLemmas.has(key) || seen.has(key)) continue;
        seen.add(key);
        fresh.push(b);
      }
      let enriched = 0;
      const enrichCandidates = [];
      for (let i = 0; i < lib.items.length; i++) {
        const it = lib.items[i];
        if (!it || cache.enrichScanned.has(it)) continue;
        cache.enrichScanned.add(it);
        if (needsDictEnrich(it)) enrichCandidates.push({ item: it, index: i });
      }
      if (enrichCandidates.length) {
        const r1 = enrichWithDict(
          { ...lib, items: enrichCandidates.map((c) => c.item) },
          dict2,
          (w) => mwldLookupWord(w),
          /* @__PURE__ */ new Date()
        );
        enriched = r1.filled;
        if (r1.filled > 0) {
          const nextItems = lib.items.slice();
          for (let j = 0; j < enrichCandidates.length; j++) {
            const c = enrichCandidates[j];
            const updated = r1.library.items[j];
            if (c && updated && updated !== c.item) nextItems[c.index] = updated;
          }
          lib = { ...lib, items: nextItems };
          changed = true;
        }
      }
      let tatoebaRows = 0;
      if (tatoebaOk) {
        const targets = articleEntryViews(lib, id, true).map((v) => v.item).filter((it) => !hasOwnExamples(it));
        const lookup = (it) => tatoebaExamples(it.word, it.lemma).map((e) => ({ text: e.en, translation: e.zh }));
        const rows = collectOfflineExampleRows(targets, lookup);
        tatoebaRows = rows.length;
        if (rows.length) {
          lib = applyExamples(lib, rows, /* @__PURE__ */ new Date(), "tatoeba");
          changed = true;
        }
      }
      const lemmaCandidates = [];
      for (const it of lib.items) {
        if (cache.lemmaScanned.has(it)) continue;
        cache.lemmaScanned.add(it);
        if (isDictWord(it)) lemmaCandidates.push(it);
      }
      const pairs = lemmaCandidates.length ? dictLemmaPairs(dict2, lemmaCandidates) : [];
      if (pairs.length) {
        lib = dedupeLibrary(applyLemmaMap(lib, pairs));
        changed = true;
      }
      const confResults = [];
      const confCandidates = [];
      for (const it of lib.items) {
        if (cache.confScanned.has(it)) continue;
        cache.confScanned.add(it);
        if (!isWordEntry(it) || it.confusables?.length || !it.meaning) continue;
        confCandidates.push(it);
      }
      for (const it of confCandidates) {
        const conf = dictConfusables(dict2, it.word);
        if (conf.length >= 3) confResults.push({ word: it.word, confusables: conf });
      }
      if (confResults.length) {
        lib = applyConfusables(lib, confResults, "dict");
        changed = true;
      }
      committed = 0;
      for (const b of fresh) {
        const r = markWord(lib, {
          word: b.word,
          articleId: doc.title || id || "\u624B\u52A8\u7C98\u8D34",
          fileName: id,
          sentenceId: b.sentenceId,
          sentenceText: b.sentence,
          origin: "auto",
          via: "dict"
        });
        lib = r.library;
        committed++;
      }
      if (committed > 0) changed = true;
      let saveMode = null;
      let savedCompact = prevCompact;
      let savedBase = base;
      if (changed) {
        try {
          const saved = await saveLibrarySmart(prevLib, lib, base, { prevCompact });
          savedBase = saved.updatedAt;
          savedCompact = saved.compact;
          saveMode = saved.mode;
        } catch (e) {
          if (isConflictError(e) && attempt < 2) {
            cache.loaded = null;
            out(`  [dict] ${id} vocab conflict; reloading library and retrying (${attempt + 1}/2)`);
            continue;
          }
          throw e;
        }
      }
      cache.loaded = { lib, compact: savedCompact, base: savedBase };
      state.title = doc.title;
      state.stages.dict = {
        at: (/* @__PURE__ */ new Date()).toISOString(),
        level,
        picked: picked.length,
        fresh: fresh.length,
        committed,
        enriched,
        tatoebaRows,
        lemmaPairs: pairs.length,
        confusables: confResults.length,
        saved: changed,
        saveMode,
        vocabItems: lib.items.length
      };
      await saveState(state);
      out(
        `  done ${id}: picked=${picked.length} fresh=${fresh.length} committed=${committed} filled=${enriched} tatoeba=${tatoebaRows} pairs=${pairs.length} conf=${confResults.length} items=${lib.items.length} save=${saveMode ?? "none"} (${Date.now() - t0}ms)`
      );
      process.stdout.write(
        "RESULT " + JSON.stringify({
          id,
          committed,
          enriched,
          tatoebaRows,
          lemmaPairs: pairs.length,
          confusables: confResults.length,
          vocabItems: lib.items.length,
          api: API
        }) + "\n"
      );
      return;
    }
  } finally {
    await releaseLock(lock);
  }
}
async function main() {
  const book = process.env.BOOK ?? "the-outline-of-history";
  const only = String(process.env.IDX ?? "").trim();
  const allowNonBody = process.env.ALLOW_NONBODY === "1";
  const mp = path3.join("new", "reading-progress", book + ".json");
  const titleById = /* @__PURE__ */ new Map();
  try {
    const bm = JSON.parse(readFileSync(mp, "utf8").replace(/^\uFEFF/, ""));
    for (const e of bm.manifest || []) {
      const i = Number(e.index);
      if (i > 0 && e.title) titleById.set(i, String(e.title));
    }
  } catch {
  }
  let indices = [];
  if (only) {
    indices = only.split(",").map((s) => Number(s.trim())).filter((n) => n > 0);
  } else {
    const dir = path3.join(STATE_DIR, book);
    const all = [];
    if (existsSync2(dir)) {
      for (const f of readdirSync(dir)) {
        if (/^\d+\.json$/.test(f)) all.push(Number(f.slice(0, -5)));
      }
    }
    try {
      const bm = JSON.parse(readFileSync(mp, "utf8").replace(/^\uFEFF/, ""));
      for (const e of bm.manifest || []) {
        const i = Number(e.index);
        if (i > 0 && !all.includes(i)) all.push(i);
      }
    } catch {
    }
    all.sort((a, b) => a - b);
    for (const i of all) {
      const stPath = path3.join(dir, String(i).padStart(3, "0") + ".json");
      if (existsSync2(stPath)) {
        try {
          const st = JSON.parse(readFileSync(stPath, "utf8"));
          if (st?.stages?.dict || st?.stages?.done) continue;
        } catch {
        }
      }
      indices.push(i);
    }
  }
  if (!allowNonBody) {
    const kept = [];
    for (const i of indices) {
      const title = titleById.get(i) ?? "";
      if (title && isDeferredArticle({ title })) {
        console.log(`[dict-batch] skip non-body ${i}: ${title}`);
        continue;
      }
      kept.push(i);
    }
    indices = kept;
  }
  if (!indices.length) {
    console.log("[dict-batch] nothing to do");
    return;
  }
  console.log(`[dict-batch] ${book}: ${indices.length} articles \u2192 loading dictionary once \u2026`);
  await ensureDict();
  const dict2 = dictionary();
  const tatoebaOk = await loadTatoeba("");
  console.log(`[dict-batch] dict loaded=${!!dict2} tatoeba=${tatoebaOk}`);
  const cache = {
    loaded: null,
    enrichScanned: /* @__PURE__ */ new WeakSet(),
    lemmaScanned: /* @__PURE__ */ new WeakSet(),
    confScanned: /* @__PURE__ */ new WeakSet()
  };
  let ok = 0;
  let fail = 0;
  for (const idx of indices) {
    try {
      await dictOne(book, idx, { dict: dict2, tatoebaOk }, cache);
      ok++;
    } catch (e) {
      fail++;
      console.error(`[dict-batch] ${book} ${idx} FAILED: ${e?.message || e}`);
    }
  }
  console.log(`[dict-batch] done ok=${ok} fail=${fail}`);
}
await main();
