import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const [book, idx] = process.argv.slice(2);
const p = resolve(HERE, 'state', book, `${idx}.json`);
if (!existsSync(p)) { console.log('no state', p); process.exit(0); }
const s = JSON.parse(readFileSync(p, 'utf8'));
const st = s.stages || {};
console.log('done=', !!st.done, 'at', st.doneAt || '', 'vocabUpdatedAt=', s.vocabUpdatedAt || '');
console.log('dict=', JSON.stringify(st.dict));
console.log('autoVocabDone=', st.autoVocabDone, 'lite=', st.lite, 'stages=', Object.keys(st).join(','));
for (const r of (st.rounds || [])) {
  console.log(`round ${r.round}: ok=${r.okCount} fail=${r.failCount}`);
  for (const l of (r.lines || [])) console.log('   ', l);
  for (const f of (r.failures || [])) console.log('   FAIL', JSON.stringify(f));
}
