// Scratch validator: check raw answers against round manifest (id coverage, JSON, pipe columns).
import fs from 'node:fs';
import path from 'node:path';

const [book, ...idxs] = process.argv.slice(2);
const work = path.join(import.meta.dirname, 'work', book);
for (const idx of idxs) {
  const dir = path.join(work, String(idx).padStart(3, '0'), 'round-1');
  const man = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const problems = [];
  for (const job of man.jobs) {
    const f = path.join(dir, 'raw', job.id + '.txt');
    if (!fs.existsSync(f)) { problems.push(`${job.id}: missing raw`); continue; }
    const raw = fs.readFileSync(f, 'utf8').trim();
    if (!raw) { problems.push(`${job.id}: empty`); continue; }
    if (job.task === 'translate') {
      const lines = raw.split(/\r?\n/).filter((l) => l.trim());
      const ids = lines.map((l) => l.split('|')[0].trim());
      if (JSON.stringify(ids) !== JSON.stringify(job.askedIds)) problems.push(`${job.id}: ids mismatch (${ids.length} vs ${job.askedIds.length})`);
    } else if (job.task === 'language') {
      try {
        const j = JSON.parse(raw);
        const rows = Array.isArray(j) ? j : j.sentences;
        const ids = (rows || []).map((r) => r.id);
        if (JSON.stringify(ids) !== JSON.stringify(job.askedIds)) problems.push(`${job.id}: ids mismatch (${ids.length} vs ${job.askedIds.length})`);
        const bad = (rows || []).filter((r) => !r || typeof r.id !== 'string' || typeof r.structure !== 'string' || typeof r.grammar !== 'string' || !Array.isArray(r.idioms) || !Array.isArray(r.phrases) || !Array.isArray(r.usage));
        if (bad.length) problems.push(`${job.id}: ${bad.length} rows with bad fields`);
      } catch (e) { problems.push(`${job.id}: JSON parse failed: ${e.message}`); }
    } else if (job.task === 'auto_vocab') {
      const lines = raw.split(/\r?\n/).filter((l) => l.trim());
      const bad = lines.filter((l) => l.split('|').length !== 7);
      if (bad.length) problems.push(`${job.id}: ${bad.length} lines with != 7 cols`);
      if (lines.length < 20 || lines.length > 30) problems.push(`${job.id}: ${lines.length} lines (want 20-30)`);
    }
  }
  console.log(idx, problems.length ? problems.join(' ; ') : `OK (${man.jobs.length} jobs)`);
}
