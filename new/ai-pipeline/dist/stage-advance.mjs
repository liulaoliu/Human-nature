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
function canRewriteTo(from, to) {
  const f = normalizeWord(from);
  const t = normalizeWord(to);
  if (!f || !t) return false;
  if (f === t) return true;
  if (IRREGULAR[f] === t) return true;
  if (f.includes(" ") || t.includes(" ")) return false;
  if (f.startsWith(t)) {
    const rest = f.slice(t.length);
    if (INFLECTION.has(rest)) return true;
    if (rest === t.slice(-1) + "ing" || rest === t.slice(-1) + "ed") return true;
  }
  if (t.endsWith("e") && (f === t.slice(0, -1) + "ing" || f === t.slice(0, -1) + "ed")) return true;
  if (t.endsWith("y") && f === t.slice(0, -1) + "ies") return true;
  if (t.endsWith("sis") && f === t.slice(0, -2) + "es") return true;
  return false;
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
var IRREGULAR, INFLECTION, POS_ABBR;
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
    INFLECTION = /* @__PURE__ */ new Set(["s", "es", "d", "ed", "ing", "n", "en"]);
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
function applyPhrases(library, rows, now = /* @__PURE__ */ new Date()) {
  if (!rows.length) return library;
  const iso = now.toISOString();
  let changed = false;
  const findRow = indexRowsByMatch(rows);
  const items = library.items.map((it) => {
    const row = findRow(it);
    if (!row) return it;
    const usedKeys = new Set(it.usage.map((u) => normalizeWord(u)));
    const phrases = mergeUnique(
      it.phrases ?? [],
      row.phrases.filter((p) => p.trim() && !usedKeys.has(normalizeWord(p)))
    );
    const idioms = mergeUnique(it.idioms ?? [], row.idioms.filter((s) => s.trim()));
    if (it.phrases !== void 0 && it.idioms !== void 0 && phrases.length === it.phrases.length && idioms.length === it.idioms.length) {
      return it;
    }
    changed = true;
    return { ...it, phrases, idioms, updatedAt: iso };
  });
  return changed ? { ...library, items } : library;
}
function posHas(pos, kind) {
  const tokens = normalizePos(pos).split(/[\/,，;；\s]+/).map((s) => s.replace(/\.+$/, "").trim().toLowerCase());
  const words = kind === "noun" ? ["n", "noun"] : kind === "verb" ? ["v", "verb"] : ["adj", "adjective"];
  return tokens.some((t) => words.includes(t));
}
function marksForPos(marks, pos) {
  const known = !!normalizePos(pos).trim();
  return marks.map((m) => m.trim()).filter((m) => {
    if (!m) return false;
    const g = MARK_GROUP[m];
    if (!g) return true;
    if (!known) return true;
    return posHas(pos, g);
  });
}
function applyGrammarMarks(library, rows, now = /* @__PURE__ */ new Date()) {
  if (!rows.length) return library;
  const iso = now.toISOString();
  let changed = false;
  const findRow = indexRowsByMatch(rows);
  const items = library.items.map((it) => {
    const row = findRow(it);
    if (!row) return it;
    const marks = mergeUnique(it.grammarMarks ?? [], marksForPos(row.marks, it.partOfSpeech));
    if (it.grammarMarks !== void 0 && marks.length === it.grammarMarks.length) return it;
    changed = true;
    return { ...it, grammarMarks: marks, updatedAt: iso };
  });
  return changed ? { ...library, items } : library;
}
function isMarkablePos(pos) {
  const p = normalizePos(pos);
  if (!p) return false;
  const tokens = p.split(/[\/,，;；\s]+/).map((s) => s.replace(/\.+$/, "").trim().toLowerCase());
  return tokens.some((t) => ["n", "noun", "v", "verb", "adj", "adjective"].includes(t));
}
function needsAiExamples(item) {
  const src = (item.source?.sentenceText ?? "").trim();
  return item.examples.every((e) => e.origin === "tatoeba" || e.text.trim() === src);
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
var MAX_EXAMPLES, MARK_GROUP;
var init_merge = __esm({
  "src/core/vocab/merge.ts"() {
    "use strict";
    init_vocabConfusables();
    init_word();
    MAX_EXAMPLES = 6;
    MARK_GROUP = {
      \u53EF\u6570: "noun",
      \u4E0D\u53EF\u6570: "noun",
      \u53CA\u7269: "verb",
      \u4E0D\u53CA\u7269: "verb",
      \u53EF\u5206\u7EA7: "adj",
      \u4E0D\u53EF\u5206\u7EA7: "adj"
    };
  }
});

// src/types/document.ts
function defaultReviewState() {
  return { ease: 2.5, due: null, interval: 0, repetitions: 0 };
}
var GRAMMAR_MARKS;
var init_document = __esm({
  "src/types/document.ts"() {
    "use strict";
    GRAMMAR_MARKS = [
      "\u53EF\u6570",
      "\u4E0D\u53EF\u6570",
      "\u53CA\u7269",
      "\u4E0D\u53CA\u7269",
      "\u53EF\u5206\u7EA7",
      "\u4E0D\u53EF\u5206\u7EA7"
    ];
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
function isFieldLocked(item, field) {
  if (item.status === "mastered") return true;
  if (item.fieldSources) return item.fieldSources[field] === "manual";
  return item.status === "edited";
}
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
function sourceOf(wa, field) {
  return wa.fieldSources?.[field] ?? "ai";
}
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
function applyWordAnalysis(library, words, now = /* @__PURE__ */ new Date(), defaultSource) {
  const iso = now.toISOString();
  let items = library.items;
  for (const wa of words) {
    const lemma = lemmaOf(wa.word);
    if (!lemma) continue;
    const target = normalizeWord(wa.word);
    const idx = items.findIndex((it) => it.lemma === lemma || target && normalizeWord(it.word) === target);
    const examples = (wa.examples ?? []).map((e) => ({
      text: e.text,
      translation: e.translation
    }));
    const incoming = {
      phonetic: hasText(wa.phonetic) ? wa.phonetic : null,
      partOfSpeech: normalizePos(wa.partOfSpeech || "") || null,
      meaning: cleanGloss(wa.meaning) || null,
      definition: cleanGloss(wa.definition) || null
    };
    const incomingSources = {};
    for (const field of VOCAB_FIELDS) {
      if (hasText(incoming[field])) incomingSources[field] = sourceOf(wa, field);
    }
    if (idx === -1) {
      items = [
        ...items,
        {
          id: `vocab:${lemma}`,
          word: wa.word.trim(),
          lemma,
          phonetic: incoming.phonetic,
          partOfSpeech: incoming.partOfSpeech,
          meaning: incoming.meaning,
          definition: incoming.definition,
          fieldSources: Object.keys(incomingSources).length ? incomingSources : void 0,
          usage: wa.usage ?? [],
          examples,
          source: defaultSource ?? null,
          status: "queried",
          contexts: defaultSource ? [contextFromSource(defaultSource, iso, incoming.meaning ?? void 0)] : void 0,
          note: "",
          tags: [],
          reviewState: defaultReviewState(),
          createdAt: iso,
          updatedAt: iso
        }
      ];
      continue;
    }
    const cur = items[idx];
    const identityLocked = cur.status === "edited" || cur.status === "mastered";
    const newWord = identityLocked ? cur.word : wa.word?.trim() || cur.word;
    const newLemma = identityLocked ? cur.lemma : lemmaOf(newWord) || cur.lemma;
    const fieldSources = { ...cur.fieldSources };
    let phonetic = cur.phonetic;
    if (!isFieldLocked(cur, "phonetic") && !cur.phonetic && incoming.phonetic) {
      phonetic = incoming.phonetic;
      fieldSources.phonetic = sourceOf(wa, "phonetic");
    }
    let meaning = cur.meaning;
    let meaningReplaced = false;
    if (!isFieldLocked(cur, "meaning") && incoming.meaning) {
      meaningReplaced = incoming.meaning !== cur.meaning;
      meaning = incoming.meaning;
      fieldSources.meaning = sourceOf(wa, "meaning");
    }
    let partOfSpeech = cur.partOfSpeech;
    if (!isFieldLocked(cur, "partOfSpeech")) {
      const dictPlaceholder = fieldSources.partOfSpeech === "dict";
      if (incoming.partOfSpeech && (meaningReplaced || dictPlaceholder || !cur.partOfSpeech)) {
        partOfSpeech = incoming.partOfSpeech;
        fieldSources.partOfSpeech = sourceOf(wa, "partOfSpeech");
      } else if (meaningReplaced) {
        partOfSpeech = null;
        delete fieldSources.partOfSpeech;
      }
    }
    let definition = cur.definition;
    if (!isFieldLocked(cur, "definition") && incoming.definition) {
      definition = incoming.definition;
      fieldSources.definition = sourceOf(wa, "definition");
    }
    const ctxMeaning = incoming.meaning ?? void 0;
    const upgradeToWord = isSingleEnglishWord(wa.word) && isSingleEnglishWord(cur.word);
    const merged = reconcileSense({
      ...cur,
      id: identityLocked ? cur.id : `vocab:${newLemma}`,
      word: newWord,
      lemma: newLemma,
      kind: upgradeToWord ? void 0 : cur.kind,
      langPointId: upgradeToWord ? void 0 : cur.langPointId,
      phonetic,
      partOfSpeech,
      meaning,
      definition,
      fieldSources: Object.keys(fieldSources).length ? fieldSources : void 0,
      usage: mergeUnique(cur.usage, wa.usage ?? []),
      examples: mergeExamples(cur.examples, examples),
      source: betterSource(cur.source, defaultSource ?? { articleId: "", fileName: null, sentenceId: null, sentenceText: "" }),
      contexts: defaultSource ? upsertContext(cur.contexts, contextFromSource(defaultSource, iso, ctxMeaning)) : cur.contexts,
      status: identityLocked ? cur.status : "queried",
      updatedAt: iso
    });
    items = items.map((it, i) => i === idx ? merged : it);
  }
  return { ...library, items };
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
function applyPosAnalysis(library, rows, now = /* @__PURE__ */ new Date()) {
  if (!rows.length) return library;
  const iso = now.toISOString();
  const items = [...library.items];
  for (const row of rows) {
    const surface = normalizeWord(row.surface);
    const lemma = normalizeWord(row.lemma);
    if (!surface) continue;
    let idx = items.findIndex((it) => normalizeWord(it.word) === surface);
    if (idx < 0) idx = items.findIndex((it) => normalizeWord(it.word).split(" ").includes(surface));
    if (idx < 0) idx = items.findIndex((it) => it.lemma === lemma || normalizeWord(it.word) === lemma);
    if (idx < 0) continue;
    const cur = items[idx];
    const single = !cur.word.trim().includes(" ");
    const locked = cur.status === "edited" || cur.status === "mastered";
    const asked = single && !locked && !!row.lemma.trim() && normalizeWord(row.lemma) !== normalizeWord(cur.word);
    const rewrite = single && !locked && !!row.lemma.trim() && canRewriteTo(cur.word, row.lemma);
    const nextWord = rewrite ? row.lemma.trim() : cur.word;
    const nextLemma = rewrite ? lemmaOf(nextWord) || cur.lemma : cur.lemma;
    const fieldSources = { ...cur.fieldSources };
    const pos = row.pos.trim();
    const partOfSpeech = !isFieldLocked(cur, "partOfSpeech") && pos ? pos : cur.partOfSpeech;
    if (partOfSpeech !== cur.partOfSpeech) fieldSources.partOfSpeech = "ai";
    const givenMeaning = row.meaning.trim() || null;
    const meaning = cur.meaning ?? (!isFieldLocked(cur, "meaning") ? givenMeaning : null);
    if (meaning !== cur.meaning) fieldSources.meaning = "ai";
    const noteLine = `[\u8FA8\u6790] ${row.surface} \u2014 ${row.syntax || ""}${row.role ? `\uFF1B${row.role}` : ""}${row.reason ? `\uFF1B${row.reason}` : ""}${row.label || row.pos ? ` \u2192 ${row.label || row.pos}` : ""}${asked && !rewrite ? `\uFF08\u672A\u6539\u8BCD\u5F62\uFF1A${row.lemma} \u662F\u6D3E\u751F\u8BCD\uFF0C\u4E0D\u662F\u5B83\u7684\u8BCD\u5F62\u53D8\u5316\uFF09` : ""}`;
    items[idx] = {
      ...cur,
      id: rewrite ? `vocab:${nextLemma}` : cur.id,
      word: nextWord,
      lemma: nextLemma,
      partOfSpeech,
      meaning,
      fieldSources: Object.keys(fieldSources).length ? fieldSources : void 0,
      note: cur.note ? `${cur.note}
${noteLine}` : noteLine,
      updatedAt: iso
    };
  }
  return { ...library, items };
}
var hasText;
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
    hasText = (v) => !!v?.trim();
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
function normalizeTextKey(s) {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}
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
var WITHIN, CORE_FREQ_RANK, LINE_POS, WORD_RE;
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

// new/ai-pipeline/stage-advance.ts
import path5 from "node:path";
import { existsSync as existsSync2, readFileSync } from "node:fs";

// new/ai-pipeline/lib.ts
import { readFile, writeFile, mkdir, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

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
async function loadDoc(id) {
  const r = await http(`${API}/articles/${encodeURIComponent(id)}`);
  if (!r.ok || !r.body?.value) throw new Error(`GET /articles/${id} failed ${r.status} ${r.text.slice(0, 200)}`);
  return r.body.value;
}
async function saveDoc(doc) {
  const updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  const next = { ...doc, updatedAt };
  const r = await http(`${API}/articles/${encodeURIComponent(doc.id)}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(next)
  });
  if (!r.ok) throw new Error(`PUT /articles/${doc.id} failed ${r.status} ${r.text.slice(0, 300)}`);
  return updatedAt;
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

// new/ai-pipeline/stage-jobs.ts
import path2 from "node:path";
import { writeFile as writeFile2 } from "node:fs/promises";

// src/core/analyzerShared.ts
var FENCE = '"""';
function quoted(text) {
  return `${FENCE}
${text.trim()}
${FENCE}`;
}
var HEADER = "\u4F60\u662F\u82F1\u8BED\u7CBE\u8BFB\u52A9\u624B\u3002\u53EA\u8F93\u51FA\u7ED3\u679C\uFF0C\u4E0D\u8981\u89E3\u91CA\u3002";
function splitList(raw) {
  return raw.split(/[\n;；、]+/).map((s) => s.replace(/^[-*•\d.、\s]+/, "").trim()).filter(Boolean);
}
function cleanExampleText(raw) {
  return raw.replace(/^\s*(?:[-*•·]|\d+[.)、])\s*/, "").replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").replace(/\s+/g, " ").trim();
}

// src/core/analyzerPrompt.ts
function buildBatchLookupPrompt(entries) {
  const seen = /* @__PURE__ */ new Set();
  const unique = entries.filter((e) => {
    const k = e.word.trim().toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const lines = unique.map((e) => e.context ? `- ${e.word}  \uFF08\u4E0A\u4E0B\u6587\uFF1A${e.context}\uFF09` : `- ${e.word}`).join("\n");
  return `${HEADER}
\u8BF7\u5BF9\u4E0B\u9762\u6BCF\u4E2A\u5355\u8BCD\u8F93\u51FA\u4E00\u884C\uFF0C\u5B57\u6BB5\u7528 | \u5206\u9694\uFF0C\u987A\u5E8F\u56FA\u5B9A\uFF1A
\u5355\u8BCD | \u97F3\u6807 | \u8BCD\u6027 | \u4E2D\u6587\u542B\u4E49 | \u7528\u6CD5/\u642D\u914D | \u4F8B\u53E5(\u82F1+\u4E2D) | \u82F1\u6587\u91CA\u4E49
\u5355\u8BCD\u5217\u4E00\u5F8B\u8F93\u51FA**\u5408\u9002\u7684\u539F\u5F62**\uFF1A\u540D\u8BCD\u7528\u5355\u6570\uFF08companies\u2192company\uFF09\uFF0C\u52A8\u8BCD\u7528\u4E00\u822C\u73B0\u5728\u65F6\u539F\u5F62\uFF08running\u2192run\u3001went\u2192go\u3001Bahrainis\u2192Bahraini\uFF09\uFF0C\u5F62\u5BB9\u8BCD/\u526F\u8BCD\u7528\u539F\u7EA7\uFF08better\u2192good\uFF09\u3002\u73B0\u5728\u5206\u8BCD\uFF08-ing\uFF09\u548C\u8FC7\u53BB\u5206\u8BCD\uFF08-ed\uFF09\u4E00\u5F8B\u5148\u5224\u65AD\u5B83\u5728\u4E0A\u4E0B\u6587\u91CC\u662F\u4E0D\u662F\u52A8\u8BCD\u7528\u6CD5\uFF1A\u53EA\u8981\u662F\u52A8\u8BCD\u7528\u6CD5\uFF08\u542B\u4F5C\u5B9A\u8BED\u4F46\u8868\u793A\u52A8\u4F5C\u3001\u6784\u6210\u8FDB\u884C\u65F6\u3001\u6784\u6210\u5206\u8BCD\u77ED\u8BED\u7B49\uFF09\uFF0C\u4E00\u5F8B\u8FD8\u539F\u4E3A\u52A8\u8BCD\u539F\u5F62\uFF08dulling\u2192dull\u3001tinkering\u2192tinker\u3001swelling\u2192swell\u3001expunging\u2192expunge\uFF09\uFF1B\u53EA\u6709\u5DF2\u56FA\u5316\u4E3A\u72EC\u7ACB\u5F62\u5BB9\u8BCD\u7684\u5206\u8BCD\u624D\u4FDD\u6301\u539F\u6837\uFF08exciting\u3001interesting\u3001expected\u3001complicated\u3001advanced\uFF09\uFF0C**\u4E0D\u8981\u56E0\u4E3A -ing \u5F62\u5F0F\u5C31\u9ED8\u8BA4\u5B83\u662F\u5F62\u5BB9\u8BCD**\uFF1B\u72EC\u7ACB\u540D\u8BCD\uFF08savings\u3001belongings\uFF09\u4FDD\u6301\uFF1B\u97F3\u6807\u5FC5\u987B\u7ED9\u56FD\u9645\u97F3\u6807\uFF08IPA\uFF0C\u7528\u659C\u6760\u5305\u4F4F\uFF0C\u5982 /r\u028Cn/\uFF0C\u6309\u539F\u5F62\u7ED9\uFF09\uFF0C\u6BCF\u4E2A\u8BCD\u90FD\u8981\u6709\uFF1B\u8BCD\u6027\u7528 v./n./adj./prep. \u7B49\u7F29\u5199**\u4E14\u4E0D\u8BB8\u7559\u7A7A**\uFF0C**\u6309\u8FD9\u4E2A\u8BCD\u5728\u4E0A\u4E0B\u6587\u91CC\u7684\u5B9E\u9645\u7528\u6CD5\u5B9A**\u2014\u2014\u540C\u4E00\u4E2A\u8BCD\u5728\u53E5\u4E2D\u4F5C\u52A8\u8BCD\u5C31\u5199 v.\uFF0C\u4E0D\u8981\u7167\u6284\u8BCD\u5178\u8BCD\u5934\u7684\u9996\u4E2A\u8BCD\u6027\uFF08\u4F8B\uFF1Arival \u5728 "\u2026to rival America's" \u91CC\u662F\u52A8\u8BCD\uFF0C\u5C31\u5199 v. +\u300C\u4E0E\u2026\u5339\u654C\u300D+ rival sb/sth\uFF0C\u4E0D\u8981\u5199 n. \u5BF9\u624B\uFF09\uFF1B**\u8BCD\u6027\u3001\u4E2D\u6587\u542B\u4E49\u3001\u7528\u6CD5/\u642D\u914D\u3001\u4F8B\u53E5\u3001\u82F1\u6587\u91CA\u4E49\u8FD9\u4E94\u6837\u5FC5\u987B\u540C\u5C5E\u4E00\u4E2A\u4E49\u9879**\uFF0C\u4E0D\u8BB8\u628A\u540D\u8BCD\u7684\u91CA\u4E49\u914D\u52A8\u8BCD\u7684\u642D\u914D\uFF1B\u4E2D\u6587\u542B\u4E49\u7528**\u8BCD\u5178\u5F0F\u7B80\u77ED\u91CA\u4E49**\uFF08\u6838\u5FC3\u4E49\uFF0C\u6BCF\u4E2A\u4E49\u9879 \u22648 \u5B57\u3001\u6700\u591A 2 \u4E2A\u4E49\u9879\uFF0C\u7528\u300C\uFF1B\u300D\u5206\u9694\uFF09\u2014\u2014**\u4E0D\u8981\u6309\u8BED\u5883\u610F\u8BD1\u6210\u957F\u53E5**\uFF0C\u8BED\u5883\u7528\u8BCD\u5C3D\u91CF\u8FD8\u539F\u6210\u8BCD\u5178\u91CC\u7684\u8BF4\u6CD5\uFF08\u4F8B\uFF1Asplinter \u5728\u8BED\u5883\u91CC\u6307"\u5206\u88C2\u51FA\u7684\u5C0F\u6D3E\u522B"\uFF0C\u5C31\u5199\u300C\u5206\u88C2\uFF1B\u5C0F\u6D3E\u522B\u300D\uFF0C\u800C\u4E0D\u662F\u6574\u53E5\u89E3\u91CA\uFF09\uFF1B\u7528\u6CD5\u6709\u591A\u6761\u7528\u300C\uFF1B\u300D\u5206\u9694\uFF0C**\u6BCF\u6761\u642D\u914D\u90FD\u8981\u5E26\u7B80\u77ED\u4E2D\u6587**\uFF08\u683C\u5F0F\uFF1A\u642D\u914D \u2014 \u4E2D\u6587\uFF0C\u5982 run out \u2014 \u7528\u5B8C\uFF1Brun a business \u2014 \u7ECF\u8425\u516C\u53F8\uFF09\uFF1B\u4F8B\u53E5\u8981\u77ED\uFF08\u226412 \u8BCD\uFF09\u3001\u53EA\u4F53\u73B0\u8BE5\u4E49\u9879\u3001\u5E26\u5178\u578B\u642D\u914D\uFF0C\u82F1\u6587\u548C\u4E2D\u6587\u7528\u300C \u2014 \u300D\u5206\u9694\uFF1B\u82F1\u6587\u91CA\u4E49\u7528\u5B66\u4E60\u8005\u8BCD\u5178\u98CE\u683C\u7684\u4E00\u53E5\u8BDD\uFF08\u7528\u7B80\u5355\u82F1\u6587\u89E3\u91CA\uFF0C\u4E0D\u8981\u7167\u6284\u4E2D\u6587\uFF09\uFF1B\u786E\u5B9E\u6CA1\u628A\u63E1\u7684\u624D\u7559\u7A7A\uFF0C\u4E0D\u8981\u7F16\u9020\u3002
\u793A\u4F8B\uFF1A
running | /r\u028Cn/ | v. | \u8DD1\u6B65 | run out\uFF1Brun a business | I run every day. \u2014 \u6211\u6BCF\u5929\u8DD1\u6B65\u3002 | to move quickly on foot
\u5355\u8BCD\u4E0E\u4E0A\u4E0B\u6587\uFF1A
${lines}`;
}
function buildExamplePrompt(entries) {
  const lines = entries.map((e) => e.meaning ? `- ${e.word}\uFF08\u542B\u4E49\uFF1A${e.meaning}\uFF09` : `- ${e.word}`).join("\n");
  return `${HEADER}
\u4E0B\u9762\u6BCF\u4E2A\u5355\u8BCD\u7ED9\u4E86\u4E2D\u6587\u542B\u4E49\u3002\u8BF7\u4E3A\u6BCF\u4E2A\u8BCD\u5199 1\u20132 \u4E2A**\u597D\u4F8B\u53E5**\uFF08\u82F1\u6587 + \u4E2D\u6587\uFF09\uFF0C\u8981\u6C42\uFF1A
- **\u77ED**\uFF1A\u6BCF\u53E5\u4E0D\u8D85\u8FC7 12 \u4E2A\u8BCD\uFF0C\u8BED\u6CD5\u7B80\u5355\uFF0C\u8BFB\u4E00\u904D\u5C31\u61C2\uFF1B
- **\u53EA\u8003\u4E00\u4E2A\u8BCD**\uFF1A\u9664\u4E86\u76EE\u6807\u8BCD\uFF0C\u53E5\u4E2D\u5176\u4F59\u8BCD\u90FD\u8981\u662F\u5E38\u89C1\u8BCD\uFF08\u522B\u585E\u522B\u7684\u751F\u8BCD\uFF0C\u8FD9\u5C31\u662F "i+1"\uFF09\uFF1B
- **\u7528\u5BF9\u4E49\u9879**\uFF1A\u5FC5\u987B\u4F53\u73B0\u300C\u542B\u4E49\u300D\u91CC\u7ED9\u7684\u90A3\u4E2A\u610F\u601D\uFF0C\u4E0D\u8981\u7528\u522B\u7684\u4E49\u9879\uFF1B
- **\u7ED9\u642D\u914D**\uFF1A\u4F18\u5148\u7528\u8BE5\u8BCD\u6700\u5E38\u89C1\u7684\u642D\u914D / \u53E5\u578B\uFF08\u52A8\u8BCD\u5E26\u5178\u578B\u5BBE\u8BED\u6216\u4ECB\u8BCD\uFF1B\u540D\u8BCD\u914D\u5E38\u89C1\u52A8\u8BCD/\u4ECB\u8BCD\uFF1B\u5F62\u5BB9\u8BCD\u914D\u5178\u578B\u540D\u8BCD\uFF09\uFF1B
- **\u5177\u4F53\u771F\u5B9E**\uFF1A\u50CF\u771F\u5B9E\u573A\u666F\u91CC\u8BF4\u51FA\u7684\u4E00\u53E5\u8BDD\uFF0C\u4E0D\u8981\u7A7A\u6D1E\u4F8B\u53E5\uFF08\u5982 "This is a run."\uFF09\uFF1B
- \u53E5\u4E2D\u5FC5\u987B**\u51FA\u73B0\u8BE5\u8BCD\u7684\u81EA\u7136\u8BCD\u5F62**\uFF08\u539F\u5F62\u6216\u5B83\u7684\u5C48\u6298\u5F62\u5F0F\uFF0C\u65B9\u4FBF\u4EE5\u540E\u6316\u7A7A\uFF09\u3002
\u6BCF\u4E2A\u8BCD\u8F93\u51FA\u4E00\u884C\uFF0C\u5B57\u6BB5\u7528 | \u5206\u9694\uFF0C\u987A\u5E8F\u56FA\u5B9A\uFF1A\u5355\u8BCD | \u4F8B\u53E51\u82F1 | \u4F8B\u53E51\u4E2D | \u4F8B\u53E52\u82F1 | \u4F8B\u53E52\u4E2D
\u53EA\u6709\u5728\u9700\u8981\u5C55\u793A**\u4E0D\u540C\u642D\u914D**\u65F6\u624D\u7ED9\u7B2C\u4E8C\u53E5\uFF1B\u4E2D\u6587\u8981\u81EA\u7136\u3001\u53E3\u8BED\u5316\uFF0C\u4E0D\u8981\u9010\u5B57\u76F4\u8BD1\u3002
\u4E0D\u8981\u7F16\u53F7\u3001\u4E0D\u8981\u89E3\u91CA\u3001\u4E0D\u8981\u52A0\u6807\u9898\u3002
\u793A\u4F8B\uFF1A
mitigate | The drug can mitigate the pain. | \u8FD9\u79CD\u836F\u80FD\u51CF\u8F7B\u75BC\u75DB\u3002 | We must mitigate the risks. | \u6211\u4EEC\u5FC5\u987B\u964D\u4F4E\u98CE\u9669\u3002
\u8BCD\u4E0E\u542B\u4E49\uFF1A
${lines}`;
}
function buildPhrasePrompt(entries) {
  const lines = entries.map((e) => e.meaning ? `- ${e.word}\uFF08\u542B\u4E49\uFF1A${e.meaning}\uFF09` : `- ${e.word}`).join("\n");
  return `${HEADER}
\u4E0B\u9762\u6BCF\u4E2A\u5355\u8BCD\uFF0C\u8BF7\u7ED9\u51FA\u5B83\u7684**\u5E38\u7528\u8BCD\u7EC4 / \u642D\u914D**\u548C**\u56FA\u5B9A\u4E60\u8BED**\uFF08\u6709\u5C31\u7ED9\uFF0C\u6CA1\u6709\u5C31\u5199\u300C\u65E0\u300D\uFF09\u3002
- \u8BCD\u7EC4\uFF1A\u8BE5\u8BCD\u7EC4\u6210\u7684\u5E38\u7528\u642D\u914D\u6216\u77ED\u8BED\uFF082\u20134 \u6761\uFF09\uFF0C\u5982 run out\u3001run a business\uFF1B
- \u4E60\u8BED\uFF1A\u8BE5\u8BCD\u53C2\u4E0E\u7684\u56FA\u5B9A\u4E60\u8BED / \u4FDA\u8BED\uFF080\u20132 \u6761\uFF09\uFF0C\u5982 run in the family\uFF1B\u786E\u5B9E\u6CA1\u6709\u5C31\u5199\u300C\u65E0\u300D\uFF1B
- **\u6BCF\u6761\u90FD\u8981\u5E26\u7B80\u77ED\u4E2D\u6587\u91CA\u4E49**\uFF08\u683C\u5F0F\uFF1A\u82F1\u6587 \u2014 \u4E2D\u6587\uFF0C\u5982 run out \u2014 \u7528\u5B8C\uFF09\uFF1B
- \u53EA\u653E\u8BE5\u8BCD\u771F\u5B9E\u5E38\u89C1\u7684\u8BF4\u6CD5\uFF0C\u4E0D\u8981\u4E0E\u5355\u8BCD\u672C\u8EAB\u91CD\u590D\uFF0C\u4E0D\u8981\u89E3\u91CA\uFF0C\u4E0D\u8981\u9020\u53E5\u3002
**\u6BCF\u4E2A\u8BCD\u90FD\u5FC5\u987B\u8F93\u51FA\u4E00\u884C**\uFF08\u54EA\u4E00\u7C7B\u6CA1\u6709\u5C31\u5199\u300C\u65E0\u300D\uFF0C\u4E0D\u8981\u6F0F\u884C\uFF09\u3002
\u6BCF\u4E2A\u8BCD\u8F93\u51FA\u4E00\u884C\uFF0C\u5B57\u6BB5\u7528 | \u5206\u9694\uFF0C\u987A\u5E8F\u56FA\u5B9A\uFF1A\u5355\u8BCD | \u8BCD\u7EC41\uFF1B\u8BCD\u7EC42 | \u4E60\u8BED1\uFF1B\u4E60\u8BED2
\u8BCD\u7EC4\u3001\u4E60\u8BED\u6709\u591A\u6761\u90FD\u7528\u300C\uFF1B\u300D\u5206\u9694\uFF1B\u67D0\u4E00\u7C7B\u6CA1\u6709\u5C31\u5199\u300C\u65E0\u300D\u3002
\u793A\u4F8B\uFF1A
run | run out \u2014 \u7528\u5B8C\uFF1Brun a business \u2014 \u7ECF\u8425\u516C\u53F8 | run in the family \u2014 \u5BB6\u65CF\u9057\u4F20
mrs | \u65E0 | \u65E0
\u53EA\u8F93\u51FA\u8FD9\u4E9B\u884C\uFF0C\u4E0D\u8981\u7F16\u53F7\u3001\u4E0D\u8981\u6807\u9898\u3001\u4E0D\u8981\u89E3\u91CA\u3002
\u8BCD\u4E0E\u542B\u4E49\uFF1A
${lines}`;
}
function buildGrammarMarkPrompt(entries) {
  const lines = entries.map((e) => e.meaning ? `- ${e.word}\uFF08\u542B\u4E49\uFF1A${e.meaning}\uFF09` : `- ${e.word}`).join("\n");
  return `${HEADER}
\u4E0B\u9762\u6BCF\u4E2A\u5355\u8BCD\uFF0C\u8BF7\u6309\u5B83**\u6700\u5E38\u7528\u7684\u90A3\u4E2A\u91CA\u4E49**\uFF0C\u7ED9\u51FA\u8BED\u6CD5\u6807\u8BB0\u3002\u53EF\u9009\u6807\u8BB0\uFF08\u53EA\u80FD\u4ECE\u4E0B\u9762\u6311\uFF0C\u53EF\u591A\u9009\uFF09\uFF1A
- \u540D\u8BCD\uFF1A\u53EF\u6570 / \u4E0D\u53EF\u6570\uFF08\u4E24\u79CD\u7528\u6CD5\u90FD\u6709\u5C31\u90FD\u9009\uFF09
- \u52A8\u8BCD\uFF1A\u53CA\u7269 / \u4E0D\u53CA\u7269\uFF08\u4E24\u79CD\u7528\u6CD5\u90FD\u6709\u5C31\u90FD\u9009\uFF09
- \u5F62\u5BB9\u8BCD\uFF1A\u53EF\u5206\u7EA7 / \u4E0D\u53EF\u5206\u7EA7
\u53EA\u6807\u8BE5\u8BCD**\u786E\u5B9E\u5177\u5907**\u7684\u7C7B\u522B\uFF1B\u8BE5\u8BCD\u4E0D\u662F\u540D\u8BCD/\u52A8\u8BCD/\u5F62\u5BB9\u8BCD\uFF0C\u6216\u8BE5\u7C7B\u522B\u4E0D\u9002\u7528\uFF0C\u5C31\u4E0D\u8981\u786C\u51D1\u3002
**\u6BCF\u4E2A\u8BCD\u90FD\u5FC5\u987B\u8F93\u51FA\u4E00\u884C**\uFF08\u54EA\u6015\u6CA1\u6709\u53EF\u6807\u7684\uFF0C\u4E5F\u8981\u5199\u300C\u65E0\u300D\uFF0C\u4E0D\u8981\u6F0F\u884C\uFF0C\u4E0D\u8981\u8DF3\u8FC7\u4E13\u6709\u540D\u8BCD/\u79F0\u547C\u8BED\uFF09\u3002
\u6BCF\u4E2A\u8BCD\u8F93\u51FA\u4E00\u884C\uFF0C\u5B57\u6BB5\u7528 | \u5206\u9694\uFF0C\u987A\u5E8F\u56FA\u5B9A\uFF1A\u5355\u8BCD | \u6807\u8BB01\uFF1B\u6807\u8BB02
\u591A\u4E2A\u6807\u8BB0\u7528\u300C\uFF1B\u300D\u5206\u9694\uFF1B\u6CA1\u6709\u53EF\u6807\u7684\u5C31\u5728\u7B2C\u4E8C\u683C\u5199\u300C\u65E0\u300D\u3002
\u793A\u4F8B\uFF1A
water | \u4E0D\u53EF\u6570
run | \u53EF\u6570\uFF1B\u53CA\u7269\uFF1B\u4E0D\u53CA\u7269
happy | \u53EF\u5206\u7EA7
mrs | \u65E0
\u53EA\u8F93\u51FA\u8FD9\u4E9B\u884C\uFF0C\u4E0D\u8981\u7F16\u53F7\u3001\u4E0D\u8981\u6807\u9898\u3001\u4E0D\u8981\u89E3\u91CA\u3002
\u8BCD\u4E0E\u542B\u4E49\uFF1A
${lines}`;
}
function buildTranslateAllPrompt(sentences) {
  const list = sentences.map((s) => `${s.id} | ${s.text}`).join("\n");
  return `${HEADER}
\u4E0B\u9762\u662F\u6309\u987A\u5E8F\u7F16\u53F7\u7684\u82F1\u6587\u53E5\u5B50\u3002\u8BF7\u9010\u53E5\u7FFB\u8BD1\u6210\u5730\u9053\u3001\u901A\u987A\u7684\u4E2D\u6587\uFF0C**\u6BCF\u4E2A id \u8F93\u51FA\u4E00\u884C**\uFF0C\u683C\u5F0F\u56FA\u5B9A\uFF1A
id | \u4E2D\u6587\u7FFB\u8BD1
\u8981\u6C42\uFF1Aid \u539F\u6837\u7167\u6284\u3001\u987A\u5E8F\u4E0D\u53D8\u3001\u4E0D\u5408\u5E76\u4E5F\u4E0D\u62C6\u5206\u53E5\u5B50\uFF1B\u53EA\u8F93\u51FA\u8FD9\u4E9B\u884C\uFF0C\u4E0D\u8981\u89E3\u91CA\u3001\u4E0D\u8981\u52A0\u6807\u9898\u3002
${list}`;
}
var LEVEL_DESC = {
  cet4: "\u4EE5\u300C\u5927\u5B66\u82F1\u8BED\u56DB\u7EA7\u300D\u4E3A\u57FA\u51C6\uFF08\u56DB\u7EA7\u5927\u7EB2\u4EE5\u5185\u7684\u8BCD\u4E0D\u8981\uFF09",
  cet6: "\u4EE5\u300C\u5927\u5B66\u82F1\u8BED\u516D\u7EA7\u300D\u4E3A\u57FA\u51C6\uFF08\u516D\u7EA7\u5927\u7EB2\u4EE5\u5185\u7684\u8BCD\u4E0D\u8981\uFF09",
  kaoyan: "\u4EE5\u300C\u8003\u7814\u82F1\u8BED\u300D\u5927\u7EB2\u4E3A\u57FA\u51C6",
  ielts: "\u4EE5\u300C\u521A\u5F00\u59CB\u5B66\u96C5\u601D\u300D\u4E3A\u57FA\u51C6\uFF08\u7EA6\u96C5\u601D 5.5\u20136 \u5206\uFF0C\u6838\u5FC3\u8BCD\u6C47\u7EA6 6000\uFF09",
  ielts65: "\u4EE5\u300C\u96C5\u601D 6.5 \u5206\u300D\u4E3A\u57FA\u51C6\uFF08\u6838\u5FC3\u8BCD\u6C47\u7EA6 8000\uFF09"
};
function buildAutoVocabPrompt(text, level = "cet6") {
  return `${HEADER}
\u8BF7${LEVEL_DESC[level]}\uFF0C\u4ECE\u4E0B\u9762\u8FD9\u7BC7\u6587\u7AE0\u91CC\u6311\u51FA**\u8D85\u51FA\u8BE5\u6C34\u5E73\u3001\u503C\u5F97\u67E5\u8BCD\u5B66\u4E60**\u7684\u5355\u8BCD\u3002
\u8981\u6C42\uFF1A
- \u6BCF\u4E2A\u8BCD\u8F93\u51FA**\u539F\u5F62**\uFF1A\u540D\u8BCD\u7528\u5355\u6570\u3001\u52A8\u8BCD\u7528\u4E00\u822C\u73B0\u5728\u65F6\uFF08\u5982 running\u2192run\u3001went\u2192go\uFF09\uFF1B
- \u53BB\u6389\u91CD\u590D\uFF1B\u53EA\u8F93\u51FA**\u5355\u4E2A\u5355\u8BCD**\uFF0C\u4E0D\u8981\u77ED\u8BED\u3001\u4E0D\u8981\u7F16\u53F7\u3001\u4E0D\u8981\u89E3\u91CA\u3001\u4E0D\u8981\u5206\u70B9\uFF1B
- **\u6BCF\u4E2A\u8BCD\u5355\u72EC\u4E00\u884C**\uFF08\u4E0D\u8981\u4E00\u884C\u91CC\u5199\u597D\u51E0\u4E2A\u8BCD\uFF0C\u4E5F\u4E0D\u8981\u52A0\u8BCD\u6027/\u4E2D\u6587/\u5E8F\u53F7\uFF09\uFF1B
- \u6570\u91CF\u6309\u6587\u7AE0\u957F\u5EA6\u53D6 20\u201340 \u4E2A\uFF0C\u6309\u5728\u6587\u4E2D\u51FA\u73B0\u7684\u5148\u540E\u987A\u5E8F\u3002
\u6587\u7AE0\uFF1A
${quoted(text)}`;
}
function buildConfusablePrompt(entries) {
  const lines = entries.map((e) => e.meaning ? `- ${e.word}\uFF08${e.meaning}\uFF09` : `- ${e.word}`).join("\n");
  return [
    HEADER,
    "\u4E0B\u9762\u6BCF\u4E2A\u82F1\u6587\u5355\u8BCD\uFF0C\u8BF7\u7ED9\u51FA 3 \u4E2A**\u5BB9\u6613\u6DF7\u6DC6**\u7684\u82F1\u6587\u5355\u8BCD\uFF0C\u5E76\u7ED9\u51FA\u5B83\u4EEC\u5404\u81EA\u7684\u4E2D\u6587\u91CA\u4E49\u3002",
    "\u300C\u5BB9\u6613\u6DF7\u6DC6\u300D\u6307\uFF1A\u62FC\u5199\u5F62\u8FD1\u3001\u6216\u8BFB\u97F3\u76F8\u8FD1\u3001\u6216\u8BCD\u5F62\u76F8\u4F3C\u2014\u2014\u4F46**\u542B\u4E49\u5FC5\u987B\u660E\u663E\u4E0D\u540C**\u3002",
    "",
    "\u52A1\u5FC5\u9075\u5B88\uFF1A",
    "- \u5E72\u6270\u8BCD\u7684\u91CA\u4E49**\u7EDD\u4E0D\u80FD**\u662F\u539F\u8BCD\u542B\u4E49\u7684\u540C\u4E49\u8BCD / \u8FD1\u4E49\u8BCD\uFF0C\u4E5F\u4E0D\u80FD\u662F\u539F\u8BCD\u610F\u601D\u7684\u53E6\u4E00\u79CD\u8BF4\u6CD5\uFF08\u5426\u5219\u505A\u9009\u62E9\u9898\u4F1A\u51FA\u73B0\u591A\u4E2A\u6B63\u786E\u7B54\u6848\uFF09\u3002",
    "- 3 \u4E2A\u5E72\u6270\u8BCD\u7684\u91CA\u4E49\u4E4B\u95F4\u4E5F\u8981**\u4E92\u4E0D\u76F8\u540C\u3001\u533A\u5206\u5EA6\u9AD8**\uFF08\u4E0D\u8981\u51FA\u73B0\u300C\u5FAE\u8C03\u300D\u300C\u5FAE\u8C03\uFF0C\u8C03\u6574\u300D\u8FD9\u79CD\u51E0\u4E4E\u540C\u4E49\u7684\uFF09\u3002",
    "- \u91CA\u4E49\u8981**\u7B80\u77ED\u3001\u5355\u4E00**\uFF08\u4E00\u4E2A\u4E49\u9879\u5373\u53EF\uFF09\uFF0C\u4E0D\u8981\u7528\u9017\u53F7\u7F57\u5217\u591A\u4E2A\u8FD1\u4E49\u8BF4\u6CD5\u3002",
    "- \u5FC5\u987B\u662F\u771F\u5B9E\u5B58\u5728\u7684\u82F1\u8BED\u5355\u8BCD\uFF0C\u4E14\u4E0D\u662F\u539F\u8BCD\u672C\u8EAB\u3002",
    "",
    "\u6BCF\u4E2A\u8BCD\u8F93\u51FA\u4E00\u884C\uFF0C\u683C\u5F0F\u56FA\u5B9A\uFF1A",
    "\u539F\u8BCD | \u6613\u6DF7\u8BCD1:\u91CA\u4E491 ; \u6613\u6DF7\u8BCD2:\u91CA\u4E492 ; \u6613\u6DF7\u8BCD3:\u91CA\u4E493",
    "",
    "\u793A\u4F8B\uFF1A",
    "adapt | adopt:\u6536\u517B ; adept:\u719F\u7EC3\u7684 ; adrift:\u6F02\u6D6E\u7684",
    "\uFF08\u53CD\u4F8B\uFF1Aadapt | adjust:\u8C03\u6574 \u2014\u2014 adjust \u4E0E adapt \u542B\u4E49\u592A\u8FD1\uFF0C\u4E0D\u8981\u8FD9\u6837\uFF09",
    "",
    "\u5355\u8BCD\uFF1A",
    lines
  ].join("\n");
}
function buildLemmaPrompt(entries) {
  const lines = entries.map((e) => e.context ? `- ${e.word}  \uFF08\u8BED\u5883\uFF1A${e.context}\uFF09` : `- ${e.word}`).join("\n");
  return [
    HEADER,
    "\u4E0B\u9762\u6BCF\u4E2A\u82F1\u6587\u5355\u8BCD\uFF0C\u8BF7\u6839\u636E\u5B83\u51FA\u73B0\u7684\u8BED\u5883\uFF0C\u5224\u65AD\u5B83\u5728\u8BCD\u5178\u91CC\u7684**\u539F\u5F62\uFF08lemma\uFF09**\u5E76\u8F93\u51FA\u3002",
    "\u89C4\u5219\uFF1A",
    "- \u52A8\u8BCD\u4E00\u5F8B\u8FD8\u539F\u4E3A\u4E0D\u5B9A\u5F0F\uFF08saw\u2192see\u3001went\u2192go\u3001running\u2192run\uFF09\uFF1B",
    "- \u540D\u8BCD\u8FD8\u539F\u4E3A\u5355\u6570\uFF08companies\u2192company\u3001analyses\u2192analysis\u3001children\u2192child\uFF09\uFF1B",
    "- \u5F62\u5BB9\u8BCD / \u526F\u8BCD\u8FD8\u539F\u4E3A\u539F\u7EA7\uFF08better\u2192good\u3001worse\u2192bad\uFF09\uFF1B",
    "- \u6CE8\u610F\u533A\u5206\u540C\u5F62\u4E0D\u540C\u8BCD\uFF1Asaw\uFF08\u770B\u89C1\u2192see / \u952F\u5B50\u2192saw\uFF09\u3001found\uFF08\u627E\u5230\u2192find / \u521B\u5EFA\u2192found\uFF09\u3001left\uFF08\u79BB\u5F00\u2192leave / \u5DE6\u8FB9\u2192left\uFF09\uFF0C\u6309**\u8BED\u5883**\u5224\u65AD\uFF1B",
    "- \u5DF2\u7ECF\u662F\u539F\u5F62\u5C31\u539F\u6837\u8FD4\u56DE\u3002",
    "",
    "**\u6700\u91CD\u8981\u7684\u4E00\u6761\uFF1A\u52A0\u4E86\u524D\u7F00 / \u540E\u7F00\u6784\u6210\u7684\u53E6\u4E00\u4E2A\u8BCD\uFF0C\u4E0D\u662F\u8BCD\u5F62\u53D8\u5316\uFF0C\u5FC5\u987B\u539F\u6837\u8FD4\u56DE\uFF0C\u4E0D\u8981\u8FD8\u539F\u3002**",
    "- \u5426\u5B9A\u3001\u53CD\u4E49\u524D\u7F00 un- / in- / im- / ir- / il- / dis- / non- / anti- / mis- \u9020\u51FA\u7684\u662F**\u72EC\u7ACB\u7684\u8BCD**\uFF1A",
    "  unchallenged \u2192 unchallenged\uFF08**\u4E0D\u662F** challenge\uFF09\u3001unarticulated \u2192 unarticulated\uFF08**\u4E0D\u662F** articulate\uFF09\u3001",
    "  inarticulate \u2192 inarticulate\uFF08**\u4E0D\u662F** articulate\uFF09\u3001discouraged \u2192 discouraged\uFF08**\u4E0D\u662F** courage\uFF09\u3001nonviolent \u2192 nonviolent\uFF1B",
    "- \u540E\u7F00\u6D3E\u751F\u7684\u4E5F\u4E00\u6837\uFF1Aquickly \u2192 quickly\u3001teacher \u2192 teacher\uFF08**\u4E0D\u662F** teach\uFF09\u3001kindness \u2192 kindness\u3001creation \u2192 creation\uFF1B",
    "- \u53EA\u5904\u7406 -s / -es / -ies / -ed / -ing / -er / -est \u8FD9\u7C7B**\u5C48\u6298**\u53D8\u5316\uFF0C\u4EE5\u53CA\u4E0D\u89C4\u5219\u5F62\u3002",
    "  \u5224\u65AD\u4E0D\u4E86\u5C31\u539F\u6837\u8FD4\u56DE\uFF1B\u5B81\u53EF\u8FD4\u56DE\u539F\u8BCD\uFF0C\u4E5F\u4E0D\u8981\u628A\u53E6\u4E00\u4E2A\u8BCD\u7684\u539F\u5F62\u585E\u8FDB\u6765\u3002",
    "",
    "\u6BCF\u4E2A\u8BCD\u8F93\u51FA\u4E00\u884C\uFF0C\u683C\u5F0F\u56FA\u5B9A\uFF1A",
    "\u539F\u8BCD\u5F62 | \u539F\u5F62",
    "\u53EA\u8F93\u51FA\u8FD9\u4E9B\u884C\uFF0C\u4E0D\u8981\u89E3\u91CA\u3001\u4E0D\u8981\u6807\u9898\u3001\u4E0D\u8981\u7F16\u53F7\u3002",
    "",
    "\u5355\u8BCD\u4E0E\u8BED\u5883\uFF1A",
    lines
  ].join("\n");
}
function buildPosPrompt(entries) {
  const lines = entries.map((e) => e.context ? `- ${e.word}  \uFF08\u8BED\u5883\uFF1A${e.context}\uFF09` : `- ${e.word}`).join("\n");
  return [
    HEADER,
    "\u8BF7\u9488\u5BF9\u4E0B\u9762\u6BCF\u4E2A\u5355\u8BCD / \u77ED\u8BED\u91CC\u7684 **-ing \u6216 -ed \u5F62\u5F0F**\uFF0C\u660E\u786E\u5224\u65AD\u5B83\u5728\u5F53\u524D\u8BED\u5883\u4E2D\u5177\u4F53\u5C5E\u4E8E\u54EA\u4E00\u7C7B\uFF0C",
    "\u4E0D\u8981\u53EA\u8BF4\u300C\u53EF\u4EE5\u7406\u89E3\u4E3A\u2026\u2026\u300D\u6216\u300C\u76F8\u5F53\u4E8E\u2026\u2026\u300D\u3002\u9010\u4E2A\u6309\u4EE5\u4E0B\u8981\u6C42\u5206\u6790\uFF1A",
    "1. \u5148\u7ED9\u51FA\u5B83\u5728\u8BCD\u5178\u91CC\u7684\u539F\u5F62\uFF08lemma\uFF09\u3002**\u53EA\u505A\u5C48\u6298\u8FD8\u539F\uFF0C\u4E0D\u505A\u6D3E\u751F\u8FD8\u539F**\uFF1A",
    "   \u52A0\u524D\u7F00 / \u540E\u7F00\u6784\u6210\u7684\u53E6\u4E00\u4E2A\u8BCD\uFF0C\u539F\u5F62\u5C31\u662F\u5B83\u81EA\u5DF1 \u2014\u2014",
    "   unchallenged \u7684\u539F\u5F62\u662F unchallenged\uFF08**\u4E0D\u662F** challenge\uFF09\uFF0Cunarticulated \u7684\u662F unarticulated\uFF08**\u4E0D\u662F** articulate\uFF09\uFF0C",
    "   inarticulate \u7684\u662F inarticulate\uFF08**\u4E0D\u662F** articulate\uFF09\uFF0Cnonviolent \u7684\u662F nonviolent\uFF1B",
    "2. \u660E\u786E\u5B83\u7684\u8BED\u6CD5\u8EAB\u4EFD\uFF0C\u5FC5\u987B\u4ECE\u4E0B\u5217\u7C7B\u522B\u4E2D\u9009\u4E00\u4E2A\u5E76\u8BF4\u660E\u7406\u7531\uFF1A",
    "   - \u8C13\u8BED\u52A8\u8BCD",
    "   - \u975E\u8C13\u8BED\u52A8\u8BCD\uFF08\u4E0D\u5B9A\u5F0F / \u52A8\u540D\u8BCD / \u73B0\u5728\u5206\u8BCD / \u8FC7\u53BB\u5206\u8BCD\uFF09",
    "   - \u5206\u8BCD\u6784\u6210\u7684\u72EC\u7ACB\u5F62\u5BB9\u8BCD",
    "   - \u5DF2\u7ECF\u56FA\u5316\u4E3A\u72EC\u7ACB\u5F62\u5BB9\u8BCD\u7684\u5206\u8BCD",
    "   - \u540D\u8BCD",
    "   - \u5176\u4ED6\uFF08\u8BF7\u5177\u4F53\u8BF4\u660E\uFF09",
    "3. \u8BF4\u660E\u5B83\u5728\u5F53\u524D\u8BED\u5883\u4E2D\u7684\u5177\u4F53\u542B\u4E49\uFF08\u4E0D\u8981\u53EA\u7ED9\u8BCD\u5178\u4E49\uFF09\u3002",
    "4. \u8BF4\u660E\u5B83\u4FEE\u9970\u54EA\u4E2A\u8BCD\uFF0C\u6216\u5728\u53E5\u4E2D\u5145\u5F53\u4EC0\u4E48\u6210\u5206\uFF08\u4E3B\u8BED / \u5B9A\u8BED / \u72B6\u8BED / \u8865\u8BED\u7B49\uFF09\u3002",
    "5. \u5982\u679C\u5C5E\u4E8E\u300C\u5206\u8BCD\u4F5C\u5B9A\u8BED\u300D\uFF0C\u5FC5\u987B\u8FDB\u4E00\u6B65\u8BF4\u660E\uFF1A\u73B0\u5728\u5206\u8BCD\u8FD8\u662F\u8FC7\u53BB\u5206\u8BCD\u3001\u4E3B\u52A8\u8FD8\u662F\u88AB\u52A8\u3001\u8FDB\u884C\u8FD8\u662F\u5B8C\u6210\u3001\u76F8\u5F53\u4E8E\u54EA\u4E2A\u5B9A\u8BED\u4ECE\u53E5\u3002",
    "6. \u5982\u679C\u5B83\u5DF2\u56FA\u5316\u4E3A\u72EC\u7ACB\u5F62\u5BB9\u8BCD\uFF0C\u5FC5\u987B\u7ED9\u51FA\u8BC1\u636E\u6216\u5E38\u89C1\u8BCD\u5178\u6807\u6CE8\uFF0C\u4E0D\u80FD\u4EC5\u51ED -ing/-ed \u5F62\u5F0F\u5C31\u5224\u5B9A\u4E3A\u5F62\u5BB9\u8BCD\u3002",
    "\u6700\u540E\u7528\u4E00\u53E5\u8BDD\u603B\u7ED3\u6700\u51C6\u786E\u7684\u8BCD\u6027\u6807\u6CE8\u3002",
    "",
    "\u8F93\u51FA\u683C\u5F0F\u56FA\u5B9A\uFF08\u6BCF\u884C\u4E00\u6761\uFF0C\u5B57\u6BB5\u7528 | \u5206\u9694\uFF0C\u5171 8 \u5217\uFF09\uFF1A",
    "\u539F\u5F62 | \u5F53\u524D\u5F62\u5F0F | \u5F53\u524D\u8BCD\u6027 | \u8BED\u6CD5\u8EAB\u4EFD | \u4FEE\u9970\u5BF9\u8C61/\u53E5\u5B50\u6210\u5206 | \u5177\u4F53\u542B\u4E49 | \u5224\u65AD\u7406\u7531 | \u6700\u51C6\u786E\u8BCD\u6027\u6807\u6CE8",
    "\u793A\u4F8B\uFF1A",
    "slide | sliding | adj. | \u73B0\u5728\u5206\u8BCD\u8F6C\u5316\u6765\u7684\u5F62\u5BB9\u8BCD\uFF0C\u4F5C\u5B9A\u8BED | \u4FEE\u9970 oil prices | \u6301\u7EED\u4E0B\u8DCC\u7684 | \u8868\u793A\u4E3B\u52A8\u3001\u8FDB\u884C\u4E2D\u7684\u72B6\u6001\uFF0C\u76F8\u5F53\u4E8E oil prices that are sliding | adj.\uFF08\u5206\u8BCD\u5F62\u5BB9\u8BCD\uFF09",
    "\u53EA\u8F93\u51FA\u8FD9\u4E9B\u884C\uFF0C\u4E0D\u8981\u89E3\u91CA\u3001\u4E0D\u8981\u6807\u9898\u3001\u4E0D\u8981\u7F16\u53F7\u3002",
    "",
    "\u5355\u8BCD\u4E0E\u8BED\u5883\uFF1A",
    lines
  ].join("\n");
}

// src/core/analyzerParse.ts
init_document();
init_vocab();
init_vocabConfusables();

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

// src/core/analyzerParse.ts
function cleanVocabWord(raw) {
  let w = raw.replace(/[*_`]/g, "").trim();
  w = w.replace(/^[-–•·\s]*\d+\s*[).、]?\s*/, "");
  w = w.replace(/^[-–•·\s]+/, "");
  w = w.split(/[\s—–:：,，;；(（\[【"“”|/]+/)[0] ?? "";
  w = w.replace(/[^A-Za-z'\-].*$/u, "");
  return w.trim();
}
function parseWordList(raw) {
  const out = [];
  for (const part of raw.split(/[,，、;；\n]+/)) {
    const w = part.replace(/^[\s\-*•\d.]+/, "").replace(/[.。!！?？"“”]+$/, "").trim();
    if (w && !out.includes(w)) out.push(w);
  }
  return out;
}
function parseExample(raw) {
  const parts = raw.split(/\s+[—–-]\s+/);
  if (parts.length >= 2) {
    return { text: cleanExampleText(parts[0]), translation: cleanExampleText(parts.slice(1).join(" \u2014 ")) };
  }
  return { text: cleanExampleText(raw) };
}
var HEADER_FIRST = /* @__PURE__ */ new Set(["\u5355\u8BCD", "\u8BCD\u8BED", "\u539F\u5F62", "\u5355\u8BCD/\u539F\u5F62"]);
var HEADER_PHONETIC = /* @__PURE__ */ new Set(["\u97F3\u6807", "\u56FD\u9645\u97F3\u6807", "phonetic", "ipa"]);
function parseLookupTable(raw) {
  const words = [];
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || /^[|\-\s:]+$/.test(trimmed)) continue;
    const hadLead = /^[|｜]/.test(trimmed);
    const hadTrail = /[|｜]$/.test(trimmed);
    const cols = trimmed.split(/[|｜]/).map((c) => c.trim());
    if (hadLead && cols[0] === "") cols.shift();
    if (hadTrail && cols[cols.length - 1] === "") cols.pop();
    if (cols.length < 2) continue;
    const c0 = (cols[0] ?? "").toLowerCase();
    const c1 = (cols[1] ?? "").toLowerCase();
    if (HEADER_PHONETIC.has(c1) || HEADER_FIRST.has(c0)) continue;
    let [word, phonetic, partOfSpeech, meaning, usage, example, definition] = cols;
    if (!word) continue;
    if (!phonetic) {
      const m = word.match(/^(.+?)\s+(\/.+)$/) ?? word.match(/^(.+?)\s+(\[.+\])$/);
      if (m) {
        word = m[1].trim();
        phonetic = m[2].trim();
      }
    }
    words.push({
      word,
      phonetic: phonetic || void 0,
      partOfSpeech: partOfSpeech || void 0,
      meaning: meaning || void 0,
      definition: definition || void 0,
      usage: usage ? splitList(usage) : void 0,
      examples: example ? [parseExample(example)] : void 0
    });
  }
  return words;
}
function normalizeJson(value) {
  if (Array.isArray(value)) {
    const words = value.filter((v) => !!v && typeof v === "object" && "word" in v);
    const sents = value.filter(
      (v) => !!v && typeof v === "object" && ("sentenceId" in v || "id" in v && "translation" in v)
    );
    if (sents.length) {
      return {
        sentences: sents.map((s) => ({ sentenceId: s.sentenceId ?? s.id ?? "", translation: s.translation }))
      };
    }
    return { words };
  }
  if (value && typeof value === "object") {
    const obj = value;
    if (obj.word) return { words: [obj] };
    const out = {};
    if (Array.isArray(obj.words)) out.words = obj.words;
    if (Array.isArray(obj.sentences)) out.sentences = obj.sentences;
    return out;
  }
  return {};
}
function parseAnalysis(raw) {
  const text = raw.trim();
  if (!text) return {};
  if (text.startsWith("{") || text.startsWith("[")) {
    try {
      return normalizeJson(JSON.parse(text));
    } catch {
    }
  }
  const sentences = parseTranslationTable(text);
  if (sentences.length) return { sentences };
  const words = parseLookupTable(text);
  if (words.length) return { words };
  return {};
}
function applyToSentence(sentence, task, raw) {
  const text = raw.trim();
  if (!text) return sentence;
  if (task === "translate") return { ...sentence, translation: text };
  if (task === "grammar") return { ...sentence, grammarNote: text };
  if (task === "collocations") {
    return { ...sentence, collocations: [.../* @__PURE__ */ new Set([...sentence.collocations, ...splitList(text)])] };
  }
  if (task === "extract_vocab") {
    return { ...sentence, vocab: [.../* @__PURE__ */ new Set([...sentence.vocab, ...parseWordList(text)])] };
  }
  return sentence;
}
function exampleHasWord(text, word) {
  const lemma = lemmaOf(word);
  const w = word.trim().toLowerCase();
  if (!w) return true;
  return wordSpans(text).some((s) => {
    const t = s.text.toLowerCase();
    return t === w || !!lemma && lemmaOf(s.text) === lemma;
  });
}
function parsePhraseTable(raw) {
  const out = [];
  const none = /^(无|没有|不适用|none|n\/a|nil|空|-|—|–)$/i;
  for (const line of raw.split("\n")) {
    const t = line.trim();
    if (!t || /^[|\-\s:]+$/.test(t)) continue;
    const cols = t.split(/[|｜]/).map((c) => c.trim());
    if (cols.length < 2) continue;
    const word = cols[0].replace(/^[\-*•\d.、\s]+/, "").trim();
    if (!word || /^(单词|word)$/i.test(word)) continue;
    const phrases = cols[1] && !none.test(cols[1]) ? splitList(cols[1]) : [];
    const idioms = cols[2] && !none.test(cols[2]) ? splitList(cols[2]) : [];
    out.push({ word, phrases, idioms });
  }
  return out;
}
var MARK_ALIASES = {
  \u53EF\u6570\u540D\u8BCD: "\u53EF\u6570",
  countable: "\u53EF\u6570",
  "\u4E0D\u53EF\u6570\u540D\u8BCD": "\u4E0D\u53EF\u6570",
  uncountable: "\u4E0D\u53EF\u6570",
  noncount: "\u4E0D\u53EF\u6570",
  \u53CA\u7269\u52A8\u8BCD: "\u53CA\u7269",
  transitive: "\u53CA\u7269",
  vt: "\u53CA\u7269",
  \u4E0D\u53CA\u7269\u52A8\u8BCD: "\u4E0D\u53CA\u7269",
  intransitive: "\u4E0D\u53CA\u7269",
  vi: "\u4E0D\u53CA\u7269",
  gradable: "\u53EF\u5206\u7EA7",
  ungradable: "\u4E0D\u53EF\u5206\u7EA7",
  "non-gradable": "\u4E0D\u53EF\u5206\u7EA7"
};
function normalizeMark(raw) {
  const t = raw.trim();
  if (!t) return null;
  if (GRAMMAR_MARKS.includes(t)) return t;
  const key = t.toLowerCase().replace(/\s+/g, "");
  if (GRAMMAR_MARKS.includes(key)) return key;
  return MARK_ALIASES[key] ?? null;
}
function parseGrammarMarkTable(raw) {
  const out = [];
  for (const line of raw.split("\n")) {
    const t = line.trim();
    if (!t || /^[|\-\s:]+$/.test(t)) continue;
    const cols = t.split(/[|｜]/).map((c) => c.trim());
    if (cols.length < 2) continue;
    const word = cols[0].replace(/^[\-*•\d.、\s]+/, "").trim();
    if (!word || /^(单词|word)$/i.test(word)) continue;
    const marks = /^(无|没有|不适用|none|n\/a|nil|空|-|—|–)$/i.test(cols[1]) ? [] : (() => {
      const picked = [];
      for (const part of cols[1].split(/[;；,，、\s/]+/)) {
        const m = normalizeMark(part);
        if (m && !picked.includes(m)) picked.push(m);
      }
      return picked;
    })();
    out.push({ word, marks });
  }
  return out;
}
function parseExampleTable(raw) {
  const out = [];
  for (const line of raw.split("\n")) {
    const t = line.trim();
    if (!t || /^[|\-\s:]+$/.test(t)) continue;
    const cols = t.split(/[|｜]/).map((c) => c.trim());
    if (cols.length < 3) continue;
    const word = cols[0].replace(/^[\-*•\d.、\s]+/, "").trim();
    if (!word || /^(单词|word)$/i.test(word)) continue;
    const examples = [];
    for (let i = 1; i + 1 < cols.length; i += 2) {
      const en = cleanExampleText(cols[i]);
      const zh = cleanExampleText(cols[i + 1]);
      if (!en) continue;
      if (en.split(/\s+/).length > 30) continue;
      if (examples.some((e) => e.text.toLowerCase() === en.toLowerCase())) continue;
      examples.push(zh ? { text: en, translation: zh } : { text: en });
    }
    if (!examples.length) continue;
    const withWord = examples.filter((e) => exampleHasWord(e.text, word));
    out.push({ word, examples: withWord.length ? withWord : examples });
  }
  return out;
}
function parseTranslationTable(raw) {
  const out = [];
  for (const line of raw.split("\n")) {
    const t = line.trim();
    if (!t || /^[|\-\s:]+$/.test(t)) continue;
    const i = t.search(/[|｜]/);
    if (i < 0) continue;
    const id = t.slice(0, i).replace(/[`*\s]/g, "");
    const translation = t.slice(i + 1).replace(/^[|｜\s]+/, "").trim();
    if (/^s\d+$/i.test(id) && translation) out.push({ sentenceId: id, translation });
  }
  return out;
}
function parseConfusables(raw) {
  const out = [];
  for (const line of raw.split("\n")) {
    const t = line.trim().replace(/^[-*•\d.、\s]+/, "");
    if (!t) continue;
    const i = t.search(/[|｜]/);
    if (i < 0) continue;
    const word = t.slice(0, i).trim();
    if (!word || /原词|易混|单词|word/i.test(word)) continue;
    const confusables = [];
    for (const part of t.slice(i + 1).split(/[;；]/)) {
      const p = part.trim();
      if (!p) continue;
      const m = p.match(/^(.+?)\s*[:：]\s*(.+)$/);
      const candidate = cleanConfusableWord(m ? m[1] : p, word);
      if (!candidate) continue;
      if (confusables.some((c) => c.word.toLowerCase() === candidate.toLowerCase())) continue;
      const meaning = m ? cleanGloss(m[2]) : "";
      confusables.push(meaning ? { word: candidate, meaning } : { word: candidate });
    }
    if (confusables.length) out.push({ word, confusables });
  }
  return out;
}
function parseLemmaTable(raw) {
  const out = [];
  for (const line of raw.split("\n")) {
    const t = line.trim().replace(/^[-*•\d.、\s]+/, "");
    if (!t) continue;
    const i = t.search(/[|｜]/);
    if (i < 0) continue;
    const from = t.slice(0, i).trim();
    if (!from || /原词形|原形|单词|word/i.test(from)) continue;
    const to = t.slice(i + 1).replace(/^[|｜\s]+/, "").trim().split(/[\s（(,，;；]/)[0];
    if (!to) continue;
    out.push({ from, to });
  }
  return out;
}
function parsePosTable(raw) {
  const out = [];
  for (const line of raw.split("\n")) {
    const t = line.trim().replace(/^[-*•\d.、\s]+/, "");
    if (!t) continue;
    const cols = t.split(/[|｜]/).map((c) => c.trim());
    if (cols.length < 8) continue;
    const [lemma, surface, pos, syntax, role, meaning, reason, label] = cols;
    if (!lemma || !surface) continue;
    if (/原形|当前形式|lemma/i.test(lemma)) continue;
    out.push({ lemma, surface, pos, syntax, role, meaning, reason, label });
  }
  return out;
}

// src/core/aiTodos.ts
init_entryKind();
init_vocab();
var LOOKUP_CHUNK = 30;
var SENTENCE_CHUNK = 6;
var EXAMPLE_MAX = 30;
var PHRASE_MAX = 30;
var CONTEXT_MAX = 30;
var LEMMA_MAX = 100;
var POS_MAX = 60;
var MARK_MAX = 30;
function chunk(items, size) {
  if (size <= 0) return items.length ? [items] : [];
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
function hasIngEd(s) {
  return s.split(/\s+/).some((t) => /(ing|ed)$/i.test(t));
}
function pickTodoBase(input) {
  return (input.scope === "article" ? input.articleWords : input.items).filter(isWordEntry);
}
function pickNeedInfo(base) {
  return base.filter((it) => {
    if (it.fieldSources?.meaning === "manual") return false;
    if (!it.meaning) return true;
    return it.status === "unqueried" && !it.phonetic;
  });
}
function lookupChunks(base) {
  return chunk(pickNeedInfo(base), LOOKUP_CHUNK);
}
function pickConfusable(base) {
  return base.filter((it) => it.meaning && !it.confusables?.length);
}
function confusableChunks(base, batchSize) {
  const todo = pickConfusable(base);
  const size = batchSize > 0 ? batchSize : todo.length || 1;
  return chunk(todo, size);
}
function pickExamples(base) {
  return base.filter((it) => it.meaning && needsAiExamples(it));
}
function exampleChunks(base) {
  return chunk(pickExamples(base), EXAMPLE_MAX);
}
function pickPhrases(base) {
  return base.filter((it) => it.meaning && it.phrases === void 0);
}
function phraseChunks(base) {
  return chunk(pickPhrases(base), PHRASE_MAX);
}
function pickContextLookup(base, articleId) {
  return base.filter((it) => it.meaning && (it.contexts ?? []).some((c) => c.fileName === articleId && !c.meaning));
}
function contextChunks(base, articleId) {
  return chunk(pickContextLookup(base, articleId), CONTEXT_MAX);
}
function pickLemmas(base) {
  return base.filter((it) => normalizeWord(it.word) !== it.lemma).slice(0, LEMMA_MAX);
}
function pickPos(base) {
  return base.filter((it) => (hasIngEd(it.word) || normalizeWord(it.word) !== it.lemma) && !it.note.includes("\u8FA8\u6790")).slice(0, POS_MAX);
}
function pickMarks(base) {
  return base.filter((it) => it.meaning && isMarkablePos(it.partOfSpeech) && it.grammarMarks === void 0);
}
function markChunks(base) {
  return chunk(pickMarks(base), MARK_MAX);
}
function sentenceChunks(items) {
  return chunk(items, SENTENCE_CHUNK);
}

// src/core/aiJobTypes.ts
var AI_JOB_TASKS = [
  "lookup",
  "translate",
  "auto_vocab",
  "confusable",
  "example",
  "phrase",
  "lemma",
  "pos",
  "grammar_mark",
  "listening",
  "language",
  "golden",
  "imitation",
  "feedback"
];
function isAiJobTask(value) {
  return typeof value === "string" && AI_JOB_TASKS.includes(value);
}

// src/core/aiPackIO.ts
function fnv1a(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
function makeJobId(task, key) {
  return `${task}-${fnv1a(key)}`;
}
var AI_RESULT_FORMAT_INSTRUCTIONS = [
  "\u4F60\u662F\u300CD\u8001\u5E08\u5E2E\u4F60\u529E\u300D\u7684 AI \u6279\u5904\u7406\u5F15\u64CE\u3002\u4E0B\u9762 jobs \u6570\u7EC4\u91CC\u6BCF\u4E2A\u5143\u7D20\u662F\u4E00\u6761\u72EC\u7ACB\u4EFB\u52A1\uFF1A\u8BF7\u9605\u8BFB\u5B83\u7684 prompt \u5E76\u4F5C\u7B54\u3002",
  "\u628A**\u6240\u6709\u56DE\u7B54**\u5305\u6210**\u4E00\u4E2A**\u7ED3\u679C JSON\uFF0C\u5E76\u4E14**\u53EA\u8F93\u51FA\u8FD9\u4E2A JSON**\uFF08\u4E0D\u8981\u89E3\u91CA\u3001\u4E0D\u8981 Markdown \u4EE3\u7801\u56F4\u680F\uFF09\uFF1A",
  "",
  "{",
  '  "version": 1,',
  '  "results": [',
  '    { "id": "<job \u7684 id\uFF0C\u539F\u6837\u7167\u6284>", "task": "<job \u7684 task>", "raw": "<\u8BE5 job \u7684\u56DE\u7B54\u6587\u672C>" }',
  "  ]",
  "}",
  "",
  "\u89C4\u5219\uFF1A",
  "1. \u6BCF\u4E2A job \u5BF9\u5E94\u4E00\u6761 result\uFF1Bid \u5FC5\u987B\u4E0E jobs[].id \u5B8C\u5168\u4E00\u81F4\uFF08\u5BFC\u5165\u9760\u5B83\u5339\u914D\uFF0C\u9519\u4E86\u4F1A\u88AB\u8DF3\u8FC7\uFF09\u3002",
  "2. raw \u662F\u5B57\u7B26\u4E32\uFF1A\u5185\u5BB9\u672C\u8EAB\u82E5\u662F JSON / \u8868\u683C\uFF0C\u7167\u539F\u6837\u653E\u8FDB\u53BB\uFF08\u8F6C\u4E49\u8FDB\u5B57\u7B26\u4E32\uFF09\u3002",
  "3. \u4E00\u6B21\u653E\u4E0D\u4E0B\u5C31\u5B81\u53EF\u5C11\u7B54\u51E0\u4E2A\u3001\u4E4B\u540E\u518D\u8865\uFF0C\u7EDD\u4E0D\u7701\u7565\u6216\u7528\u7701\u7565\u53F7\u3002",
  "4. \u4E0D\u8981\u590D\u8FF0\u4EFB\u52A1\u3001\u4E0D\u8981\u603B\u7ED3\uFF1B\u53EA\u8F93\u51FA\u4E0A\u9762\u7684\u7ED3\u679C JSON\u3002"
].join("\n");

// src/core/language.ts
function termsOf(v) {
  if (Array.isArray(v)) {
    const out = v.map((x) => typeof x === "string" ? x.trim() : "").filter(Boolean);
    return out.length ? out : void 0;
  }
  if (typeof v === "string") {
    const out = splitLanguageList(v);
    return out.length ? out : void 0;
  }
  return void 0;
}
function normalizeLanguage(raw) {
  if (!raw || typeof raw !== "object") return null;
  const o = raw;
  const structure = typeof o.structure === "string" ? o.structure : "";
  const grammar = typeof o.grammar === "string" ? o.grammar : "";
  const idioms = termsOf(o.idioms);
  const phrases = termsOf(o.phrases);
  const usage = termsOf(o.usage);
  if (!structure.trim() && !grammar.trim() && !idioms && !phrases && !usage) return null;
  const out = {};
  if (structure.trim()) out.structure = structure;
  if (grammar.trim()) out.grammar = grammar;
  if (idioms) out.idioms = idioms;
  if (phrases) out.phrases = phrases;
  if (usage) out.usage = usage;
  if (o.source === "ai" || o.source === "manual") out.source = o.source;
  if (typeof o.at === "string" && o.at) out.at = o.at;
  return out;
}
function getSentenceLanguages(s) {
  if (!s) return [];
  const raw = s.languages?.length ? s.languages : s.language ? [{ ...s.language, source: s.language.source ?? "ai" }] : [];
  return raw.map(normalizeLanguage).filter((x) => !!x);
}
function hasSentenceLanguage(s) {
  return getSentenceLanguages(s).length > 0;
}
function splitLanguageList(s) {
  return [...new Set(s.split(/[；;、\n]+/).map((x) => x.trim()).filter(Boolean))];
}
function buildLanguagePrompt(sentences) {
  const list = sentences.map((s) => `${s.id} | ${s.text}`).join("\n");
  return [
    "\u4F60\u662F\u82F1\u8BED\u7CBE\u8BFB\u8001\u5E08\u3002\u8BF7\u5BF9\u4E0B\u9762\u6BCF\u4E2A\u53E5\u5B50\u505A**\u8BED\u8A00\u70B9\u5206\u6790**\uFF0C\u7528\u4E8E\u5199\u4F5C\u8BAD\u7EC3\u3002",
    "",
    "\u6BCF\u4E2A\u53E5\u5B50\u8F93\u51FA\u4E00\u4E2A\u5BF9\u8C61\uFF0C\u5B57\u6BB5\u56FA\u5B9A\uFF1A",
    "- id\uFF1A\u539F\u6837\u7167\u6284\u53E5\u5B50\u7F16\u53F7\uFF1B",
    "- structure\uFF1A\u4E00\u53E5\u8BDD\u70B9\u51FA\u53E5\u5B50\u4E3B\u5E72\u4E0E\u4FEE\u9970\u7ED3\u6784\uFF08\u4E3B\u53E5 + \u4ECE\u53E5/\u975E\u8C13\u8BED/\u63D2\u5165\u8BED\u7B49\uFF09\uFF1B",
    "- grammar\uFF1A1\u20132 \u6761\u6700\u503C\u5F97\u8BB0\u7684\u8BED\u6CD5\u70B9\uFF08\u65F6\u6001\u3001\u8BED\u6001\u3001\u865A\u62DF\u3001\u5012\u88C5\u3001\u6BD4\u8F83\u2026\u2026\uFF09\uFF0C\u53EA\u8BF4\u53E5\u5B50\u771F\u5B9E\u7528\u5230\u7684\uFF0C\u4E0D\u8981\u6CDB\u6CDB\u800C\u8C08\uFF1B",
    "- idioms\uFF1A\u53E5\u4E2D\u7684\u4E60\u8BED\uFF08\u683C\u5F0F\uFF1A**\u82F1\u6587 \u2014 \u7B80\u77ED\u4E2D\u6587**\uFF0C\u5982 take its toll \u2014 \u9020\u6210\u635F\u5BB3\uFF1B\u6CA1\u6709\u5C31\u7ED9\u7A7A\u6570\u7EC4\uFF09\uFF1B",
    "- phrases\uFF1A\u503C\u5F97\u5B66\u7684\u8BCD\u7EC4 / \u642D\u914D\uFF08\u683C\u5F0F\uFF1A**\u82F1\u6587 \u2014 \u7B80\u77ED\u4E2D\u6587**\uFF0C\u5982 fall back on \u2014 \u8F6C\u800C\u4F9D\u9760\uFF1B\u6CA1\u6709\u5C31\u7ED9\u7A7A\u6570\u7EC4\uFF09\uFF1B",
    "- usage\uFF1A\u8FD9\u4E9B\u8BCD\u7684\u7528\u6CD5\u8981\u70B9\uFF08\u4E2D\u6587\uFF0C\u7B80\u77ED\uFF0C\u6CA1\u6709\u5C31\u7ED9\u7A7A\u6570\u7EC4\uFF09\u3002",
    "",
    "\u8981\u6C42\uFF1A\u53EA\u5206\u6790\u771F\u5B9E\u51FA\u73B0\u3001\u503C\u5F97\u8BB0\u7684\u70B9\uFF1B\u4E0D\u8981\u590D\u8FF0\u53E5\u610F\uFF0C\u4E0D\u8981\u7FFB\u8BD1\u6574\u53E5\uFF0C\u4E0D\u8981\u7F16\u9020\u3002",
    "\u53EA\u8F93\u51FA\u4E00\u4E2A JSON \u5BF9\u8C61\uFF0C\u683C\u5F0F\uFF1A",
    '{"sentences":[{"id":"s001","structure":"...","grammar":"...","idioms":["take its toll \u2014 \u9020\u6210\u635F\u5BB3"],"phrases":["fall back on \u2014 \u8F6C\u800C\u4F9D\u9760"],"usage":["..."]}]}',
    "\u4E0D\u8981\u8F93\u51FA\u5176\u5B83\u4EFB\u4F55\u6587\u5B57\u3002",
    "",
    "\u53E5\u5B50\uFF1A",
    list
  ].join("\n");
}
function asString(v) {
  return typeof v === "string" ? v.trim() : "";
}
function asStringArray(v) {
  if (!Array.isArray(v)) return void 0;
  const out = v.map(asString).filter(Boolean);
  return out.length ? out : void 0;
}
function stripFence(raw) {
  const m = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (m ? m[1] : raw).trim();
}
function extractJsonObject(text) {
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
    } else if (c === '"') {
      inStr = true;
    } else if (c === "{") {
      depth++;
    } else if (c === "}") {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}
function sanitizeJson(s) {
  return s.replace(/\\\(/g, "[").replace(/\\\)/g, "]").replace(/\\\[/g, "[").replace(/\\\]/g, "]").replace(/\\(?![\\"/bfnrtu])/g, "");
}
function rowsFrom(parsed) {
  const list = Array.isArray(parsed) ? parsed : parsed && typeof parsed === "object" && Array.isArray(parsed.sentences) ? parsed.sentences : [];
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const o = item;
    const id = asString(o.id ?? o.sentenceId);
    if (!id) continue;
    const structure = asString(o.structure) || void 0;
    const grammar = asString(o.grammar) || void 0;
    const idioms = asStringArray(o.idioms);
    const phrases = asStringArray(o.phrases);
    const usage = asStringArray(o.usage);
    if (!structure && !grammar && !idioms && !phrases && !usage) continue;
    out.push({ id, structure, grammar, idioms, phrases, usage });
  }
  return out;
}
function parseLanguage(raw) {
  const text = stripFence(raw);
  if (!text) return [];
  const balanced = extractJsonObject(text);
  const candidates = [text, balanced, sanitizeJson(text), balanced ? sanitizeJson(balanced) : null].filter(
    (c) => !!c
  );
  for (const c of candidates) {
    try {
      const rows = rowsFrom(JSON.parse(c));
      if (rows.length) return rows;
    } catch {
    }
  }
  return [];
}
function applyLanguage(sentences, rows, now = /* @__PURE__ */ new Date()) {
  if (!rows.length) return sentences;
  const at = now.toISOString();
  const byId = new Map(rows.map((r) => [r.id, r]));
  return sentences.map((s) => {
    const r = byId.get(s.id);
    if (!r) return s;
    const ai = {
      structure: r.structure,
      grammar: r.grammar,
      idioms: r.idioms,
      phrases: r.phrases,
      usage: r.usage,
      source: "ai",
      at
    };
    const manual = getSentenceLanguages(s).filter((x) => x.source === "manual");
    return { ...s, languages: [ai, ...manual], language: void 0 };
  });
}

// src/core/langPoints.ts
init_document();
init_entryKind();
init_articleVocab();
init_vocab();
function splitGlossText(raw) {
  const s = raw.trim();
  const parts = s.split(/\s+[—–-]\s+/);
  if (parts.length >= 2) {
    const word = parts[0].trim();
    const gloss = parts.slice(1).join(" \u2014 ").trim();
    if (word) return { word, gloss: gloss || void 0 };
  }
  return { word: s };
}

// src/core/quiz.ts
init_vocab();

// src/core/quizParts.ts
init_vocab();
function normalizeAnswer(s) {
  return s.trim().toLowerCase().replace(/^[.!?,;:"'“”‘’()[\]{}]+/, "").replace(/[.!?,;:"'“”‘’()[\]{}]+$/, "").replace(/\s+/g, " ");
}

// src/core/quiz.ts
var VOCAB_KINDS = [
  "spell",
  "cloze",
  "usage",
  "listen",
  "choice",
  "meaning",
  "ear",
  "define",
  "defineChoice",
  "collocation",
  "prep",
  "mark",
  "idiom"
];
var ARTICLE_KINDS = ["translate", "translate2", "functionWord", "ordering", "grammar", "phraseBlank"];
var ALL_KINDS = [...VOCAB_KINDS, ...ARTICLE_KINDS];

// src/core/golden.ts
var GOLDEN_DEFAULT_LIMIT = 10;
var GOLDEN_MAX_LIMIT = 20;
var GOLDEN_TARGET_KIND_LABEL = {
  pattern: "\u53E5\u578B",
  tense: "\u65F6\u6001",
  collocation: "\u642D\u914D",
  idiom: "\u4E60\u8BED",
  usage: "\u7528\u6CD5",
  word: "\u5355\u8BCD"
};
var GOLDEN_TARGET_MIN = 6;
var GOLDEN_TARGET_LIMIT = 20;
function goldenTargetLimit(text) {
  const words = wordSpans(text).length;
  return Math.min(GOLDEN_TARGET_LIMIT, Math.max(GOLDEN_TARGET_MIN, words));
}
var TENSE_AUX = /* @__PURE__ */ new Set(["has", "have", "had", "is", "are", "was", "were", "am"]);
var MODAL = /* @__PURE__ */ new Set(["will", "would", "can", "could", "may", "might", "must", "should"]);
var STOP = /* @__PURE__ */ new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "but",
  "of",
  "to",
  "in",
  "on",
  "at",
  "for",
  "with",
  "by",
  "from",
  "as",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "it",
  "its",
  "this",
  "that",
  "these",
  "those",
  "i",
  "you",
  "he",
  "she",
  "we",
  "they",
  "his",
  "her",
  "their",
  "our",
  "your",
  "my",
  "me",
  "him",
  "them",
  "us",
  "not",
  "no",
  "so",
  "if",
  "than",
  "then",
  "when",
  "while",
  "into",
  "over",
  "under",
  "also",
  "more",
  "most",
  "much",
  "many",
  "very",
  "can",
  "could",
  "will",
  "would",
  "should",
  "may",
  "might",
  "must",
  "do",
  "does",
  "did",
  "has",
  "have",
  "had",
  "there",
  "here",
  "what",
  "which",
  "who",
  "whom",
  "how",
  "why",
  "all",
  "any",
  "some",
  "such",
  "only",
  "just"
]);
function isObject(v) {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
function str(v) {
  return typeof v === "string" ? v.trim() : "";
}
function strList(v) {
  return Array.isArray(v) ? v.map(str).filter(Boolean) : [];
}
function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function findGoldenTargetSpans(text, en) {
  const raw = en.trim();
  if (!raw || !text) return [];
  const body = raw.split(/\s+/).map(
    (part) => escapeRegExp(part).replace(/['’]/g, "['\u2019]").replace(/[-–—]/g, "[-\u2013\u2014]")
  ).join("\\s+");
  let re;
  try {
    re = new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, "giu");
  } catch {
    return [];
  }
  const out = [];
  let m;
  while (m = re.exec(text)) {
    if (m[0]) out.push({ start: m.index, end: m.index + m[0].length, text: m[0] });
    if (re.lastIndex === m.index) re.lastIndex += 1;
  }
  return out;
}
function firstSpan(text, en) {
  return findGoldenTargetSpans(text, en)[0] ?? null;
}
function normalizeKind(v) {
  return typeof v === "string" && v in GOLDEN_TARGET_KIND_LABEL ? v : null;
}
function normalizeGoldenTargets(text, raw) {
  if (!Array.isArray(raw)) return [];
  const kept = [];
  const seen = /* @__PURE__ */ new Set();
  for (const item of raw) {
    if (!isObject(item)) continue;
    const en = str(item.en);
    if (!en) continue;
    const kind = normalizeKind(item.kind) ?? "word";
    const key = `${kind}|${normalizeAnswer(en)}`;
    if (seen.has(key)) continue;
    const span = firstSpan(text, en);
    if (!span) continue;
    const target = { en, kind, ...str(item.zh) ? { zh: str(item.zh) } : {} };
    seen.add(key);
    kept.push({ target, span });
  }
  kept.sort(
    (a, b) => b.span.end - b.span.start - (a.span.end - a.span.start) || a.span.start - b.span.start
  );
  const out = [];
  for (const row of kept) {
    if (out.some((x) => row.span.start < x.span.end && row.span.end > x.span.start)) continue;
    out.push(row);
  }
  out.sort((a, b) => a.span.start - b.span.start);
  return out.slice(0, goldenTargetLimit(text)).map((x) => x.target);
}
function buildLocalTargets(sentence, meanings) {
  const text = sentence.text;
  const raw = [];
  for (const L of getSentenceLanguages(sentence)) {
    for (const p of L.phrases ?? []) {
      const { word, gloss } = splitGlossText(p);
      if (word) raw.push({ en: word, ...gloss ? { zh: gloss } : {}, kind: "collocation" });
    }
    for (const i of L.idioms ?? []) {
      const { word, gloss } = splitGlossText(i);
      if (word) raw.push({ en: word, ...gloss ? { zh: gloss } : {}, kind: "idiom" });
    }
  }
  for (const c of sentence.collocations ?? []) {
    raw.push({ en: c, kind: "collocation" });
  }
  const spans = wordSpans(text);
  for (let i = 0; i < spans.length - 1; i++) {
    const w = spans[i].text.replace(/[^A-Za-z']/g, "");
    const next = spans[i + 1].text.replace(/[^A-Za-z']/g, "");
    if (!w || !next) continue;
    const low = w.toLowerCase();
    const nextLow = next.toLowerCase();
    const usefulNext = next.length >= 3 && !STOP.has(nextLow);
    if (TENSE_AUX.has(low) && usefulNext && (low.startsWith("ha") || /(ing|ed)$/.test(nextLow)) || MODAL.has(low) && usefulNext) {
      const from = spans[i].start;
      const to = spans[i + 1].end;
      raw.push({ en: text.slice(from, to), kind: "tense" });
    }
  }
  for (const v of sentence.vocab ?? []) {
    const key = v.trim().toLowerCase();
    raw.push({ en: v, ...meanings?.[key] ? { zh: meanings[key] } : {}, kind: "word" });
  }
  if (!raw.length) {
    const words = spans.map((s) => s.text.replace(/[^A-Za-z'-]/g, "")).filter((w) => w.length >= 5 && !STOP.has(w.toLowerCase())).sort((a, b) => b.length - a.length).slice(0, 3);
    for (const w of words) raw.push({ en: w, ...meanings?.[w.toLowerCase()] ? { zh: meanings[w.toLowerCase()] } : {}, kind: "word" });
  }
  return normalizeGoldenTargets(text, raw);
}
function goldenSectionRole(index, total) {
  if (total <= 1) return "intro";
  if (index <= 0) return "intro";
  if (index >= total - 1) return "conclusion";
  return "body";
}
function buildGoldenOutline(paragraphs, sentences, lesson) {
  const byId = new Map(sentences.map((s) => [s.id, s]));
  const content = new Map((lesson?.sentences ?? []).map((s) => [s.id, s]));
  const groups = paragraphs?.length ? paragraphs.map((p) => ({ paraId: p.id, ids: p.sentenceIds })) : sentences.length ? [{ paraId: "p01", ids: sentences.map((s) => s.id) }] : [];
  return groups.map((g, i) => {
    const first = g.ids.map((id) => byId.get(id)).find(Boolean);
    const points = g.ids.map((id) => byId.get(id)).filter((s) => !!s).map((s) => content.get(s.id)?.zh || s.translation || "").filter(Boolean).slice(0, 2);
    return {
      paraId: g.paraId,
      role: goldenSectionRole(i, groups.length),
      points: points.length ? points : first ? [first.text] : []
    };
  });
}
function scoreSentence(s) {
  const reasons = [];
  let score = 0;
  const languages = getSentenceLanguages(s);
  const phrases = languages.flatMap((l) => l.phrases ?? []);
  const idioms = languages.flatMap((l) => l.idioms ?? []);
  if (languages.length) {
    score += 2;
    reasons.push("\u6709\u8BED\u8A00\u70B9");
  }
  if (phrases.length) {
    score += Math.min(3, phrases.length);
    reasons.push(`${phrases.length} \u4E2A\u8BCD\u7EC4`);
  }
  if (idioms.length) {
    score += 2;
    reasons.push("\u4E60\u8BED");
  }
  if (languages.some((l) => (l.grammar ?? "").trim())) {
    score += 1;
    reasons.push("\u65F6\u6001/\u8BED\u6CD5");
  }
  if ((s.translation ?? "").trim()) score += 1;
  else reasons.push("\u7F3A\u8BD1\u6587");
  if ((s.collocations ?? []).length) {
    score += 1;
    reasons.push("\u642D\u914D");
  }
  if ((s.vocab ?? []).length) {
    score += 1;
    reasons.push("\u751F\u8BCD");
  }
  const n = wordSpans(s.text).length;
  if (n >= 8 && n <= 40) score += 1;
  if (n > 45) score -= 1;
  return { score, reasons };
}
function rankGoldenCandidates(sentences) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  sentences.forEach((s, index) => {
    const text = s.text.trim();
    if (!text || seen.has(text)) return;
    seen.add(text);
    const { score, reasons } = scoreSentence(s);
    out.push({ id: s.id, index, score, reasons });
  });
  return out.sort((a, b) => b.score - a.score || a.index - b.index);
}
function pickGoldenCandidates(sentences, limit = GOLDEN_DEFAULT_LIMIT) {
  const max = Math.max(1, Math.min(GOLDEN_MAX_LIMIT, limit));
  return rankGoldenCandidates(sentences).slice(0, max);
}
function buildLocalGoldenSentence(sentence, meanings) {
  const languages = getSentenceLanguages(sentence);
  const grammar = languages.map((l) => (l.grammar ?? "").trim()).filter(Boolean).join("\uFF1B");
  const structure = languages.map((l) => (l.structure ?? "").trim()).filter(Boolean).join("\uFF1B");
  const usage = languages.flatMap((l) => l.usage ?? []).filter(Boolean);
  return {
    id: sentence.id,
    ...sentence.translation?.trim() ? { zh: sentence.translation.trim() } : {},
    ...structure ? { pattern: structure } : {},
    ...grammar ? { tense: grammar } : {},
    ...usage.length ? { note: usage.join("\uFF1B") } : {},
    targets: buildLocalTargets(sentence, meanings)
  };
}
function buildLocalGoldenLesson(sentences, paragraphs, opts = {}) {
  const limit = opts.limit ?? GOLDEN_DEFAULT_LIMIT;
  const picked = opts.selected?.length ? opts.selected.map((id) => sentences.find((s) => s.id === id)).filter((s) => !!s) : pickGoldenCandidates(sentences, limit).map((c) => sentences[c.index]).filter((s) => !!s);
  const order = new Map(sentences.map((s, i) => [s.id, i]));
  const content = picked.map((s) => buildLocalGoldenSentence(s, opts.meanings)).sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  const lesson = {
    version: 1,
    source: "local",
    outline: buildGoldenOutline(paragraphs, sentences, { sentences: content }),
    sentences: content,
    selected: content.map((s) => s.id),
    options: {
      dedupe: !!opts.dedupe,
      pick: opts.selected?.length ? "manual" : "recommended",
      blankUnit: opts.blankUnit ?? "word"
    }
  };
  return opts.dedupe ? dedupeGoldenLesson(lesson) : lesson;
}
function dedupeGoldenLesson(lesson) {
  return { ...lesson, options: { ...lesson.options, dedupe: true } };
}

// src/core/writing.ts
init_activity();

// src/core/speedRead.ts
init_vocab();

// src/core/writingErrorRules.ts
var WRITING_RULES = [
  "sentence-initial-capital",
  "brand-name-capitalization",
  "capitalization-other",
  "word-spelling",
  "comma-followed-by-space",
  "space-before-punctuation",
  "comma-splice",
  "number-unit-spacing",
  "apostrophe-decade",
  "punctuation-other",
  "article-missing",
  "article-wrong",
  "plural-form",
  "countability",
  "preposition-collocation",
  "verb-pattern",
  "verb-object-collocation",
  "collocation-other",
  "chunk-missing",
  "chunk-form",
  "chunk-sense",
  "incomplete-clause",
  "missing-form-object",
  "tense-choice",
  "subject-verb-agreement",
  "word-order",
  "grammar-other",
  "literal-translation",
  "unnatural-subject",
  "unclear-reference",
  "style-improvement",
  "naturalness-other",
  "prompt-mismatch",
  "logic-contradiction",
  "meaning-other",
  "other"
];
var WRITING_RULE_TYPE = {
  "sentence-initial-capital": "capitalization",
  "brand-name-capitalization": "capitalization",
  "capitalization-other": "capitalization",
  "word-spelling": "spelling",
  "comma-followed-by-space": "punctuation",
  "space-before-punctuation": "punctuation",
  "comma-splice": "punctuation",
  "number-unit-spacing": "punctuation",
  "apostrophe-decade": "punctuation",
  "punctuation-other": "punctuation",
  "article-missing": "article",
  "article-wrong": "article",
  "plural-form": "number",
  countability: "number",
  "preposition-collocation": "collocation",
  "verb-pattern": "collocation",
  "verb-object-collocation": "collocation",
  "collocation-other": "collocation",
  "chunk-missing": "chunk",
  "chunk-form": "chunk",
  "chunk-sense": "chunk",
  "incomplete-clause": "grammar",
  "missing-form-object": "grammar",
  "tense-choice": "grammar",
  "subject-verb-agreement": "grammar",
  "word-order": "grammar",
  "grammar-other": "grammar",
  "literal-translation": "naturalness",
  "unnatural-subject": "naturalness",
  "unclear-reference": "naturalness",
  "style-improvement": "naturalness",
  "naturalness-other": "naturalness",
  "prompt-mismatch": "meaning",
  "logic-contradiction": "meaning",
  "meaning-other": "meaning",
  other: "other"
};
var MECHANICAL_RULES = /* @__PURE__ */ new Set([
  "sentence-initial-capital",
  "brand-name-capitalization",
  "capitalization-other",
  "comma-followed-by-space",
  "space-before-punctuation",
  "comma-splice",
  "number-unit-spacing",
  "apostrophe-decade",
  "punctuation-other",
  "article-missing",
  "article-wrong",
  "plural-form",
  "countability",
  "preposition-collocation",
  "verb-pattern",
  "incomplete-clause",
  "missing-form-object",
  "tense-choice",
  "subject-verb-agreement",
  "word-order",
  "grammar-other"
]);
function isWritingRule(value) {
  return typeof value === "string" && WRITING_RULES.includes(value);
}
function writingTypeOf(rule) {
  return WRITING_RULE_TYPE[rule];
}
function writingKeySlug(text) {
  const s = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 36).replace(/-+$/g, "");
  return s || "x";
}
function isWritingIssueKey(value) {
  return typeof value === "string" && /^[a-z][a-z0-9-]{2,40}$/.test(value);
}
function writingKeyFor(rule, original, suggestion) {
  if (MECHANICAL_RULES.has(rule)) return rule;
  const body = writingKeySlug(suggestion || original);
  return `${writingTypeOf(rule)}-${body}`;
}
function looksLikeImprovement(reason) {
  if (!reason) return false;
  const hard = /错误|不成立|拼写|缺少|缺冠词|未使用|没有用上|未出现|语法|不成句|矛盾|必须|应改为|不能接|不及物|单复数/.test(
    reason
  );
  if (hard) return false;
  return /更地道|更自然|更具体|更准确|更顺|更清晰|更贴合|更正式|可考虑|建议用|建议改为|略显|偏正式|偏中式|润色|提升|不够自然|可改为|可换成|可以更/.test(
    reason
  );
}
function ruleFromText(original, suggestion, reason) {
  const s = `${original} ${suggestion} ${reason}`.toLowerCase();
  if (/拼写|错拼|少了一个字母|漏写|多写|不是英语单词|不成立.*单词/.test(s)) return "word-spelling";
  if (/首字母|大写|大小写/.test(s)) {
    return /品牌|iphone|ipad|apple|专有名词/.test(s) ? "brand-name-capitalization" : "sentence-initial-capital";
  }
  if (/逗号.*空格|空格.*逗号|逗号后|逗号前|逗号粘连|独立分句之间/.test(s)) {
    if (/独立分句|粘连/.test(s)) return "comma-splice";
    if (/前.*空格|空格.*前/.test(s)) return "space-before-punctuation";
    return "comma-followed-by-space";
  }
  if (/撇号|年代|90's|1990s/.test(s)) return "apostrophe-decade";
  if (/数字.*单位|单位.*(空格|缺)|数字.*空格|单位前|单位之间/.test(s)) return "number-unit-spacing";
  if (/标点|引号/.test(s)) return "punctuation-other";
  if (/冠词|定冠词|不定冠词/.test(s)) return /缺|需要|漏/.test(s) ? "article-missing" : "article-wrong";
  if (/单复数|复数形式/.test(s)) return "plural-form";
  if (/不可数|可数/.test(s)) return "countability";
  if (/词块|必须使用|未使用|没有用上|未出现|规定词块/.test(s)) {
    if (/未使用|没有用上|未出现|没用上/.test(s)) return "chunk-missing";
    return /义项|及物|不及物|语义/.test(s) ? "chunk-sense" : "chunk-form";
  }
  if (/中式|直译/.test(s)) return "literal-translation";
  if (/介词/.test(s)) return "preposition-collocation";
  if (/不定式|to do|doing|动词句型|不能接/.test(s)) return "verb-pattern";
  if (/搭配/.test(s)) return "verb-object-collocation";
  if (/不成句|缺主句|句子不完整|从句结构/.test(s)) return "incomplete-clause";
  if (/形式宾语|缺.*it|必要成分/.test(s)) return "missing-form-object";
  if (/时态/.test(s)) return "tense-choice";
  if (/主谓一致/.test(s)) return "subject-verb-agreement";
  if (/语序/.test(s)) return "word-order";
  if (/语法|句子结构/.test(s)) return "grammar-other";
  if (/中式|直译/.test(s)) return "literal-translation";
  if (/主语/.test(s)) return "unnatural-subject";
  if (/指代/.test(s)) return "unclear-reference";
  if (/偏离|中文提示|场景|语境/.test(s)) return "prompt-mismatch";
  if (/逻辑|矛盾/.test(s)) return "logic-contradiction";
  if (/不自然|生硬|荒诞|空泛|重复/.test(s)) return "naturalness-other";
  if (/语义|意思/.test(s)) return "meaning-other";
  return "other";
}
function classifyLegacyIssue(issue) {
  const original = (issue.original ?? "").trim();
  const suggestion = (issue.suggestion ?? "").trim();
  const reason = (issue.reason ?? "").trim();
  const rule = ruleFromText(original, suggestion, reason);
  const type = writingTypeOf(rule);
  const severity = rule === "style-improvement" || !MECHANICAL_RULES.has(rule) && looksLikeImprovement(reason) ? "improvement" : "must-fix";
  return { type, rule, key: writingKeyFor(rule, original, suggestion), severity };
}

// src/core/writingRevision.ts
var WRITING_LOOP_POLICY = {
  maxIssues: 3,
  maxRounds: 3,
  minRewriteRatio: 0.6
};
var SEVERITY_RANK = {
  "must-fix": 0,
  improvement: 1
};
var RULE_IMPACT = {
  "comma-splice": 0,
  "incomplete-clause": 1,
  "missing-form-object": 2,
  "tense-choice": 10,
  "article-missing": 11,
  "article-wrong": 11,
  "subject-verb-agreement": 12,
  "word-order": 13,
  "verb-pattern": 14,
  countability: 15,
  "plural-form": 15,
  "grammar-other": 19,
  "preposition-collocation": 20,
  "verb-object-collocation": 20,
  "collocation-other": 21,
  "chunk-missing": 22,
  "chunk-form": 22,
  "chunk-sense": 22,
  "prompt-mismatch": 25,
  "logic-contradiction": 26,
  "meaning-other": 26,
  "literal-translation": 30,
  "unnatural-subject": 31,
  "unclear-reference": 32,
  "naturalness-other": 33,
  "word-spelling": 40,
  "comma-followed-by-space": 45,
  "space-before-punctuation": 45,
  "number-unit-spacing": 46,
  "apostrophe-decade": 46,
  "punctuation-other": 47,
  "sentence-initial-capital": 48,
  "brand-name-capitalization": 48,
  "capitalization-other": 49,
  "style-improvement": 60,
  other: 70
};
var DEFAULT_IMPACT = 50;
function limitOf(maxIssues) {
  return Math.max(0, Math.floor(Number.isFinite(maxIssues) ? maxIssues : 0));
}
function impactOf(rule) {
  return RULE_IMPACT[rule] ?? DEFAULT_IMPACT;
}
function pickRevisionTargets(issues, maxIssues = WRITING_LOOP_POLICY.maxIssues) {
  const limit = limitOf(maxIssues);
  if (!limit) return [];
  const sorted = issues.map((issue, index) => ({ issue, index })).sort((a, b) => {
    const severity = SEVERITY_RANK[a.issue.severity] - SEVERITY_RANK[b.issue.severity];
    if (severity) return severity;
    const impact = impactOf(a.issue.rule) - impactOf(b.issue.rule);
    return impact || a.index - b.index;
  });
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const { issue } of sorted) {
    const dedupe = `${issue.key}|${issue.original}|${issue.suggestion}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    out.push({
      id: `t${out.length + 1}`,
      key: issue.key,
      rule: issue.rule,
      original: issue.original,
      suggestion: issue.suggestion,
      ...issue.reason ? { reason: issue.reason } : {},
      severity: issue.severity
    });
    if (out.length >= limit) break;
  }
  return out;
}
function normalizeRevisionTargets(value, maxIssues = WRITING_LOOP_POLICY.maxIssues) {
  const limit = limitOf(maxIssues);
  if (!limit || !Array.isArray(value)) return [];
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const item of value) {
    if (out.length >= limit) break;
    if (!isObject2(item)) continue;
    const id = asString2(item.id);
    if (!/^t[1-9]\d*$/.test(id) || seen.has(id)) continue;
    const original = asString2(item.original);
    const suggestion = asString2(item.suggestion);
    if (!original || !suggestion) continue;
    if (!isWritingRule(item.rule) || !isWritingIssueKey(item.key)) continue;
    const severity = asString2(item.severity);
    if (severity !== "must-fix" && severity !== "improvement") continue;
    const reason = asString2(item.reason);
    seen.add(id);
    out.push({
      id,
      key: item.key,
      rule: item.rule,
      original,
      suggestion,
      ...reason ? { reason } : {},
      severity
    });
  }
  return out;
}
function stripFence2(raw) {
  const m = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (m ? m[1] : raw).trim();
}
function isObject2(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function asString2(value) {
  return typeof value === "string" ? value.trim() : "";
}
function parseRevisionChecks(raw, input) {
  const { targets, newText } = input;
  if (!targets.length) return null;
  const text = stripFence2(raw);
  if (!text) return null;
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    return null;
  }
  const list = Array.isArray(obj) ? obj : isObject2(obj) && Array.isArray(obj.checks) ? obj.checks : null;
  if (!list) return null;
  const byId = new Map(targets.map((target) => [target.id, target]));
  const byKey = /* @__PURE__ */ new Map();
  for (const target of targets) {
    const listByKey = byKey.get(target.key) ?? [];
    listByKey.push(target);
    byKey.set(target.key, listByKey);
  }
  const seen = /* @__PURE__ */ new Set();
  const found = /* @__PURE__ */ new Map();
  for (const item of list) {
    if (!isObject2(item)) continue;
    const id = asString2(item.id);
    let target = byId.get(id);
    if (!target) {
      const candidates = byKey.get(asString2(item.key)) ?? [];
      if (candidates.length === 1) target = candidates[0];
    }
    if (!target || seen.has(target.id)) continue;
    seen.add(target.id);
    const statusRaw = asString2(item.status);
    let status = statusRaw === "fixed" || statusRaw === "remaining" ? statusRaw : "unknown";
    const quote = asString2(item.quote);
    let note = asString2(item.note);
    if (status === "fixed") {
      if (!quote) {
        status = "unknown";
        note ||= "AI \u8BF4\u5DF2\u4FEE\uFF0C\u4F46\u6CA1\u5F15\u7528\u65B0\u7A3F\u91CC\u7684\u53E5\u5B50";
      } else if (!newText.includes(quote)) {
        status = "unknown";
        note ||= "AI \u5F15\u7528\u7684\u53E5\u5B50\u4E0D\u5728\u65B0\u7A3F\u91CC";
      } else if (quote === target.original.trim()) {
        status = "unknown";
        note ||= "AI \u5F15\u7528\u7684\u8FD8\u662F\u4E0A\u4E00\u7A3F\u7684\u539F\u53E5\uFF0C\u65E0\u6CD5\u786E\u8BA4\u5DF2\u6539";
      }
    }
    found.set(target.id, {
      ...target,
      status,
      ...quote ? { quote } : {},
      ...note ? { note } : {}
    });
  }
  if (!found.size) {
    if (!list.length) return null;
    return {
      checks: targets.map((target) => ({
        ...target,
        status: "unknown",
        note: "AI \u8FD4\u56DE\u7684\u9A8C\u6536\u7ED3\u679C\u5BF9\u4E0D\u4E0A\u76EE\u6807\uFF0C\u8BF7\u91CD\u65B0\u6279\u6539"
      }))
    };
  }
  const checks = targets.map(
    (target) => found.get(target.id) ?? {
      ...target,
      status: "unknown",
      note: "AI \u6CA1\u8FD4\u56DE\u8FD9\u6761\u7684\u9A8C\u6536\u7ED3\u679C"
    }
  );
  const summary = isObject2(obj) ? asString2(obj.summary) : "";
  return { checks, ...summary ? { summary } : {} };
}
function missingRevisionChecks(targets) {
  return {
    checks: targets.map((target) => ({
      ...target,
      status: "unknown",
      note: "AI \u6CA1\u8FD4\u56DE\u8FD9\u6761\u7684\u9A8C\u6536\u7ED3\u679C\uFF0C\u8BF7\u91CD\u65B0\u6279\u6539\u6216\u4EBA\u5DE5\u6838\u5BF9"
    }))
  };
}

// src/core/writingRubric.ts
var PARAGRAPH_RUBRIC_DIMENSIONS = [
  {
    key: "topicFocus",
    label: "\u4E3B\u9898",
    low: "\u770B\u4E0D\u51FA\u4E2D\u5FC3",
    mid: "\u6709\u4E2D\u5FC3\u4F46\u4E0D\u591F\u6E05\u695A",
    high: "\u4E00\u53E5\u8BDD\u80FD\u8BF4\u51FA\u4E2D\u5FC3"
  },
  {
    key: "support",
    label: "\u652F\u6491",
    low: "\u53E5\u5B50\u5404\u8BF4\u5404\u7684",
    mid: "\u6709\u652F\u6491\u4F46\u4E0D\u5145\u5206",
    high: "\u6BCF\u53E5\u90FD\u5728\u652F\u6491\u4E3B\u9898"
  },
  {
    key: "specificity",
    label: "\u5177\u4F53",
    low: "\u5168\u662F\u7A7A\u8BDD",
    mid: "\u6709\u4E00\u4E9B\u7EC6\u8282",
    high: "\u6709\u4F8B\u5B50 / \u52A8\u4F5C / \u753B\u9762"
  },
  {
    key: "organization",
    label: "\u7EC4\u7EC7\u4E0E\u8854\u63A5",
    low: "\u53E5\u5B50\u987A\u5E8F\u53EF\u4EE5\u968F\u610F\u8C03\u6362",
    mid: "\u5927\u81F4\u6709\u987A\u5E8F\uFF0C\u4F46\u8FDE\u63A5\u4E0D\u591F",
    high: "\u987A\u5E8F\u4E0D\u80FD\u6362\uFF0C\u53E5\u95F4\u8854\u63A5\u81EA\u7136"
  },
  {
    key: "closure",
    label: "\u6536\u675F",
    low: "\u7A81\u7136\u7ED3\u675F",
    mid: "\u6709\u7ED3\u5C3E\u4F46\u6CA1\u6536\u4F4F",
    high: "\u6700\u540E\u4E00\u53E5\u6536\u4F4F\u4E3B\u9898"
  }
];
var PARAGRAPH_RUBRIC_KEYS = PARAGRAPH_RUBRIC_DIMENSIONS.map((d) => d.key);
function isObject3(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function asString3(value) {
  return typeof value === "string" ? value.trim() : "";
}
function scoreOf(value) {
  return value === 1 || value === 2 || value === 3 ? value : null;
}
function paragraphRubricPriority(scores) {
  let priority = PARAGRAPH_RUBRIC_DIMENSIONS[0].key;
  for (const dimension of PARAGRAPH_RUBRIC_DIMENSIONS) {
    if (scores[dimension.key] < scores[priority]) priority = dimension.key;
  }
  return priority;
}
function parseParagraphRubric(value) {
  if (!isObject3(value)) return null;
  const rawScores = isObject3(value.scores) ? value.scores : value;
  const scores = {};
  for (const key of PARAGRAPH_RUBRIC_KEYS) {
    const score = scoreOf(rawScores[key]);
    if (!score) return null;
    scores[key] = score;
  }
  const summary = asString3(value.summary).slice(0, 120);
  return {
    scale: "1-3",
    scores,
    priority: paragraphRubricPriority(scores),
    ...summary ? { summary } : {}
  };
}

// src/core/writing.ts
var WRITING_RECOMMENDATION_KINDS = [
  "chunk",
  "pattern",
  "collocation",
  "usage",
  "grammar"
];
var WRITING_RECOMMENDATION_FROM = ["error", "article", "ai"];
function stripFence3(raw) {
  const m = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (m ? m[1] : raw).trim();
}
function asString4(v) {
  return typeof v === "string" ? v.trim() : "";
}
function asStringArray2(v) {
  return Array.isArray(v) ? v.map(asString4).filter(Boolean) : [];
}
function asNumber(v) {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}
function parseImitationTask(raw) {
  const text = stripFence3(raw);
  if (!text) return null;
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    return null;
  }
  if (!obj || typeof obj !== "object") return null;
  const o = obj;
  const task = asString4(o.task);
  const model = asString4(o.model);
  if (!task || !model) return null;
  const rubric = [];
  if (Array.isArray(o.rubric)) {
    for (const r of o.rubric) {
      if (!r || typeof r !== "object") continue;
      const ro = r;
      const dimension = asString4(ro.dimension);
      if (!dimension) continue;
      rubric.push({ dimension, weight: asNumber(ro.weight), description: asString4(ro.description) || void 0 });
    }
  }
  const round = Math.floor(asNumber(o.round));
  const revisionTargets = normalizeRevisionTargets(o.revisionTargets);
  return {
    task,
    model,
    structure: asString4(o.structure) || void 0,
    mustUse: asStringArray2(o.mustUse),
    rubric,
    ...round > 1 ? { round: Math.min(round, WRITING_LOOP_POLICY.maxRounds) } : {},
    ...revisionTargets.length ? { revisionTargets } : {}
  };
}
function normalizeReasonList(list) {
  return [...new Set(list.map((s) => s.trim()).filter(Boolean))].slice(0, 5);
}
function parseRecommendation(raw, issueKeys, availablePointIds, dropped) {
  if (!raw || typeof raw !== "object") {
    dropped.recommendations++;
    return null;
  }
  const o = raw;
  const kind = asString4(o.kind);
  if (!WRITING_RECOMMENDATION_KINDS.includes(kind)) {
    dropped.recommendations++;
    dropped.reasons.push(`recommendation kind \u4E0D\u5728\u767D\u540D\u5355\uFF1A${kind || "\u7A7A"}`);
    return null;
  }
  const point = asString4(o.point);
  const why = asString4(o.why);
  if (!point || !why) {
    dropped.recommendations++;
    dropped.reasons.push("recommendation \u7F3A point / why");
    return null;
  }
  const fromRaw = asString4(o.from);
  const from = WRITING_RECOMMENDATION_FROM.includes(fromRaw) ? fromRaw : "ai";
  const priorityRaw = asNumber(o.priority);
  const priority = priorityRaw === 1 ? 1 : priorityRaw === 3 ? 3 : 2;
  const pointId = asString4(o.pointId) || void 0;
  if (from === "article") {
    if (!pointId) {
      dropped.recommendations++;
      dropped.reasons.push("recommendation from=article \u4F46\u7F3A pointId");
      return null;
    }
    if (availablePointIds && !availablePointIds.has(pointId)) {
      dropped.recommendations++;
      dropped.reasons.push(`recommendation pointId \u4E0D\u5728\u672C\u9898\u8BED\u8A00\u70B9\u91CC\uFF1A${pointId}`);
      return null;
    }
  }
  const issueKey = asString4(o.issueKey) || void 0;
  if (issueKey && !issueKeys.has(issueKey)) {
    dropped.reasons.push(`recommendation issueKey \u6CA1\u5BF9\u5E94 issue\uFF1A${issueKey}`);
  }
  return {
    kind,
    point,
    zh: asString4(o.zh) || void 0,
    why,
    example: asString4(o.example) || void 0,
    priority,
    from,
    issueKey: issueKey && issueKeys.has(issueKey) ? issueKey : void 0,
    pointId
  };
}
function parseWritingFeedbackDetailed(raw, options = {}) {
  const text = stripFence3(raw);
  if (!text) return null;
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    return null;
  }
  if (!obj || typeof obj !== "object") return null;
  const o = obj;
  const dropped = {
    issues: 0,
    recommendations: 0,
    inferred: 0,
    paragraphRubric: 0,
    reasons: []
  };
  const scores = [];
  if (Array.isArray(o.scores)) {
    for (const s of o.scores) {
      if (!s || typeof s !== "object") continue;
      const so = s;
      const dimension = asString4(so.dimension);
      if (!dimension) continue;
      scores.push({
        dimension,
        score: asNumber(so.score),
        max: asNumber(so.max),
        comment: asString4(so.comment) || void 0
      });
    }
  }
  const issues = [];
  const seenIssues = /* @__PURE__ */ new Set();
  if (Array.isArray(o.issues)) {
    for (const s of o.issues) {
      if (!s || typeof s !== "object") {
        dropped.issues++;
        continue;
      }
      const so = s;
      const original = asString4(so.original);
      const suggestion = asString4(so.suggestion);
      const reason = asString4(so.reason) || void 0;
      if (!suggestion) {
        dropped.issues++;
        dropped.reasons.push("issue \u7F3A suggestion");
        continue;
      }
      if (options.answer && original && !options.answer.includes(original)) {
        dropped.issues++;
        dropped.reasons.push(`original \u4E0D\u5728\u5B66\u751F\u539F\u6587\u91CC\uFF1A${original.slice(0, 40)}`);
        continue;
      }
      const fallback = classifyLegacyIssue({ original, suggestion, reason });
      let rule;
      if (isWritingRule(so.rule)) {
        rule = so.rule;
      } else {
        rule = fallback.rule;
        dropped.inferred++;
      }
      let key;
      if (isWritingIssueKey(so.key)) {
        key = so.key;
      } else {
        key = writingKeyFor(rule, original, suggestion);
        dropped.inferred++;
      }
      const severityRaw = asString4(so.severity);
      const severity = severityRaw === "improvement" || severityRaw === "must-fix" ? severityRaw : fallback.severity;
      const dedupe = `${key}|${original}|${suggestion}`;
      if (seenIssues.has(dedupe)) {
        dropped.issues++;
        continue;
      }
      seenIssues.add(dedupe);
      issues.push({
        original,
        suggestion,
        reason,
        type: writingTypeOf(rule),
        rule,
        key,
        severity
      });
      if (issues.length >= 20) break;
    }
  }
  const issueKeys = new Set(issues.map((i) => i.key));
  const recommendations = [];
  const seenRecommendations = /* @__PURE__ */ new Set();
  if (Array.isArray(o.recommendations)) {
    for (const r of o.recommendations) {
      const rec = parseRecommendation(r, issueKeys, options.availablePointIds, dropped);
      if (!rec) continue;
      const dedupe = `${rec.kind}|${rec.point.toLowerCase()}`;
      if (seenRecommendations.has(dedupe)) {
        dropped.recommendations++;
        continue;
      }
      seenRecommendations.add(dedupe);
      recommendations.push(rec);
      if (recommendations.length >= 5) break;
    }
  }
  const paragraphRubric = parseParagraphRubric(o.paragraphRubric);
  if (o.paragraphRubric !== void 0 && !paragraphRubric) {
    dropped.paragraphRubric++;
    dropped.reasons.push("\u6BB5\u843D\u8BC4\u5206\u7F3A\u9879 / \u5206\u6570\u4E0D\u5728 1\u20133\uFF0C\u5DF2\u5FFD\u7565");
  }
  if (!scores.length && !issues.length) return null;
  const total = asNumber(o.total) || scores.reduce((a, s) => a + s.score, 0);
  const max = asNumber(o.max) || scores.reduce((a, s) => a + s.max, 0);
  dropped.reasons = normalizeReasonList(dropped.reasons);
  return {
    feedback: {
      version: 2,
      scores,
      total,
      max,
      issues,
      recommendations,
      ...paragraphRubric ? { paragraphRubric } : {},
      polished: asString4(o.polished) || void 0,
      summary: asString4(o.summary) || void 0
    },
    dropped
  };
}
function addWritingRecord(list, rec, cap = Number.POSITIVE_INFINITY) {
  return [rec, ...list].slice(0, Math.max(0, cap));
}

// src/core/goldenExam.ts
function isObject4(v) {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
function str2(v) {
  return typeof v === "string" ? v.trim() : "";
}
function strList2(v) {
  return Array.isArray(v) ? v.map(str2).filter(Boolean) : [];
}
function num(v) {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}
function goldenExamItemId(sentenceId) {
  return `exam:${sentenceId}`;
}
var DEFAULT_RUBRIC = [
  { dimension: "\u7ED3\u6784\u8FD0\u7528", weight: 35, description: "\u76EE\u6807\u53E5\u578B / \u65F6\u6001 / \u8BED\u6001\u662F\u5426\u51C6\u786E\u8FC1\u79FB" },
  { dimension: "\u7528\u8BCD\u642D\u914D", weight: 25, description: "\u5FC5\u987B\u4F7F\u7528\u7684\u8BCD\u5757\u4E0E\u56FA\u5B9A\u642D\u914D\u662F\u5426\u81EA\u7136" },
  { dimension: "\u8BED\u6CD5\u51C6\u786E", weight: 25, description: "\u4E3B\u8C13\u4E00\u81F4\u3001\u51A0\u8BCD\u3001\u4ECB\u8BCD\u3001\u5355\u590D\u6570\u7B49\u786C\u9519\u8BEF" },
  { dimension: "\u610F\u601D\u4E0E\u8FDE\u8D2F", weight: 15, description: "\u4E2D\u6587\u63D0\u793A\u662F\u5426\u5199\u6E05\u695A\uFF0C\u53E5\u5B50\u662F\u5426\u8FDE\u8D2F" }
];
function normalizeGoldenExam(raw, sentences, source = "ai") {
  const list = Array.isArray(raw) ? raw : isObject4(raw) && Array.isArray(raw.items) ? raw.items : isObject4(raw) && Array.isArray(raw.exam) ? raw.exam : [];
  const byId = new Map(sentences.map((s) => [s.id, s]));
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const item of list) {
    if (!isObject4(item)) continue;
    const sentenceId = str2(item.sentenceId) || str2(item.id);
    const sentence = byId.get(sentenceId);
    if (!sentence || seen.has(sentenceId)) continue;
    const task = str2(item.task);
    if (!task) continue;
    const model = sentence.text;
    const mustUse = strList2(item.mustUse).filter((x) => model.toLowerCase().includes(x.toLowerCase()));
    const rubric = [];
    for (const r of Array.isArray(item.rubric) ? item.rubric : []) {
      if (!isObject4(r)) continue;
      const dimension = str2(r.dimension);
      if (!dimension) continue;
      const weight = Math.max(0, Math.min(100, num(r.weight)));
      rubric.push({ dimension, weight, ...str2(r.description) ? { description: str2(r.description) } : {} });
    }
    seen.add(sentenceId);
    out.push({
      id: str2(item.id) || goldenExamItemId(sentenceId),
      sentenceId,
      task,
      model,
      ...str2(item.structure) ? { structure: str2(item.structure) } : {},
      mustUse,
      rubric: rubric.length ? rubric : DEFAULT_RUBRIC,
      source: item.source === "local" ? "local" : source
    });
  }
  return out;
}

// src/core/goldenParse.ts
init_textKey();
var EXTRA_KINDS = ["chunk", "pattern", "collocation", "idiom", "usage"];
function extraKey(sentenceId, en) {
  return `${sentenceId}\0${normalizeTextKey(en)}`;
}
function normalizeGoldenExtraPoints(raw, sentenceIds) {
  if (!Array.isArray(raw)) return [];
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const item of raw) {
    if (!isObject(item)) continue;
    const sentenceId = str(item.sentenceId);
    const en = str(item.en).replace(/\s+/g, " ");
    if (!sentenceId || !en || !sentenceIds.has(sentenceId)) continue;
    const kind = EXTRA_KINDS.includes(str(item.kind)) ? str(item.kind) : "chunk";
    const source = item.source === "user" ? "user" : item.source === "ai" ? "ai" : "user";
    const key = extraKey(sentenceId, en);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      sentenceId,
      en,
      ...str(item.zh) ? { zh: str(item.zh) } : {},
      kind,
      source,
      ...str(item.issueKey) ? { issueKey: str(item.issueKey) } : {},
      ...str(item.at) ? { at: str(item.at) } : {}
    });
    if (out.length >= 50) break;
  }
  return out;
}
function normalizeGoldenLesson(raw, sentences) {
  if (!isObject(raw)) return null;
  const byId = new Map(sentences.map((s) => [s.id, s]));
  const source = raw.source === "ai" || raw.source === "merged" || raw.source === "local" ? raw.source : "local";
  const out = [];
  for (const item of Array.isArray(raw.sentences) ? raw.sentences : []) {
    if (!isObject(item)) continue;
    const id = str(item.id);
    const sentence = byId.get(id);
    if (!id || !sentence) continue;
    const targets = normalizeGoldenTargets(sentence.text, item.targets);
    const zh = str(item.zh) || str(sentence.translation);
    const pattern = str(item.pattern);
    const tense = str(item.tense);
    const note = str(item.note);
    if (!targets.length && !pattern && !tense && !note && !zh) continue;
    out.push({
      id,
      ...zh ? { zh } : {},
      ...pattern ? { pattern } : {},
      ...tense ? { tense } : {},
      ...note ? { note } : {},
      targets
    });
  }
  if (!out.length) return null;
  const outline = [];
  for (const item of Array.isArray(raw.outline) ? raw.outline : []) {
    if (!isObject(item)) continue;
    const paraId = str(item.paraId);
    const role = item.role === "intro" || item.role === "body" || item.role === "conclusion" ? item.role : "body";
    if (!paraId) continue;
    const points = strList(item.points);
    outline.push({ paraId, role, ...str(item.title) ? { title: str(item.title) } : {}, points });
  }
  const validIds = new Set(out.map((s) => s.id));
  const extraPoints = normalizeGoldenExtraPoints(raw.extraPoints, validIds);
  const selected = strList(raw.selected).filter((id) => validIds.has(id));
  const aiSelected = strList(raw.aiSelected).filter((id) => validIds.has(id));
  const rawPick = isObject(raw.options) ? raw.options.pick : void 0;
  const pick = rawPick === "recommended" || rawPick === "all" || rawPick === "manual" || rawPick === "ai" ? rawPick : void 0;
  const rawBlankUnit = isObject(raw.options) ? raw.options.blankUnit : void 0;
  const blankUnit = rawBlankUnit === "target" ? "target" : rawBlankUnit === "word" ? "word" : void 0;
  const rawSentenceFill = isObject(raw.options) ? raw.options.sentenceFill : void 0;
  const sentenceFill = rawSentenceFill === false ? false : rawSentenceFill === true ? true : void 0;
  const examAfter = isObject(raw.options) && raw.options.examAfter === 10 ? 10 : void 0;
  const exam = normalizeGoldenExam(raw.exam, sentences, "ai");
  const options = {
    dedupe: isObject(raw.options) ? raw.options.dedupe === true : false,
    ...pick ? { pick } : {},
    ...blankUnit ? { blankUnit } : {},
    ...sentenceFill === void 0 ? {} : { sentenceFill },
    ...examAfter ? { examAfter } : {}
  };
  return {
    version: 1,
    source,
    ...str(raw.summary) ? { summary: str(raw.summary) } : {},
    outline,
    sentences: out,
    selected: selected.length ? selected : out.map((s) => s.id),
    ...aiSelected.length ? { aiSelected } : {},
    ...extraPoints.length ? { extraPoints } : {},
    ...exam.length ? { exam } : {},
    options,
    ...str(raw.updatedAt) ? { updatedAt: str(raw.updatedAt) } : {}
  };
}

// src/core/goldenAi.ts
var GOLDEN_AI_MAX_SENTENCES = 12;
function buildGoldenPrompt(input) {
  const max = Math.max(1, Math.min(GOLDEN_AI_MAX_SENTENCES, input.maxSentences ?? 10));
  const lines = input.sentences.map((s) => {
    const tr = s.translation?.trim() ? `	\u8BD1\uFF1A${s.translation.trim()}` : "";
    return `${s.id}	${s.text}${tr}`;
  });
  return [
    "\u4F60\u662F\u82F1\u8BED\u5199\u4F5C\u6559\u7EC3\u3002\u8BF7\u4ECE\u4E0B\u9762\u8FD9\u7BC7\u6587\u7AE0\u91CC\u6311\u51FA\u6700\u503C\u5F97\u300C\u4EFF\u5199\u8FC1\u79FB\u300D\u7684\u53E5\u5B50\uFF0C\u505A\u6210\u4E00\u5957\u91D1\u53E5\u7CBE\u7EC3\u3002",
    "",
    "\u6311\u9009\u6807\u51C6\uFF08\u6309\u4F18\u5148\u7EA7\uFF09\uFF1A",
    "1. \u6709\u503C\u5F97\u5B66\u7684\u53E5\u578B / \u7ED3\u6784\uFF08\u5982 in response to + n., \u2026 has become \u2026\uFF09\uFF1B",
    "2. \u6709\u65F6\u6001 / \u8BED\u6001\u91CD\u70B9\uFF08\u73B0\u5728\u5B8C\u6210\u3001\u88AB\u52A8\u3001\u865A\u62DF\u3001\u5012\u88C5\u7B49\uFF09\uFF1B",
    "3. \u6709\u53EF\u8FC1\u79FB\u7684\u642D\u914D / \u4E60\u8BED\uFF1B",
    "4. \u53E5\u5B50\u957F\u5EA6\u9002\u4E2D\uFF088\u201340 \u8BCD\uFF09\uFF0C\u4E0D\u8981\u6311\u592A\u77ED\u7684\u53E3\u6C34\u53E5\u3002",
    `\u6700\u591A\u6311 ${max} \u53E5\uFF1B\u5B81\u53EF\u5C11\u6311\uFF0C\u4E5F\u4E0D\u8981\u51D1\u6570\u3002`,
    "",
    "\u5BF9\u6BCF\u4E00\u53E5\u8F93\u51FA\uFF1A",
    "- id\uFF1A\u539F\u6837\u7167\u6284\u53E5\u5B50\u7F16\u53F7\uFF1B",
    "- zh\uFF1A\u6574\u53E5\u4E2D\u6587\uFF08\u6709\u73B0\u6210\u8BD1\u6587\u5C31\u7528\u5B83\uFF0C\u4E0D\u8981\u6539\u5199\u610F\u601D\uFF09\uFF1B",
    "- pattern\uFF1A\u4E00\u53E5\u8BDD\u70B9\u51FA\u503C\u5F97\u8FC1\u79FB\u7684\u53E5\u578B\uFF1B",
    "- tense\uFF1A\u65F6\u6001 / \u8BED\u6001\u91CD\u70B9\uFF08\u53EA\u5199\u53E5\u5B50\u771F\u5B9E\u7528\u5230\u7684\uFF09\uFF1B",
    "- note\uFF1A\u7528\u6CD5\u63D0\u9192\uFF1B\u672C\u53E5\u6240\u6709\u65E0\u6CD5\u9010\u5B57\u6316\u7A7A\u7684\u8BED\u6CD5/\u7528\u6CD5\u90FD\u53EF\u4EE5\u653E\u8FD9\u91CC\uFF0C\u4E0D\u8981\u7701\u7565\uFF1B",
    "- targets\uFF1A\u5C3D\u91CF\u8986\u76D6\u672C\u53E5\u6240\u6709\u53EF\u8FC1\u79FB\u8BED\u8A00\u70B9\uFF08phrases / idioms / collocations / words\uFF09\uFF0C\u6309\u5728\u53E5\u4E2D\u51FA\u73B0\u7684\u5148\u540E\u6392\u5217\uFF1B\u901A\u5E38 3\u201312 \u4E2A\uFF0C\u6700\u591A " + GOLDEN_TARGET_LIMIT + " \u4E2A\uFF08\u77ED\u53E5\u5C11\u3001\u957F\u53E5\u6700\u591A 20\uFF0C\u7A0B\u5E8F\u4F1A\u6309\u53E5\u957F\u518D\u622A\u65AD\uFF09\uFF0C\u4E0D\u8981\u53EA\u6311 3\u20136 \u4E2A\u3002\u6BCF\u9879\uFF1A",
    "  - en\uFF1A**\u5FC5\u987B\u662F\u539F\u53E5\u91CC\u9010\u5B57\u51FA\u73B0\u7684\u8FDE\u7EED\u7247\u6BB5**\uFF0C\u4E0D\u8981\u6539\u5199\u3001\u4E0D\u8981\u8865\u6807\u70B9\uFF1B",
    "  - zh\uFF1A\u7B80\u77ED\u4E2D\u6587\u63D0\u793A\uFF08\u586B\u7A7A\u65F6\u7ED9\u7528\u6237\u770B\uFF09\uFF1B",
    "  - kind\uFF1A\u53EA\u80FD\u662F pattern / tense / collocation / idiom / usage / word \u4E4B\u4E00\u3002",
    "",
    "\u53E6\u5916\u8F93\u51FA\uFF1A",
    "- summary\uFF1A2\u20133 \u53E5\u4E2D\u6587\u6982\u62EC\u6587\u7AE0\u6838\u5FC3\uFF1B",
    "- outline\uFF1A\u6309\u6BB5\u843D\u7ED9 { paraId, role, points }\uFF0Crole \u53EA\u80FD\u662F intro / body / conclusion\uFF0Cpoints \u662F 1\u20132 \u6761\u4E2D\u6587\u8981\u70B9\uFF1B",
    "- selected\uFF1A\u4F60\u6311\u4E2D\u7684\u53E5\u5B50 id \u6570\u7EC4\uFF0C\u548C sentences \u91CC\u7684 id \u4E00\u81F4\u3002",
    "",
    "\u786C\u89C4\u5219\uFF1A",
    "- \u53EA\u4ECE\u7ED9\u5B9A\u53E5\u5B50\u91CC\u6311\uFF0C\u4E0D\u8981\u7F16\u9020\u53E5\u5B50\uFF1B",
    "- targets.en \u5FC5\u987B\u662F\u539F\u53E5\u7684\u9010\u5B57\u7247\u6BB5\uFF1B\u8BED\u6CD5/\u7ED3\u6784/\u7528\u6CD5\u4E0D\u662F\u9010\u5B57\u7247\u6BB5\u7684\uFF0C\u653E pattern / tense / note\uFF0C\u4E0D\u8981\u786C\u9020\u6210 target\uFF1B",
    "- \u4E0D\u8981\u8F93\u51FA Markdown\u3001\u4E0D\u8981\u89E3\u91CA\uFF0C\u53EA\u8F93\u51FA\u4E00\u4E2A JSON \u5BF9\u8C61\u3002",
    "",
    "\u8F93\u51FA\u683C\u5F0F\uFF1A",
    '{"summary":"...","outline":[{"paraId":"p01","role":"intro","points":["..."]}],"selected":["s001"],"sentences":[{"id":"s001","zh":"...","pattern":"...","tense":"...","note":"...","targets":[{"en":"in response to","zh":"\u4E3A\u4E86\u5E94\u5BF9","kind":"collocation"}]}]}',
    "",
    input.title ? `\u6587\u7AE0\u6807\u9898\uFF1A${input.title}` : "",
    "\u53E5\u5B50\uFF08id	\u539F\u6587	\u8BD1\u6587\uFF09\uFF1A",
    ...lines
  ].filter(Boolean).join("\n");
}
function stripFence4(raw) {
  const m = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (m ? m[1] : raw).trim();
}
function extractJsonObject2(text) {
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}
function sanitizeJson2(s) {
  return s.replace(/\\\(/g, "[").replace(/\\\)/g, "]").replace(/\\\[/g, "[").replace(/\\\]/g, "]").replace(/\\(?![\\"/bfnrtu])/g, "");
}
function parseGoldenLesson(raw, sentences) {
  const text = stripFence4(raw);
  if (!text) return null;
  const balanced = extractJsonObject2(text);
  const candidates = [text, balanced, sanitizeJson2(text), balanced ? sanitizeJson2(balanced) : null].filter(
    (x) => !!x
  );
  for (const c of candidates) {
    try {
      const parsed = JSON.parse(c);
      const lesson = normalizeGoldenLesson(parsed, sentences);
      if (lesson) return { ...lesson, source: "ai", updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
    } catch {
    }
  }
  return null;
}
function mergeGoldenLessons(local, ai, sentences, opts = {}) {
  const byId = new Map(sentences.map((s) => [s.id, s]));
  const localContent = new Map(local.sentences.map((s) => [s.id, s]));
  const aiContent = new Map(ai.sentences.map((s) => [s.id, s]));
  const ids = [.../* @__PURE__ */ new Set([...ai.sentences.map((s) => s.id), ...local.sentences.map((s) => s.id)])];
  const merged = [];
  for (const id of ids) {
    const sentence = byId.get(id);
    if (!sentence) continue;
    const a = aiContent.get(id);
    const l = localContent.get(id) ?? buildLocalGoldenSentence(sentence);
    const targets = normalizeGoldenTargets(sentence.text, [...a?.targets ?? [], ...l.targets]);
    if (!a && !l) continue;
    merged.push({
      id,
      ...a?.zh || l.zh ? { zh: a?.zh || l.zh } : {},
      ...a?.pattern || l.pattern ? { pattern: a?.pattern || l.pattern } : {},
      ...a?.tense || l.tense ? { tense: a?.tense || l.tense } : {},
      ...a?.note || l.note ? { note: a?.note || l.note } : {},
      targets
    });
  }
  const valid = new Set(merged.map((s) => s.id));
  const preferred = opts.preferAI ? ai.selected : local.selected.length ? local.selected : ai.selected;
  const selected = preferred.filter((id) => valid.has(id));
  const exam = ai.exam?.length ? ai.exam : local.exam;
  const lesson = {
    version: 1,
    source: "merged",
    ...ai.summary || local.summary ? { summary: ai.summary || local.summary } : {},
    outline: ai.outline.length ? ai.outline : local.outline,
    sentences: merged,
    selected: selected.length ? selected : merged.map((s) => s.id),
    aiSelected: ai.selected.filter((id) => valid.has(id)),
    ...exam?.length ? { exam } : {},
    options: {
      dedupe: opts.dedupe ?? local.options?.dedupe ?? false,
      pick: opts.preferAI ? "ai" : local.options?.pick ?? "manual",
      blankUnit: opts.blankUnit ?? local.options?.blankUnit ?? "word",
      sentenceFill: opts.sentenceFill ?? local.options?.sentenceFill ?? true,
      ...local.options?.examAfter ? { examAfter: local.options.examAfter } : {}
    },
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  return lesson.options?.dedupe ? dedupeGoldenLesson(lesson) : lesson;
}

// src/core/listening.ts
function buildListeningQuizPrompt(text, opts = {}) {
  const count = opts.count && opts.count > 0 ? opts.count : 8;
  return [
    "\u4F60\u662F\u82F1\u8BED\u542C\u529B\u547D\u9898\u8001\u5E08\u3002\u8BF7\u6839\u636E\u4E0B\u9762\u8FD9\u7BC7\u6587\u7AE0\uFF0C\u4EFF\u7167\u96C5\u601D\u542C\u529B\uFF08IELTS Listening\uFF09\u51FA\u9898\u3002",
    `\u5171\u51FA ${count} \u9053\u9898\uFF0C\u96BE\u5EA6\u8D34\u8FD1\u96C5\u601D 6 \u5206\u3002`,
    "",
    "\u786C\u6027\u8981\u6C42\uFF08\u5FC5\u987B\u4E25\u683C\u9075\u5B88\uFF09\uFF1A",
    "- \u6BCF\u9053\u9898\u7684\u7B54\u6848\u90FD\u5FC5\u987B\u80FD\u5728\u539F\u6587\u91CC\u627E\u5230\u4F9D\u636E\uFF0C\u4E0D\u80FD\u9760\u5E38\u8BC6\u6216\u731C\u6D4B\uFF1B",
    "- \u9898\u578B\u53EA\u80FD\u4ECE\u4E0B\u5217\u4E09\u79CD\u91CC\u9009\uFF1A",
    "  - mcq\uFF1A\u5355\u9009\uFF0C\u7ED9 3\u20134 \u4E2A\u9009\u9879\uFF0C**\u6709\u4E14\u53EA\u6709\u4E00\u4E2A**\u6B63\u786E\u9009\u9879\uFF0C\u5E72\u6270\u9879\u8981\u5408\u7406\u4F46\u660E\u786E\u9519\u8BEF\uFF1B",
    "  - gap\uFF1A\u53E5\u5B50\u586B\u7A7A\uFF0C\u9898\u5E72\u91CC\u7528 ____ \u8868\u793A\u7A7A\uFF0C\u7B54\u6848\u5FC5\u987B\u662F\u539F\u6587\u4E2D\u51FA\u73B0\u7684**\u4E00\u4E2A\u8BCD\u6216\u77ED\u8BED**\uFF08\u7167\u6284\u539F\u6587\uFF0C\u4E0D\u6539\u5199\uFF09\uFF1B",
    "  - short\uFF1A\u7B80\u7B54\uFF0C\u7B54\u6848\u7B80\u77ED\uFF08\u4E00\u4E2A\u8BCD\u5230\u4E00\u53E5\u8BDD\uFF09\uFF0C\u540C\u6837\u4EE5\u539F\u6587\u4E3A\u51C6\uFF1B",
    "- \u6BCF\u9053\u9898\u5FC5\u987B\u7ED9 explanation\uFF1A\u7528\u4E00\u4E24\u53E5\u8BDD\u8BF4\u660E\u7B54\u6848\u4F9D\u636E\uFF0C\u5E76\u5F15\u7528\u539F\u6587\u5173\u952E\u7247\u6BB5\uFF1B",
    "- \u4E0D\u8981\u51FA\u9700\u8981\u542C\u97F3\u9891\u624D\u80FD\u5224\u65AD\u3001\u4F46\u770B\u6587\u672C\u65E0\u6CD5\u786E\u5B9A\u7B54\u6848\u7684\u9898\uFF1B\u4E0D\u8981\u91CD\u590D\u8003\u70B9\u3002",
    "",
    "\u53EA\u8F93\u51FA\u4E00\u4E2A JSON \u5BF9\u8C61\uFF0C\u4E0D\u8981\u89E3\u91CA\u3001\u4E0D\u8981 Markdown \u4EE3\u7801\u5757\u4EE5\u5916\u7684\u4EFB\u4F55\u6587\u5B57\u3002\u683C\u5F0F\uFF1A",
    '{"questions":[{"id":"q1","type":"mcq","stem":"\u9898\u5E72","options":["A","B","C"],"answer":"\u6B63\u786E\u9009\u9879\u539F\u6587","explanation":"\u4F9D\u636E"},{"id":"q2","type":"gap","stem":"The report says ____ rose.","answer":"prices","accept":["the prices"],"explanation":"\u539F\u6587\u7B2C 3 \u6BB5"}]}',
    "",
    "\u6587\u7AE0\uFF1A",
    '"""',
    text.trim(),
    '"""'
  ].join("\n");
}
function stripFence5(raw) {
  const m = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (m ? m[1] : raw).trim();
}
function asString5(v) {
  return typeof v === "string" ? v.trim() : "";
}
function normalizeType(v) {
  const t = asString5(v).toLowerCase();
  if (t === "mcq" || t === "choice" || t === "multiple_choice") return "mcq";
  if (t === "gap" || t === "blank" || t === "completion") return "gap";
  if (t === "short" || t === "short_answer") return "short";
  return null;
}
function parseListeningQuiz(raw) {
  const text = stripFence5(raw);
  if (!text) return { questions: [] };
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    return { questions: [] };
  }
  const list = Array.isArray(obj) ? obj : obj && typeof obj === "object" && Array.isArray(obj.questions) ? obj.questions : [];
  const questions = [];
  let i = 0;
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const o = item;
    const type = normalizeType(o.type);
    const stem = asString5(o.stem);
    const answer = asString5(o.answer);
    if (!type || !stem || !answer) continue;
    const options = Array.isArray(o.options) ? o.options.map(asString5).filter(Boolean) : void 0;
    if (type === "mcq") {
      if (!options || options.length < 2) continue;
      if (!options.includes(answer)) continue;
    }
    i += 1;
    const accept = Array.isArray(o.accept) ? o.accept.map(asString5).filter(Boolean) : void 0;
    questions.push({
      id: asString5(o.id) || `q${i}`,
      type,
      stem,
      ...type === "mcq" ? { options } : {},
      answer,
      ...accept && accept.length ? { accept } : {},
      explanation: asString5(o.explanation) || void 0
    });
  }
  const title = obj && typeof obj === "object" ? asString5(obj.title) : "";
  return { ...title ? { title } : {}, questions };
}

// src/core/aiPackage.ts
function buildAiJobs(input) {
  const jobs = [];
  const push = (task, label, prompt, askedWords = [], askedIds = [], idKey) => {
    const key = `${input.articleId}|${idKey ?? `${askedWords.join("\n")}|${askedIds.join("\n")}`}`;
    jobs.push({
      id: makeJobId(task, key),
      task,
      label,
      askedWords,
      askedIds,
      prompt,
      ...input.articleKey ? { articleKey: input.articleKey } : {}
    });
  };
  const base = pickTodoBase(input);
  if (input.batch.length) {
    push(
      "lookup",
      `\u6279\u91CF\u67E5\u8BCD\uFF08\u5F85\u9009 ${input.batch.length}\uFF09`,
      buildBatchLookupPrompt(input.batch.map((b) => ({ word: b.word, context: b.sentence }))),
      input.batch.map((b) => b.word)
    );
  }
  if (input.sentences.length && !input.autoVocabDone) {
    push(
      "auto_vocab",
      `\u81EA\u52A8\u6807\u8BCD\uFF08${input.vocabLevel}\uFF09`,
      buildAutoVocabPrompt(
        input.sentences.map((s) => s.text).join(" "),
        input.vocabLevel
      )
    );
  }
  for (const part of lookupChunks(base)) {
    push(
      "lookup",
      `\u8865\u9F50\u97F3\u6807/\u91CA\u4E49\uFF08${part.length}\uFF09`,
      buildBatchLookupPrompt(part.map((it) => ({ word: it.word, context: it.source?.sentenceText }))),
      part.map((it) => it.word)
    );
  }
  for (const part of confusableChunks(base, input.confusableBatchSize)) {
    push(
      "confusable",
      `\u751F\u6210\u6DF7\u6DC6\u9879\uFF08${part.length}\uFF09`,
      buildConfusablePrompt(part.map((it) => ({ word: it.word, meaning: it.meaning }))),
      part.map((it) => it.word)
    );
  }
  for (const part of exampleChunks(base)) {
    push(
      "example",
      `\u4F8B\u53E5\uFF08${part.length}\uFF09`,
      buildExamplePrompt(part.map((it) => ({ word: it.word, meaning: it.meaning ?? void 0 }))),
      part.map((it) => it.word)
    );
  }
  for (const part of phraseChunks(base)) {
    push(
      "phrase",
      `\u8BCD\u7EC4/\u4E60\u8BED\uFF08${part.length}\uFF09`,
      buildPhrasePrompt(part.map((it) => ({ word: it.word, meaning: it.meaning }))),
      part.map((it) => it.word)
    );
  }
  for (const part of contextChunks(base, input.articleId)) {
    push(
      "lookup",
      `\u6309\u672C\u7BC7\u8BED\u5883\u91CD\u67E5\uFF08${part.length}\uFF09`,
      buildBatchLookupPrompt(
        part.map((it) => ({
          word: it.word,
          context: (it.contexts ?? []).find((c) => c.fileName === input.articleId && !c.meaning)?.sentenceText || it.source?.sentenceText
        }))
      ),
      part.map((it) => it.word)
    );
  }
  const lemmaCandidates = pickLemmas(base);
  if (lemmaCandidates.length) {
    push(
      "lemma",
      `\u6821\u6B63\u539F\u5F62\uFF08${lemmaCandidates.length}\uFF09`,
      buildLemmaPrompt(lemmaCandidates.map((it) => ({ word: it.word, context: it.source?.sentenceText }))),
      lemmaCandidates.map((it) => it.word)
    );
  }
  const posCandidates = pickPos(base);
  if (posCandidates.length) {
    push(
      "pos",
      `-ing/-ed \u8FA8\u6790\uFF08${posCandidates.length}\uFF09`,
      buildPosPrompt(posCandidates.map((it) => ({ word: it.word, context: it.source?.sentenceText }))),
      posCandidates.map((it) => it.word)
    );
  }
  for (const part of markChunks(base)) {
    push(
      "grammar_mark",
      `\u8BED\u6CD5\u6807\u8BB0\uFF08${part.length}\uFF09`,
      buildGrammarMarkPrompt(part.map((it) => ({ word: it.word, meaning: it.meaning }))),
      part.map((it) => it.word)
    );
  }
  let tPos = 0;
  for (const part of sentenceChunks(input.sentences.filter((s) => !s.translation))) {
    const from = tPos + 1;
    tPos += part.length;
    push(
      "translate",
      `\u7FFB\u8BD1\uFF08\u7B2C ${from}-${tPos} \u53E5\uFF09`,
      buildTranslateAllPrompt(part.map((s) => ({ id: s.id, text: s.text }))),
      [],
      part.map((s) => s.id)
    );
  }
  let lPos = 0;
  for (const part of sentenceChunks(input.sentences.filter((s) => !hasSentenceLanguage(s)))) {
    const from = lPos + 1;
    lPos += part.length;
    push(
      "language",
      `\u8BED\u8A00\u70B9\uFF08\u7B2C ${from}-${lPos} \u53E5\uFF09`,
      buildLanguagePrompt(part.map((s) => ({ id: s.id, text: s.text }))),
      [],
      part.map((s) => s.id)
    );
  }
  if (input.sentences.length && input.hasGolden === false) {
    push(
      "golden",
      `D\u8001\u5E08\u5C0F\u8BFE\u5802\uFF08${Math.min(10, input.sentences.length)} \u53E5\uFF09`,
      buildGoldenPrompt({
        sentences: input.sentences.map((s) => ({
          id: s.id,
          text: s.text,
          ...s.translation ? { translation: s.translation } : {},
          paraId: s.paraId
        })),
        maxSentences: 10
      }),
      [],
      input.sentences.map((s) => s.id)
    );
  }
  if (input.sentences.length && !input.hasListenQuiz) {
    push(
      "listening",
      `\u542C\u529B\u7406\u89E3\u9898\uFF08${input.listenCount} \u9898\uFF09`,
      buildListeningQuizPrompt(input.sentences.map((s) => s.text).join(" "), { count: input.listenCount })
    );
  }
  return jobs;
}

// new/ai-pipeline/stage-jobs.ts
init_articleVocab();

// src/core/docSignature.ts
function docSignature(sentences) {
  let h = 5381;
  for (const s of sentences) {
    const t = s.text;
    for (let i = 0; i < t.length; i++) h = (h << 5) + h + t.charCodeAt(i) | 0;
    h = (h << 5) + h + 10 | 0;
  }
  return (h >>> 0).toString(36);
}
function articleKey(identity, sentences) {
  return `${identity}@${docSignature(sentences)}`;
}

// new/ai-pipeline/pure.mjs
var MERGED_CHUNK = 48;
var DEFAULT_ROUND_SENTENCE_LIMIT = 120;
var MAX_AUTO_WORDS = 30;
var AUTO_PICK_NORMAL = "20-30";
var AUTO_PICK_HEADING = "8-12";
function roundSentenceLimit(env = {}) {
  const n = Number(env.ROUND_SENTENCE_LIMIT ?? DEFAULT_ROUND_SENTENCE_LIMIT);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_ROUND_SENTENCE_LIMIT;
}
function isHeadingOnly(sentences = []) {
  const texts = sentences.map((s) => String(s?.text ?? "").trim()).filter(Boolean);
  if (!texts.length) return false;
  const secMarks = texts.filter((t) => /^§\s*\d+[A-Za-z]?\.?$/.test(t)).length;
  if (secMarks / texts.length >= 0.2) return true;
  if (texts.length <= 12) {
    const words = texts.reduce((n, t) => n + t.split(/\s+/).filter(Boolean).length, 0) / texts.length;
    if (words <= 5) return true;
  }
  return false;
}
function autoPickRange(headingOnly) {
  return headingOnly ? AUTO_PICK_HEADING : AUTO_PICK_NORMAL;
}
function buildAutoVocabPrompt2({ headingOnly = false, fullText = "" } = {}) {
  const range = autoPickRange(headingOnly);
  return [
    `Read the article below and pick ${range} English words that a CET-6 level learner would likely find unfamiliar and worth learning (content words; skip proper names unless culturally important).`,
    "Output ONE word per line, NO header, NO numbering, NO extra commentary, in EXACTLY this pipe-separated format (7 columns):",
    "word | /IPA/ | pos | Chinese meaning | a short phrase or clause from the article containing the word \u2014 \u4E2D\u6587 | an example sentence in English \u2014 \u4E2D\u6587\u7FFB\u8BD1 | a short English definition",
    "Example:",
    "mitigate | /\u02C8m\u026At\u026A\u0261e\u026At/ | v. | \u51CF\u8F7B\uFF1B\u7F13\u548C | to mitigate the damage \u2014 \u51CF\u8F7B\u635F\u5BB3 | The new law mitigated the crisis. \u2014 \u65B0\u6CD5\u5F8B\u7F13\u548C\u4E86\u5371\u673A\u3002 | to make something less harmful",
    "Rules: column 1 is the bare word as it appears in the article; column 5 quotes the context from the article with a Chinese gloss; column 6 is an English example with Chinese translation; column 7 is a brief English definition.",
    "",
    "ARTICLE:",
    fullText
  ].join("\n");
}
function extractAutoVocabTable(raw, { maxWords = MAX_AUTO_WORDS, normWord = (w) => w } = {}) {
  const tableLines = String(raw ?? "").split(/\r?\n/).map((line) => line.trim()).filter((line) => line.includes("|")).slice(0, maxWords);
  const table = tableLines.map((line) => {
    const parts = line.split("|");
    const w0 = parts[0].trim().replace(/^[\s\-*•\d.]+/, "");
    const okWord = /^[A-Za-z][A-Za-z'\- ]*$/.test(w0);
    return [okWord ? normWord(w0) : parts[0].trim(), ...parts.slice(1)].join(" | ");
  }).join("\n");
  const words = table.split(/\r?\n/).map((line) => line.split("|")[0].trim().replace(/^[\s\-*•\d.]+/, "")).filter((w) => /^[A-Za-z][A-Za-z'\- ]*$/.test(w)).join("\n");
  return { table, words, lines: tableLines.length };
}

// new/ai-pipeline/stage-jobs.ts
var ROUND_SENTENCE_LIMIT = roundSentenceLimit(process.env);
function mergeSentenceJobs(jobs, sentences, sentenceLimit = 0) {
  const posOf = /* @__PURE__ */ new Map();
  const byId = /* @__PURE__ */ new Map();
  sentences.forEach((s, i2) => {
    posOf.set(s.id, i2 + 1);
    byId.set(s.id, s);
  });
  const out = [];
  let i = 0;
  while (i < jobs.length) {
    const j = jobs[i];
    if ((j.task === "translate" || j.task === "language") && j.askedIds?.length) {
      const run = [];
      while (i < jobs.length && jobs[i].task === j.task && jobs[i].askedIds?.length) {
        run.push(jobs[i]);
        i++;
      }
      const allIds = run.flatMap((x) => x.askedIds);
      const ids = sentenceLimit > 0 ? allIds.slice(0, sentenceLimit) : allIds;
      const baseId = run[0].id;
      const multi = ids.length > MERGED_CHUNK;
      let k = 0;
      for (let p = 0; p < ids.length; p += MERGED_CHUNK) {
        k++;
        const partIds = ids.slice(p, p + MERGED_CHUNK);
        const part = partIds.map((sid) => byId.get(sid)).filter(Boolean);
        if (!part.length) continue;
        const from = posOf.get(partIds[0]) ?? 1;
        const to = posOf.get(partIds[partIds.length - 1]) ?? from;
        const prompt = j.task === "translate" ? buildTranslateAllPrompt(part.map((s) => ({ id: s.id, text: s.text }))) : buildLanguagePrompt(part.map((s) => ({ id: s.id, text: s.text })));
        out.push({
          ...run[0],
          id: multi ? `${baseId}-p${k}` : baseId,
          label: `${j.task === "translate" ? "\u7FFB\u8BD1" : "\u8BED\u8A00\u70B9"}\uFF08\u7B2C ${from}-${to} \u53E5\uFF09`,
          prompt,
          askedWords: [],
          askedIds: partIds
        });
      }
      continue;
    }
    out.push(j);
    i++;
  }
  return out;
}
async function buildJobsRound(book, idx, round, opts = {}) {
  const id = articleIdOf(book, idx);
  const nn = String(idx).padStart(3, "0");
  const state = await loadState(book, idx);
  const { lib } = await loadLibrary();
  const doc = await loadDoc(id);
  const articleWords = articleEntryViews(lib, id, true).map((v) => v.item);
  const hasGolden = !!doc.golden && doc.golden.source !== "local";
  const input = {
    batch: [],
    items: lib.items,
    articleWords,
    scope: "article",
    confusableBatchSize: 60,
    articleId: id,
    autoVocabDone: !!state.stages.autoVocabDone,
    hasGolden,
    sentences: doc.sentences,
    vocabLevel: "cet6",
    hasListenQuiz: !!state.stages.listenQuiz,
    listenCount: 8
  };
  const allJobs = buildAiJobs(input);
  const LITE = opts.lite ?? process.env.LITE === "1";
  const LITE_TASKS = /* @__PURE__ */ new Set(["auto_vocab", "lookup", "translate", "language"]);
  const litePool = allJobs.filter((j) => LITE_TASKS.has(j.task) && j.task !== "lookup");
  const jobs = mergeSentenceJobs(LITE ? litePool : allJobs, doc.sentences, ROUND_SENTENCE_LIMIT);
  if (LITE) {
    state.stages.lite = true;
    const fullText = doc.sentences.map((s) => s.text).join(" ");
    const headingOnly = isHeadingOnly(doc.sentences);
    state.stages.headingOnly = headingOnly;
    for (const j of jobs) {
      if (j.task !== "auto_vocab") continue;
      j.label = "\u81EA\u52A8\u6807\u8BCD+\u91CA\u4E49\uFF08cet6\uFF09";
      j.prompt = buildAutoVocabPrompt2({ headingOnly, fullText });
    }
  }
  const articleKey2 = articleKey(id, doc.sentences);
  if (jobs.length === 0) {
    state.stages.done = { at: (/* @__PURE__ */ new Date()).toISOString(), round };
    await saveState(state);
    return { total: 0, done: true, title: doc.title, articleId: id, dir: path2.join(WORK_DIR, book, nn, `round-${round}`), tasks: {}, manifest: null };
  }
  const roundDir = path2.join(WORK_DIR, book, nn, `round-${round}`);
  await ensureDir(roundDir);
  const manifest = {
    book,
    index: idx,
    articleId: id,
    title: doc.title,
    articleKey: articleKey2,
    round,
    exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
    jobs: jobs.map((j) => ({
      id: j.id,
      task: j.task,
      label: j.label,
      askedWords: j.askedWords,
      askedIds: j.askedIds,
      promptChars: j.prompt.length,
      promptFile: `${j.id}.md`
    }))
  };
  for (const j of jobs) {
    await writeFile2(path2.join(roundDir, `${j.id}.md`), j.prompt, "utf8");
  }
  await writeJson(path2.join(roundDir, "manifest.json"), manifest);
  await writeJson(path2.join(WORK_DIR, book, nn, `round-${round}.jobs.json`), {
    version: 1,
    exportedAt: manifest.exportedAt,
    articleId: id,
    articleKey: articleKey2,
    jobs
  });
  await writeFile2(
    path2.join(roundDir, "README.txt"),
    [
      `# ${book} ${id} round ${round} (${doc.title})`,
      `Jobs: ${jobs.length}`,
      "",
      `Produce ONE JSON file next to this file: round-${round}.results.json (in the parent folder of round-N/)`,
      "Shape:",
      '{"version":1,"results":[{"id":"<job id exactly>","task":"<job task>","raw":"<answer text>"}]}',
      "",
      "Read each <jobId>.md (plain prompt text), answer it following the output format INSIDE that prompt,",
      "and put the answer text into raw (JSON string). Include every job id exactly once.",
      "",
      "Jobs:",
      ...jobs.map((j) => `- ${j.id}  task=${j.task}  label=${j.label}  asked=${j.askedWords.length}w/${j.askedIds.length}s  chars=${j.prompt.length}`),
      ""
    ].join("\n"),
    "utf8"
  );
  const tasks = jobs.reduce((acc, j) => {
    acc[j.task] = (acc[j.task] ?? 0) + 1;
    return acc;
  }, {});
  return { total: jobs.length, done: false, title: doc.title, articleId: id, dir: roundDir, tasks, manifest };
}
async function main() {
  const book = process.env.BOOK ?? "elements-of-style";
  const idx = Number(process.env.IDX ?? "1");
  const round = Number(process.env.ROUND ?? "1");
  const res = await buildJobsRound(book, idx, round);
  process.stdout.write(
    "JOBS " + JSON.stringify({
      articleId: res.articleId,
      title: res.title,
      round,
      total: res.total,
      done: res.done,
      tasks: res.tasks,
      dir: res.dir
    }) + "\n"
  );
}
var __selfPath = new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
if (path2.basename(__selfPath) === "stage-jobs.ts" && process.argv[1] && path2.resolve(process.argv[1]) === path2.resolve(__selfPath)) {
  main().catch((e) => {
    console.error("STAGE-JOBS FAILED", e);
    process.exitCode = 1;
  });
}

// new/ai-pipeline/stage-apply.ts
import path4 from "node:path";

// new/ai-pipeline/lock.ts
import { mkdir as mkdir2, readFile as readFile2, rename, rm, stat as stat2, writeFile as writeFile3 } from "node:fs/promises";
import path3 from "node:path";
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
        await writeFile3(
          path3.join(dir, "owner.json"),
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
      const raw = JSON.parse(await readFile2(path3.join(dir, "owner.json"), "utf8"));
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
    const raw = JSON.parse(await readFile2(path3.join(dir, "owner.json"), "utf8"));
    if (typeof raw?.pid === "number" && raw.pid !== process.pid) return;
  } catch {
  }
  await rm(dir, { recursive: true, force: true });
}

// src/core/aiApply.ts
init_vocab();
var MISSING_PREVIEW = 20;
var EMPTY_PREVIEW = 10;
function missingWords(requested, returned) {
  const got = new Set(returned.map((w) => lemmaOf(w)));
  return requested.filter((w) => !got.has(lemmaOf(w)));
}
function head(words, n) {
  return `${words.slice(0, n).join("\u3001")}${words.length > n ? "\u2026" : ""}`;
}
function notParsed(report) {
  return { next: null, report: [report], missing: null, ok: false };
}
function applyConfusable(text, lib, askedWords) {
  const parsed = parseConfusables(text);
  if (!parsed.length) return notParsed("\u6CA1\u89E3\u6790\u51FA\u6DF7\u6DC6\u9879\uFF08\u683C\u5F0F\uFF1A\u539F\u8BCD | \u8BCD:\u91CA\u4E49 ; \u8BCD:\u91CA\u4E49\uFF09");
  const libLemmas = new Set(lib.items.map((it) => it.lemma));
  const valid = parsed.map((r) => ({
    ...r,
    confusables: r.confusables.filter((c) => c.word.trim() && lemmaOf(c.word) !== lemmaOf(r.word))
  })).filter((r) => r.confusables.length > 0);
  const applied = valid.filter((r) => libLemmas.has(lemmaOf(r.word)));
  const unknown = valid.filter((r) => !libLemmas.has(lemmaOf(r.word))).map((r) => r.word);
  const empty = parsed.filter((r) => r.confusables.every((c) => !c.word.trim() || lemmaOf(c.word) === lemmaOf(r.word))).map((r) => r.word);
  const missing = missingWords(askedWords, valid.map((r) => r.word));
  const report = [`\u6210\u529F\u5199\u5165 ${applied.length} \u4E2A\u8BCD\u7684\u6DF7\u6DC6\u9879`];
  if (missing.length) report.push(`AI \u672A\u8FD4\u56DE ${missing.length} \u4E2A\uFF1A${head(missing, MISSING_PREVIEW)}`);
  if (empty.length) report.push(`\u5185\u5BB9\u65E0\u6548 ${empty.length} \u4E2A\uFF08\u7F3A\u6709\u6548\u6613\u6DF7\u8BCD\uFF09\uFF1A${head(empty, EMPTY_PREVIEW)}`);
  if (unknown.length) report.push(`\u8BCD\u5E93\u91CC\u6CA1\u6709 ${unknown.length} \u4E2A\uFF1A${head(unknown, EMPTY_PREVIEW)}`);
  return {
    next: applied.length ? applyConfusables(lib, applied, "ai") : null,
    report,
    missing: missing.length ? { task: "confusable", words: missing } : null,
    ok: true
  };
}
function applyExample(text, lib) {
  const rows = parseExampleTable(text);
  if (!rows.length) return notParsed("\u6CA1\u89E3\u6790\u51FA\u4F8B\u53E5\uFF08\u683C\u5F0F\uFF1A\u5355\u8BCD | \u82F1 | \u4E2D | \u82F1 | \u4E2D\uFF09");
  const next = applyExamples(lib, rows);
  const written = next.items.filter((it, i) => it !== lib.items[i]).length;
  const unknown = rows.map((r) => r.word).filter((w) => !findItem(lib, w));
  const report = [`\u89E3\u6790 ${rows.length} \u884C\uFF0C\u5B9E\u9645\u5199\u5165 ${written} \u4E2A\u8BCD\u7684\u4F8B\u53E5`];
  if (unknown.length) report.push(`\u8BCD\u5E93\u91CC\u627E\u4E0D\u5230\u8FD9 ${unknown.length} \u4E2A\uFF08\u8BCD\u5F62\u4E0D\u4E00\u81F4\uFF1F\uFF09\uFF1A${head(unknown, EMPTY_PREVIEW)}`);
  return {
    next: written ? next : null,
    report,
    missing: null,
    ok: true
  };
}
function findItem(lib, word) {
  const lemma = lemmaOf(word);
  const nw = normalizeWord(word);
  return lib.items.some((it) => it.lemma === lemma || normalizeWord(it.word) === nw);
}
function applyPhrase(text, lib, askedWords) {
  const rows = parsePhraseTable(text);
  if (!rows.length) return notParsed("\u6CA1\u89E3\u6790\u51FA\u8BCD\u7EC4/\u4E60\u8BED\uFF08\u683C\u5F0F\uFF1A\u5355\u8BCD | \u8BCD\u7EC41\uFF1B\u8BCD\u7EC42 | \u4E60\u8BED1\uFF1B\u4E60\u8BED2\uFF09");
  const next = applyPhrases(lib, rows);
  const missing = missingWords(askedWords, rows.map((r) => r.word));
  const written = next.items.filter((it, i) => it !== lib.items[i]).length;
  const report = [`\u89E3\u6790 ${rows.length} \u884C\uFF0C\u5B9E\u9645\u5199\u5165 ${written} \u4E2A\u8BCD\u7EC4\u7684\u8BCD\u7EC4/\u4E60\u8BED`];
  if (missing.length) report.push(`AI \u672A\u8FD4\u56DE ${missing.length} \u4E2A\uFF1A${head(missing, MISSING_PREVIEW)}`);
  return {
    next: written ? next : null,
    report,
    missing: missing.length ? { task: "phrase", words: missing } : null,
    ok: true
  };
}
function applyGrammarMark(text, lib, askedWords) {
  const rows = parseGrammarMarkTable(text);
  if (!rows.length)
    return notParsed("\u6CA1\u89E3\u6790\u51FA\u8BED\u6CD5\u6807\u8BB0\uFF08\u683C\u5F0F\uFF1A\u5355\u8BCD | \u6807\u8BB01\uFF1B\u6807\u8BB02\uFF0C\u6807\u8BB0\u53D6\u53EF\u6570/\u4E0D\u53EF\u6570/\u53CA\u7269/\u4E0D\u53CA\u7269\u2026\uFF09");
  const missing = missingWords(askedWords, rows.map((r) => r.word));
  const report = [`\u5DF2\u6807\u6CE8 ${rows.length} \u4E2A\u8BCD\u7684\u8BED\u6CD5\u6807\u8BB0`];
  if (missing.length) report.push(`AI \u672A\u8FD4\u56DE ${missing.length} \u4E2A\uFF1A${head(missing, MISSING_PREVIEW)}`);
  return {
    next: applyGrammarMarks(lib, rows),
    report,
    missing: missing.length ? { task: "grammar_mark", words: missing } : null,
    ok: true
  };
}
function applyLemma(text, lib, askedWords) {
  const parsed = parseLemmaTable(text);
  if (!parsed.length) return notParsed("\u6CA1\u89E3\u6790\u51FA\u539F\u5F62\uFF08\u683C\u5F0F\uFF1A\u539F\u8BCD\u5F62 | \u539F\u5F62\uFF09");
  const pairs = parsed.filter((p) => canRewriteTo(p.from, p.to));
  const refused = parsed.filter((p) => !canRewriteTo(p.from, p.to));
  const before = lib.items.length;
  const next = dedupeLibrary(applyLemmaMap(lib, pairs));
  const changed = pairs.filter((p) => normalizeWord(p.from) !== normalizeWord(p.to)).length;
  const merged = before - next.items.length;
  const report = [`\u6821\u6B63 ${changed} \u4E2A\u8BCD\u5F62\uFF08\u5171 ${parsed.length} \u884C\uFF09`];
  if (merged > 0) report.push(`\u5408\u5E76\u53BB\u91CD ${merged} \u4E2A`);
  if (refused.length)
    report.push(
      `\u62D2\u7EDD ${refused.length} \u4E2A\u300C\u6D3E\u751F\u8BCD\u5F53\u539F\u5F62\u300D\uFF1A${head(
        refused.map((p) => `${p.from}\u2192${p.to}`),
        MISSING_PREVIEW
      )}`
    );
  const missing = missingWords(askedWords, parsed.map((p) => p.from));
  if (missing.length) report.push(`AI \u672A\u8FD4\u56DE ${missing.length} \u4E2A\uFF1A${head(missing, MISSING_PREVIEW)}`);
  return { next, report, missing: missing.length ? { task: "lemma", words: missing } : null, ok: true };
}
function applyPos(text, lib, askedWords) {
  const rows = parsePosTable(text);
  if (!rows.length)
    return notParsed("\u6CA1\u89E3\u6790\u51FA\u8FA8\u6790\u7ED3\u679C\uFF08\u5E94\u4E3A 8 \u5217\uFF1A\u539F\u5F62 | \u5F53\u524D\u5F62\u5F0F | \u2026 | \u6700\u51C6\u786E\u8BCD\u6027\u6807\u6CE8\uFF09");
  const before = lib.items.length;
  const next = dedupeLibrary(applyPosAnalysis(lib, rows));
  const merged = before - next.items.length;
  const surfaces = rows.map((r) => normalizeWord(r.surface)).filter(Boolean);
  const missing = askedWords.filter((w) => {
    const nw = normalizeWord(w);
    return !surfaces.some((s) => nw === s || nw.split(" ").includes(s));
  });
  const report = [`\u5DF2\u5199\u56DE ${rows.length} \u6761\u8FA8\u6790`];
  if (merged > 0) report.push(`\u5408\u5E76\u53BB\u91CD ${merged} \u4E2A`);
  if (missing.length) report.push(`AI \u672A\u8986\u76D6 ${missing.length} \u4E2A\uFF1A${head(missing, MISSING_PREVIEW)}`);
  return { next, report, missing: missing.length ? { task: "pos", words: missing } : null, ok: true };
}
function applyTableTask(task, text, lib, askedWords) {
  switch (task) {
    case "confusable":
      return applyConfusable(text, lib, askedWords);
    case "example":
      return applyExample(text, lib);
    case "phrase":
      return applyPhrase(text, lib, askedWords);
    case "grammar_mark":
      return applyGrammarMark(text, lib, askedWords);
    case "lemma":
      return applyLemma(text, lib, askedWords);
    case "pos":
      return applyPos(text, lib, askedWords);
  }
}

// src/reader/apply/analysis.ts
init_ecdict();
init_vocab();
init_dictionary();
function applyAnalysisResult(ctx) {
  const {
    text,
    task,
    askedWords,
    askedIds,
    sentence,
    sentenceForWord,
    articleTitle,
    articleKey: articleKey2,
    articleIdentity,
    recordActivity,
    setDoc,
    setPendingSave,
    currentLibrary,
    commit
  } = ctx;
  const result = parseAnalysis(text);
  const report = [];
  let missing = null;
  let next = currentLibrary;
  if (result.words?.length) {
    const dict2 = dictionary();
    const wordsForApply = result.words.map((w) => {
      const hit = dict2 ? resolveWord(dict2, w.word) : null;
      const mw = mwldLookupWord(w.word);
      const e = hit?.entry;
      const fieldSources = {};
      const ph = mw?.phonetic || e?.phonetic;
      const phonetic = w.phonetic || (ph ? `/${ph.replace(/^\/+|\/+$/g, "")}/` : void 0);
      let partOfSpeech = w.partOfSpeech || void 0;
      const meaning = w.meaning || (e?.zh ? glossForPos(e.zh, partOfSpeech || "") : void 0);
      if (!w.partOfSpeech) {
        partOfSpeech = w.meaning ? void 0 : posFromGloss(meaning) || normalizePos(mw?.pos || e?.pos || "") || void 0;
      }
      const definition = w.definition || mw?.en || (e?.en ? glossForPos(e.en, partOfSpeech || "") : void 0);
      if (phonetic) fieldSources.phonetic = w.phonetic ? "ai" : "dict";
      if (partOfSpeech) fieldSources.partOfSpeech = w.partOfSpeech ? "ai" : "dict";
      if (meaning) fieldSources.meaning = w.meaning ? "ai" : "dict";
      if (definition) fieldSources.definition = w.definition ? "ai" : "dict";
      return {
        ...w,
        word: hit?.lemma ?? w.word,
        phonetic,
        partOfSpeech,
        meaning,
        definition,
        fieldSources: Object.keys(fieldSources).length ? fieldSources : void 0
      };
    });
    let applied = next;
    for (const w of wordsForApply) {
      const source = sentenceForWord(w.word);
      applied = applyWordAnalysis(applied, [w], /* @__PURE__ */ new Date(), {
        articleId: articleTitle || articleKey2 || "\u624B\u52A8\u7C98\u8D34",
        fileName: articleIdentity,
        sentenceId: source.sentenceId,
        sentenceText: source.sentence
      });
    }
    next = dedupeLibrary(applied);
  }
  if (result.sentences?.length) {
    const map = new Map(result.sentences.map((x) => [x.sentenceId, x]));
    setDoc(
      (d) => d ? {
        ...d,
        sentences: d.sentences.map((s) => {
          const a = map.get(s.id);
          if (!a) return s;
          return {
            ...s,
            translation: a.translation ?? s.translation,
            grammarNote: a.grammarNote ?? s.grammarNote,
            collocations: a.collocations ? [.../* @__PURE__ */ new Set([...s.collocations, ...a.collocations])] : s.collocations,
            vocab: a.vocab ? [.../* @__PURE__ */ new Set([...s.vocab, ...a.vocab])] : s.vocab
          };
        })
      } : d
    );
    recordActivity("read", result.sentences.length);
  }
  const fellBack = !result.words?.length && !result.sentences?.length && !!task && !!sentence;
  if (fellBack && task) {
    const updated = applyToSentence(sentence, task, text);
    setDoc((d) => d ? { ...d, sentences: d.sentences.map((x) => x.id === updated.id ? updated : x) } : d);
  }
  if (!result.words?.length && !result.sentences?.length && !fellBack) {
    return { report: ["\u6CA1\u89E3\u6790\u51FA\u53EF\u7528\u5185\u5BB9\uFF08\u67E5\u8BCD\u8868\u683C / \u9010\u53E5\u7FFB\u8BD1 / JSON\uFF09\uFF1B\u68C0\u67E5\u683C\u5F0F\u540E\u91CD\u8BD5"], missing: null, ok: false };
  }
  commit(next);
  if (result.sentences?.length || fellBack) setPendingSave(true);
  if (result.words?.length) {
    report.push(`\u5DF2\u586B\u5165 ${result.words.length} \u4E2A\u8BCD\u6761`);
    if (askedWords.length) {
      const m = missingWords(askedWords, result.words.map((w) => w.word));
      if (m.length) {
        report.push(`AI \u672A\u8FD4\u56DE ${m.length} \u4E2A\uFF1A${m.slice(0, 20).join("\u3001")}${m.length > 20 ? "\u2026" : ""}`);
        missing = { task: "lookup", words: m };
      }
    }
    const noPhon = result.words.filter((w) => !w.phonetic).length;
    const noMean = result.words.filter((w) => !w.meaning).length;
    if (noPhon) report.push(`\u5176\u4E2D ${noPhon} \u4E2A\u6CA1\u97F3\u6807`);
    if (noMean) report.push(`\u5176\u4E2D ${noMean} \u4E2A\u6CA1\u91CA\u4E49`);
  }
  if (result.sentences?.length) {
    report.push(`\u5DF2\u66F4\u65B0 ${result.sentences.length} \u53E5`);
    if (askedIds.length) {
      const got = new Set(result.sentences.map((x) => x.sentenceId));
      const m = askedIds.filter((id) => !got.has(id));
      if (m.length) {
        report.push(`AI \u672A\u8FD4\u56DE ${m.length} \u53E5\uFF1A${m.slice(0, 20).join("\u3001")}${m.length > 20 ? "\u2026" : ""}`);
      }
    }
  }
  if (fellBack) report.push("\u5DF2\u6309\u6240\u9009\u53E5\u5B50\u843D\u4E0A\u7ED3\u679C");
  return { report: report.length ? report : ["\u5DF2\u5E94\u7528"], missing, ok: true };
}

// src/reader/apply/autoVocab.ts
init_ecdict();
init_vocab();
init_dictionary();

// src/reader/labels.ts
var AI_BATCH_NAME = "D\u6307\u5BFC\u6307\u5BFC\u6307\u5BFC";

// src/reader/apply/autoVocab.ts
function applyAutoVocab(ctx) {
  const {
    text,
    currentLibrary,
    ecdictLevel,
    articleText,
    batchItemsFromWords,
    autoVocabDirect,
    commitBatchItems,
    mergeBatch
  } = ctx;
  const parsed = text.split(/[\s,，、;；\n\r]+/).map(cleanVocabWord).filter((w) => w.length >= 2 && /^[A-Za-z][A-Za-z'\-]*$/.test(w));
  let words = [...new Set(parsed)];
  if (!words.length) return { report: ["\u6CA1\u89E3\u6790\u51FA\u5355\u8BCD\uFF08AI \u5E94\u6BCF\u884C\u4E00\u4E2A\u5355\u8BCD\uFF09"], missing: null, ok: false };
  let within = 0;
  let rare = 0;
  let unknown = 0;
  let fellBack = false;
  const notes = [];
  const dict2 = dictionary();
  if (dict2) {
    const byLemma = /* @__PURE__ */ new Map();
    for (const w of words) {
      const lemma = dictLemmaOf(dict2, w) ?? w;
      const key = lemma.toLowerCase();
      if (!byLemma.has(key)) byLemma.set(key, lemma);
    }
    const kept = [];
    for (const w of byLemma.values()) {
      const verdict = levelVerdict(dict2, w, ecdictLevel);
      if (verdict === "within") within++;
      else if (verdict === "rare") rare++;
      else {
        if (verdict === "unknown") unknown++;
        kept.push(w);
      }
    }
    if (kept.length) words = kept;
    else if (words.length) fellBack = true;
  }
  const MIN_AUTO = 12;
  if (dict2 && words.length < MIN_AUTO && articleText.trim()) {
    const fromAi = words.length;
    const have = new Set(words.map((w) => lemmaOf(w)));
    const extra = pickAboveLevelWords(dict2, articleText, ecdictLevel, 40).filter((w) => !have.has(lemmaOf(w))).slice(0, 40 - words.length);
    if (extra.length) {
      words = [...words, ...extra];
      notes.push(`AI \u53EA\u7ED9\u4E86 ${fromAi} \u4E2A\uFF0C\u79BB\u7EBF\u8865 ${extra.length} \u4E2A`);
    }
  }
  if (!words.length)
    return { report: ["\u81EA\u52A8\u6807\u8BCD\u6CA1\u4EA7\u51FA\u8BCD\uFF08\u6362\u300C\u8BCD\u6C47\u6807\u51C6\u300D\u540E\u91CD\u8BD5\uFF0C\u6216\u70B9\u300C\u5F00\u542F\u81EA\u52A8\u6807\u8BCD\u300D\u91CD\u8DD1\uFF09"], missing: null, ok: true };
  if (fellBack) notes.push("\u8BCD\u5178\u628A\u8FD9\u4E9B\u8BCD\u90FD\u5224\u6210\u300C\u975E\u8D85\u7EB2\u300D\uFF0C\u5DF2\u6309 AI \u539F\u8BCD\u4FDD\u7559");
  if (within) notes.push(`\u6EE4\u6389 ${within} \u4E2A\u672C\u6863\u4EE5\u5185`);
  if (rare) notes.push(`\u6EE4\u6389 ${rare} \u4E2A\u592A\u751F\u50FB`);
  if (unknown) notes.push(`${unknown} \u4E2A\u8BCD\u5178\u672A\u6536\u5F55\u5DF2\u4FDD\u7559`);
  const note = notes.length ? `\uFF08${notes.join("\uFF1B")}\uFF09` : "";
  const existing = new Set(currentLibrary.items.map((it) => it.lemma));
  const newCount = words.filter((w) => !existing.has(lemmaOf(w))).length;
  const mergedCount = words.length - newCount;
  const split = mergedCount > 0 ? `\uFF08\u65B0 ${newCount} \xB7 \u5DF2\u5728\u751F\u8BCD\u672C ${mergedCount}\uFF09` : "";
  const items = batchItemsFromWords(words, "ai");
  if (autoVocabDirect) {
    commitBatchItems(items);
    return {
      report: [`\u5DF2\u76F4\u63A5\u52A0\u5165\u751F\u8BCD\u672C ${words.length} \u4E2A\u8BCD${split}${note}`, `\u4E0B\u6B21${AI_BATCH_NAME}\u4F1A\u8865\u9F50\u5B83\u4EEC\u7684\u97F3\u6807/\u91CA\u4E49`],
      missing: null,
      ok: true
    };
  }
  mergeBatch(items);
  return {
    report: [`\u5DF2\u52A0\u5165\u5F85\u9009 ${words.length} \u4E2A\u8BCD${split}${note}\uFF0C\u53EF\u589E\u5220\u540E\u518D\u67E5\u8BCD`],
    missing: null,
    ok: true
  };
}

// src/reader/apply/goldenLesson.ts
function applyGoldenLesson(ctx) {
  const { doc, setDoc, setPendingSave } = ctx;
  if (!doc || !doc.sentences.length) return { report: ["\u5148\u6253\u5F00\u4E00\u7BC7\u6587\u7AE0"], missing: null, ok: false };
  const lesson = parseGoldenLesson(ctx.text, doc.sentences);
  if (!lesson) {
    return {
      report: ["\u6CA1\u89E3\u6790\u51FA\u91D1\u53E5\u8BFE\uFF08\u9700\u8981 JSON\uFF1A{summary, outline, selected, sentences:[{id, targets}]}\uFF09\uFF1B\u574F\u76EE\u6807\u4F1A\u88AB\u4E22\u6389"],
      missing: null,
      ok: false
    };
  }
  setDoc((d) => {
    if (!d) return d;
    const local = buildLocalGoldenLesson(d.sentences, d.paragraphs, { selected: d.golden?.selected ?? [] });
    const merged = mergeGoldenLessons(local, lesson, d.sentences, {
      preferAI: !d.golden || d.golden.source === "local",
      dedupe: d.golden?.options?.dedupe
    });
    return { ...d, golden: merged };
  });
  setPendingSave(true);
  const targetCount = lesson.sentences.reduce((n, s) => n + s.targets.length, 0);
  return {
    report: [
      `\u5DF2\u751F\u6210 D\u8001\u5E08\u5C0F\u8BFE\u5802\uFF1A${lesson.sentences.length} \u53E5 / ${targetCount} \u4E2A\u5B66\u4E60\u70B9`,
      "\u6253\u5F00\u9876\u680F\u300CD\u8001\u5E08\u5C0F\u8BFE\u5802\u300D\u5F00\u59CB\u7EC3\uFF1B\u5DF2\u638C\u63E1\u8FDB\u5EA6\u6309\u53E5\u5B50\u5185\u5BB9\u6307\u7EB9\u4FDD\u7559"
    ],
    missing: null,
    ok: true
  };
}

// src/reader/apply/language.ts
function applyLanguageTask(ctx) {
  const rows = parseLanguage(ctx.text);
  if (!rows.length)
    return { report: ['\u6CA1\u89E3\u6790\u51FA\u8BED\u8A00\u70B9\uFF08\u9700\u8981 JSON\uFF1A{"sentences":[{"id":\u2026}] }\uFF09'], missing: null, ok: false };
  ctx.setDoc((d) => d ? { ...d, sentences: applyLanguage(d.sentences, rows) } : d);
  ctx.setPendingSave(true);
  ctx.recordActivity("write", rows.length);
  const got = new Set(rows.map((r) => r.id));
  const missing = ctx.askedIds.filter((id) => !got.has(id));
  const report = [`\u5DF2\u5199\u5165 ${rows.length} \u53E5\u8BED\u8A00\u70B9`];
  if (missing.length) {
    report.push(`AI \u672A\u8FD4\u56DE ${missing.length} \u53E5\uFF1A${missing.slice(0, 20).join("\u3001")}${missing.length > 20 ? "\u2026" : ""}`);
  }
  return { report, missing: null, ok: true };
}

// src/reader/apply/listening.ts
function applyListening(ctx) {
  const quiz = parseListeningQuiz(ctx.text);
  if (!quiz.questions.length)
    return { report: ['\u6CA1\u89E3\u6790\u51FA\u9898\u76EE\uFF08\u9700\u8981\u4E25\u683C JSON\uFF1A{"questions":[\u2026] }\uFF0C\u542B type/stem/answer\uFF09'], missing: null, ok: false };
  ctx.setListenQuiz(quiz);
  try {
    localStorage.setItem("reader:listening:" + ctx.listeningKey, JSON.stringify(quiz));
  } catch {
  }
  return { report: [`\u5DF2\u751F\u6210 ${quiz.questions.length} \u9053\u9898`, "\u70B9\u5DE5\u5177\u680F\u300C\u7406\u89E3\u9898\u300D\u5F00\u59CB\u4F5C\u7B54"], missing: null, ok: true };
}

// src/reader/apply/tableTasks.ts
var TABLE_TASKS = {
  confusable: "confusable",
  example: "example",
  phrase: "phrase",
  grammar_mark: "grammar_mark",
  lemma: "lemma",
  pos: "pos"
};
function applyTableTaskIfAny(ctx) {
  const tableTask = ctx.task ? TABLE_TASKS[ctx.task] : void 0;
  if (!tableTask) return null;
  const out = applyTableTask(tableTask, ctx.text, ctx.currentLibrary, ctx.askedWords);
  if (out.next) ctx.commit(out.next);
  return { report: out.report, missing: out.missing, ok: out.ok };
}

// src/reader/apply/writing.ts
function applyImitationTask(ctx) {
  const task = parseImitationTask(ctx.text);
  if (!task)
    return { report: ["\u6CA1\u89E3\u6790\u51FA\u4EFF\u5199\u4EFB\u52A1\uFF08\u9700\u8981 JSON\uFF1A{task, model, rubric}\uFF09"], missing: null, ok: false };
  ctx.setWritingTask(task);
  ctx.setWritingFeedback(null);
  return { report: [`\u5DF2\u751F\u6210\u4EFF\u5199\u4EFB\u52A1\uFF08${task.rubric.length} \u4E2A\u7EF4\u5EA6\uFF09`], missing: null, ok: true };
}
function applyWritingFeedback(ctx) {
  const parsed = parseWritingFeedbackDetailed(ctx.text, { answer: ctx.writingText });
  const feedback = parsed?.feedback;
  if (!feedback)
    return {
      report: ["\u6CA1\u89E3\u6790\u51FA\u6279\u6539\u7ED3\u679C\uFF08\u9700\u8981 JSON\uFF1A{version, scores, issues, recommendations, polished}\uFF09"],
      missing: null,
      ok: false
    };
  let task = ctx.writingTask;
  const round = task?.round ?? 1;
  const targets = round > 1 ? task?.revisionTargets ?? [] : [];
  if (targets.length) {
    feedback.verification = parseRevisionChecks(ctx.text, { targets, newText: ctx.writingText }) ?? missingRevisionChecks(targets);
  }
  if (task && round === 1) {
    const picked = pickRevisionTargets(feedback.issues);
    if (picked.length) {
      task = { ...task, revisionTargets: picked };
      ctx.setWritingTask(task);
    }
  }
  ctx.setWritingFeedback(feedback);
  ctx.setWritingHistory(
    (history) => addWritingRecord(history, {
      at: (/* @__PURE__ */ new Date()).toISOString(),
      articleId: ctx.articleIdentity,
      articleTitle: ctx.articleTitle || void 0,
      model: ctx.writingModel,
      text: ctx.writingText,
      feedback,
      task: task ?? void 0
    })
  );
  ctx.recordActivity("write", 1);
  const report = [
    `\u6279\u6539\u5B8C\u6210\uFF1A${feedback.total}/${feedback.max}\uFF0C${feedback.issues.length} \u5904\u4FEE\u6539`
  ];
  if (targets.length) {
    const checks = feedback.verification?.checks ?? [];
    const fixed = checks.filter((check) => check.status === "fixed").length;
    report.push(`\u672C\u8F6E\u9A8C\u6536\uFF1A${fixed}/${checks.length} \u6761\u5DF2\u4FEE`);
  } else if (task?.revisionTargets?.length) {
    report.push(`\u672C\u8F6E\u5148\u76EF ${task.revisionTargets.length} \u6761\u95EE\u9898\uFF1B\u6309\u6279\u6539\u610F\u89C1\u91CD\u5199\u540E\u518D\u9A8C\u6536`);
  }
  const dropped = parsed.dropped;
  if (dropped.issues || dropped.recommendations) {
    report.push(`\u5DF2\u5FFD\u7565 ${dropped.issues} \u6761\u65E0\u6CD5\u5B9A\u4F4D\u7684\u95EE\u9898\u3001${dropped.recommendations} \u6761\u65E0\u6548\u8BED\u8A00\u70B9`);
  }
  if (dropped.inferred) report.push(`${dropped.inferred} \u6761\u7F3A rule/key\uFF0C\u5DF2\u81EA\u52A8\u5F52\u7C7B`);
  if (dropped.paragraphRubric) report.push("\u6BB5\u843D\u8BC4\u5206\u4E0D\u5B8C\u6574\uFF0C\u5DF2\u5FFD\u7565");
  return { report, missing: null, ok: true };
}

// src/reader/apply/createApplyTaskResult.ts
var HANDLERS = {
  auto_vocab: applyAutoVocab,
  golden: applyGoldenLesson,
  listening: applyListening,
  language: applyLanguageTask,
  imitation: applyImitationTask,
  feedback: applyWritingFeedback
};
function rejectIfArticleChanged(ctx) {
  const askedKey = ctx.meta?.articleKey;
  if (askedKey && ctx.articleKey && askedKey !== ctx.articleKey) {
    return {
      report: ["\u6587\u7AE0\u5DF2\u5207\u6362\uFF0C\u8FD9\u4EFD\u7ED3\u679C\u672A\u5E94\u7528\uFF1B\u5207\u56DE\u539F\u6587\u7AE0\u518D\u8D34\u4E00\u6B21"],
      missing: null,
      ok: false
    };
  }
  return null;
}
function createApplyTaskResult(params) {
  return (task, raw, askedWords, askedIds, meta) => {
    const text = raw.trim();
    if (!text) return { report: [], missing: null, ok: false };
    const currentLibrary = params.libraryRef.current;
    const commit = (next) => {
      params.libraryRef.current = next;
      params.persist(next);
    };
    const ctx = { ...params, task, text, askedWords, askedIds, meta, currentLibrary, commit };
    const rejected = rejectIfArticleChanged(ctx);
    if (rejected) return rejected;
    const table = applyTableTaskIfAny(ctx);
    if (table) return table;
    const handler = task ? HANDLERS[task] : void 0;
    return handler ? handler(ctx) : applyAnalysisResult(ctx);
  };
}

// src/core/aiApplyResult.ts
function applyAiResults(results, jobs, applyTaskResult) {
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const lines = [];
  const appliedIds = [];
  let okCount = 0;
  let failCount = 0;
  let autoVocab = false;
  for (const r of results) {
    const job = r.id ? byId.get(r.id) : void 0;
    const task = job?.task ?? (isAiJobTask(r.task) ? r.task : null);
    if (!task) {
      lines.push(`\u8DF3\u8FC7\uFF1A\u627E\u4E0D\u5230\u4EFB\u52A1\uFF08id=${r.id || "\u65E0"}\uFF09`);
      failCount++;
      continue;
    }
    const res = applyTaskResult(
      task,
      r.raw,
      job?.askedWords ?? r.askedWords ?? [],
      job?.askedIds ?? r.askedIds ?? [],
      job?.articleKey ? { articleKey: job.articleKey } : void 0
    );
    if (res.ok) {
      okCount++;
      if (job) {
        appliedIds.push(job.id);
        if (job.task === "auto_vocab") autoVocab = true;
      }
    } else {
      failCount++;
    }
    lines.push(`\u3010${job?.label ?? task}\u3011${res.report[0] ?? (res.ok ? "\u5DF2\u5E94\u7528" : "\u672A\u89E3\u6790")}`);
  }
  return { okCount, failCount, lines, appliedIds, autoVocab };
}

// new/ai-pipeline/stage-apply.ts
init_analysis();
init_vocab();
init_word();
init_dictionary();
init_ecdict();
function itemsFromWords(sentences, words, via) {
  return words.map((w) => {
    const key = lemmaOf(w);
    const hit = sentences.find(
      (x) => wordSpans(x.text).some((t) => t.text.toLowerCase() === w.toLowerCase() || lemmaOf(t.text) === key)
    );
    return { word: w, sentence: hit ? hit.text : "", sentenceId: hit ? hit.id : null, via };
  });
}
async function applyRound(book, idx, round) {
  const id = articleIdOf(book, idx);
  const nn = String(idx).padStart(3, "0");
  const baseDir = path4.join(WORK_DIR, book, nn);
  const jobsFile = await readJson(path4.join(baseDir, `round-${round}.jobs.json`));
  const resultsFile = await readJson(
    path4.join(baseDir, `round-${round}.results.json`)
  );
  const lock = path4.join(WORK_DIR, ".apply-lock");
  await acquireLock(lock);
  try {
    await ensureDict();
    const state = await loadState(book, idx);
    const loaded = await loadLibrary();
    let base = loaded.base;
    const prevLib = loaded.lib;
    const prevCompact = loaded.compact;
    const doc = await loadDoc(id);
    const listeningKey = articleKey(id, doc.sentences);
    const holder = {
      lib: loaded.lib,
      doc,
      quiz: null,
      libDirty: false,
      docDirty: false,
      pendingBatch: [],
      activity: {}
    };
    const libraryRef = { current: holder.lib };
    const persist = (lib) => {
      holder.lib = lib;
      libraryRef.current = lib;
      holder.libDirty = true;
    };
    const commitBatchItems = (items) => {
      let lib = holder.lib;
      for (const it of items) {
        lib = markWord(lib, {
          word: it.word,
          articleId: "D\u6307\u5BFC\u6307\u5BFC\u6307\u5BFC",
          fileName: id,
          sentenceId: it.sentenceId,
          sentenceText: it.sentence,
          origin: "auto",
          via: it.via ?? "ai"
        }).library;
      }
      persist(lib);
    };
    const buildParams = () => ({
      library: holder.lib,
      libraryRef,
      sentence: null,
      persist,
      mergeBatch: (items) => {
        holder.pendingBatch.push(...items);
      },
      batchItemsFromWords: (words, via) => itemsFromWords(holder.doc.sentences, words, via ?? "ai"),
      autoVocabDirect: true,
      commitBatchItems,
      articleTitle: doc.title,
      articleKey: null,
      articleIdentity: id,
      doc: holder.doc,
      listeningKey,
      writingModel: "",
      writingText: "",
      writingTask: null,
      recordActivity: (cat, n = 1) => {
        holder.activity[cat] = (holder.activity[cat] ?? 0) + n;
      },
      ecdictLevel: "cet6",
      articleText: holder.doc.sentences.map((s) => s.text).join(" "),
      sentenceForWord: (w) => {
        const it = itemsFromWords(holder.doc.sentences, [w], "ai")[0];
        return { sentence: it.sentence, sentenceId: it.sentenceId };
      },
      setDoc: (fn) => {
        holder.doc = typeof fn === "function" ? fn(holder.doc) : fn;
        holder.docDirty = true;
      },
      setPendingSave: () => {
      },
      setListenQuiz: (q) => {
        holder.quiz = q;
      },
      setWritingTask: () => {
      },
      setWritingFeedback: () => {
      },
      setWritingHistory: () => {
      }
    });
    const applyFn = (task, raw, askedWords, askedIds, meta) => createApplyTaskResult(buildParams())(task, raw, askedWords, askedIds, meta);
    const combinedAuto = [];
    const dictNow = dictionary();
    const normWord = (w) => {
      const hit = dictNow ? resolveWord(dictNow, w) : null;
      return hit?.lemma ?? w;
    };
    const resultsForApply = resultsFile.results.map((r) => {
      if (r.task === "auto_vocab" && typeof r.raw === "string" && r.raw.includes("|")) {
        const { table, words } = extractAutoVocabTable(r.raw, { maxWords: MAX_AUTO_WORDS, normWord });
        combinedAuto.push(table);
        return { ...r, raw: words };
      }
      return r;
    });
    const summary = applyAiResults(resultsForApply, jobsFile.jobs, applyFn);
    for (const raw of combinedAuto) {
      const out = applyFn("lookup", raw, [], []);
      for (const line of out.report) summary.lines.push("[auto_vocab\u2192lookup] " + line);
    }
    const lemmaFix = [];
    if (summary.okCount > 0) {
      const selfLemmas = /* @__PURE__ */ new Set();
      for (const r of resultsFile.results) {
        if (r.task !== "lemma") continue;
        for (const line of String(r.raw ?? "").split(/\r?\n/)) {
          const [from, to] = line.split("|").map((x) => (x ?? "").trim());
          if (!from || !to) continue;
          if (normalizeWord(to) === normalizeWord(from)) selfLemmas.add(normalizeWord(from));
        }
      }
      if (selfLemmas.size) {
        const before = holder.lib;
        const rename2 = /* @__PURE__ */ new Map();
        const items = before.items.map((it) => {
          if (selfLemmas.has(normalizeWord(it.word)) && it.lemma !== normalizeWord(it.word)) {
            lemmaFix.push(it.word + "->" + normalizeWord(it.word));
            if (it.lemma) rename2.set(it.lemma, normalizeWord(it.word));
            return { ...it, lemma: normalizeWord(it.word), id: "vocab:" + normalizeWord(it.word) };
          }
          return it;
        });
        if (lemmaFix.length) {
          const articleEntries2 = (before.articleEntries ?? []).map(
            (e) => e && rename2.has(e.lemma) ? { ...e, lemma: rename2.get(e.lemma) } : e
          );
          holder.lib = dedupeLibrary({ ...before, items, articleEntries: articleEntries2 });
          libraryRef.current = holder.lib;
          holder.libDirty = true;
        }
      }
    }
    let quiz = holder.quiz;
    const memKey = "reader:listening:" + listeningKey;
    if (!quiz && memStore.has(memKey)) {
      try {
        quiz = JSON.parse(memStore.get(memKey));
      } catch {
        quiz = null;
      }
    }
    let docUpdatedAt = null;
    if (holder.docDirty) docUpdatedAt = await saveDoc(holder.doc);
    let vocabUpdatedAt = null;
    let saveMode = null;
    if (holder.libDirty) {
      const saved = await saveLibrarySmart(prevLib, holder.lib, base, { prevCompact });
      vocabUpdatedAt = saved.updatedAt;
      base = vocabUpdatedAt;
      saveMode = saved.mode;
    }
    if (summary.autoVocab) state.stages.autoVocabDone = true;
    if (quiz) state.stages.listenQuiz = quiz;
    state.stages.activity = {
      ...state.stages.activity ?? {},
      ...Object.fromEntries(Object.entries(holder.activity).map(([k, v]) => [k, (state.stages.activity?.[k] ?? 0) + v]))
    };
    const today = (/* @__PURE__ */ new Date()).toLocaleDateString("sv-SE");
    const prevProgress = state.stages.progress;
    const translated = (holder.doc.sentences ?? []).filter((s) => s.translation).length;
    const dayBase = prevProgress ? prevProgress.day === today ? Number(prevProgress.base ?? 0) : Number(prevProgress.translated ?? 0) : 0;
    state.stages.progress = {
      day: today,
      base: Math.min(dayBase, translated),
      translated,
      at: (/* @__PURE__ */ new Date()).toISOString()
    };
    const rounds = Array.isArray(state.stages.rounds) ? state.stages.rounds : [];
    rounds.push({
      round,
      at: (/* @__PURE__ */ new Date()).toISOString(),
      jobs: jobsFile.jobs.length,
      results: resultsFile.results.length,
      okCount: summary.okCount,
      failCount: summary.failCount,
      appliedIds: summary.appliedIds,
      lines: summary.lines,
      saveMode,
      translated
    });
    state.stages.rounds = rounds;
    if (vocabUpdatedAt) state.stages.vocabUpdatedAt = vocabUpdatedAt;
    await saveState(state);
    const log = {
      book,
      index: idx,
      round,
      at: (/* @__PURE__ */ new Date()).toISOString(),
      okCount: summary.okCount,
      failCount: summary.failCount,
      appliedIds: summary.appliedIds,
      lines: summary.lines,
      docDirty: holder.docDirty,
      docUpdatedAt,
      libDirty: holder.libDirty,
      vocabUpdatedAt,
      saveMode,
      translated,
      todaySentences: translated - Math.min(dayBase, translated),
      autoVocab: summary.autoVocab,
      listeningKey,
      listeningQuiz: !!quiz,
      pendingBatch: holder.pendingBatch.length,
      activity: holder.activity,
      lemmaFix,
      stateStages: Object.keys(state.stages)
    };
    await writeJson(path4.join(baseDir, `round-${round}.apply.json`), log);
    return log;
  } finally {
    await releaseLock(lock);
  }
}
async function main2() {
  const book = process.env.BOOK ?? "elements-of-style";
  const idx = Number(process.env.IDX ?? "1");
  const round = Number(process.env.ROUND ?? "1");
  const log = await applyRound(book, idx, round);
  console.log("APPLY", JSON.stringify(log, null, 1));
}
var __selfPath2 = new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
if (path4.basename(__selfPath2) === "stage-apply.ts" && process.argv[1] && path4.resolve(process.argv[1]) === path4.resolve(__selfPath2)) {
  main2().catch((e) => {
    console.error("STAGE-APPLY FAILED", e);
    process.exitCode = 1;
  });
}

// new/ai-pipeline/stage-advance.ts
function pad3(n) {
  return String(n).padStart(3, "0");
}
async function advanceOne(book, idx, lite) {
  const baseDir = path5.join(WORK_DIR, book, pad3(idx));
  let outcome = "waiting";
  let exitCode = 0;
  for (let iter = 0; iter < 40; iter++) {
    let state = await loadState(book, idx);
    if (state.stages?.done) {
      outcome = "done";
      break;
    }
    const rounds = Array.isArray(state.stages?.rounds) ? state.stages.rounds : [];
    if (rounds.length) {
      const last = Math.max(...rounds.map((r) => Number(r.round) || 0));
      const latest = [...rounds].reverse().find((r) => Number(r.round) === last);
      if (latest && Number(latest.failCount) > 0) {
        console.error(`\u2717 \u4E0A\u4E00\u6B21 apply \u6709 ${latest.failCount} \u6761\u5931\u8D25\uFF08round ${last}\uFF09:`);
        for (const l of (latest.lines ?? []).slice(0, 12)) console.error("   " + l);
        console.error(`\u4FEE\u597D raw \u540E\u5728 round-${last} \u76EE\u5F55\u91CD\u8DD1\u672C\u547D\u4EE4\u3002`);
        exitCode = 2;
        outcome = "failed";
        break;
      }
    }
    const lastApplied = rounds.length ? Math.max(...rounds.map((r) => Number(r.round) || 0)) : 0;
    let round = lastApplied + 1;
    const manifestPath = path5.join(baseDir, `round-${round}`, "manifest.json");
    if (!existsSync2(manifestPath)) {
      const res = await buildJobsRound(book, idx, round, { lite });
      if (res.done) {
        console.log(`JOBS round=${round} total=0 done=true`);
        outcome = "done";
        break;
      }
      console.log(
        "JOBS " + JSON.stringify({ index: idx, round, total: res.total, tasks: res.tasks, dir: res.dir, done: res.done })
      );
    }
    const manifest = await readJson(manifestPath);
    const jobs = Array.isArray(manifest?.jobs) ? manifest.jobs : [];
    const rawDir = path5.join(baseDir, `round-${round}`, "raw");
    const pending = jobs.filter((j) => !existsSync2(path5.join(rawDir, `${j.id}.txt`)));
    if (pending.length) {
      console.log(`PENDING round=${round} total=${jobs.length} pending=${pending.length} dir=${path5.join(baseDir, `round-${round}`)}`);
      for (const j of pending) console.log(`  - ${j.id} [${j.task}] ${j.label ?? ""}`);
      outcome = "waiting";
      break;
    }
    const results = [];
    for (const j of jobs) {
      const raw = readFileSync(path5.join(rawDir, `${j.id}.txt`), "utf8").replace(/^\uFEFF/, "").trim();
      results.push({ id: j.id, task: j.task, raw });
    }
    await ensureDir(baseDir);
    const resultsPath = path5.join(baseDir, `round-${round}.results.json`);
    await writeJson(resultsPath, { version: 1, results });
    console.log(`RESULTS round=${round} written=${results.length}/${jobs.length}`);
    const log = await applyRound(book, idx, round);
    console.log(
      `APPLIED round=${round} ok=${log.okCount} fail=${log.failCount} save=${log.saveMode ?? "none"} translated=${log.translated} lemmaFix=${(log.lemmaFix ?? []).length}`
    );
    if (Number(log.failCount) > 0) {
      const bad = (log.lines ?? []).filter((l) => /失败|missing|缺失|没解析|无效| ×|✗/.test(l));
      console.error("APPLY failures: " + (bad.length ? bad.slice(0, 8).join(" / ") : "\u770B " + baseDir + `\\round-${round}.apply.json`));
      exitCode = 2;
      outcome = "failed";
      break;
    }
    state = await loadState(book, idx);
    if (state.stages?.done) {
      outcome = "done";
      break;
    }
  }
  if (outcome === "done") console.log("DONE");
  console.log(`ADVANCE ${outcome}`);
  return { outcome, exitCode };
}
async function main3() {
  const book = process.env.BOOK;
  if (!book) throw new Error("BOOK env is required");
  const idxRaw = String(process.env.IDX ?? "1").trim();
  const indices = idxRaw.includes(",") ? idxRaw.split(",").map((s) => Number(s.trim())).filter((n) => Number.isFinite(n) && n > 0) : [Number(idxRaw || "1")];
  if (!indices.length) throw new Error("IDX must include at least one index");
  const lite = process.env.LITE === "1";
  const batch = indices.length > 1;
  let exitCode = 0;
  for (const idx of indices) {
    if (batch) console.log(`@@ADVANCE_BEGIN ${idx}`);
    const res = await advanceOne(book, idx, lite);
    if (batch) console.log(`@@ADVANCE_END ${idx} ${res.outcome}`);
    if (res.exitCode) exitCode = res.exitCode;
    if (res.outcome === "failed") break;
  }
  if (exitCode) process.exitCode = exitCode;
}
main3().catch((e) => {
  console.error("STAGE-ADVANCE FAILED", e);
  process.exitCode = 1;
});
