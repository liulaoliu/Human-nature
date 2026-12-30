#!/bin/bash
# pipeline runner: bash new/ai-pipeline/run.sh <dict|jobs|apply|results> <book> <idx> [round]
cd /i/Examples/Stutterer || exit 1
cmd="$1"; book="$2"; idx="$3"; round="${4:-1}"
wd="new/ai-pipeline/work/$book/$idx"
mkdir -p "$wd"
case "$cmd" in
  dict)
    BOOK="$book" IDX="$idx" node_modules/.bin/vite-node new/ai-pipeline/stage-dict.ts > "$wd/dict.log.txt" 2>&1
    echo "exit=$?"
    grep -a -E '^(DICT|STATE|Error)' "$wd/dict.log.txt" | cut -c1-1500
    ;;
  jobs)
    BOOK="$book" IDX="$idx" ROUND="$round" node_modules/.bin/vite-node new/ai-pipeline/stage-jobs.ts > "$wd/jobs-$round.log.txt" 2>&1
    echo "exit=$?"
    grep -a '^JOBS' "$wd/jobs-$round.log.txt" | cut -c1-1500
    ;;
  apply)
    BOOK="$book" IDX="$idx" ROUND="$round" node_modules/.bin/vite-node new/ai-pipeline/stage-apply.ts > "$wd/apply-$round.log.txt" 2>&1
    echo "exit=$?"
    grep -a -A 45 '^APPLY' "$wd/apply-$round.log.txt" | head -50
    ;;
  results)
    node new/ai-pipeline/make-results.mjs "new/ai-pipeline/work/$book/$idx/round-$round"
    ;;
  *)
    echo "unknown cmd $cmd"; exit 1
    ;;
esac
