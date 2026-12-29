# HS-2 — Writing Style Linter (agent skill)

Use this before sending any long-form draft (post, README, email, article) to
check whether it reads like machine-made filler.

## Run it

```bash
node bin/hs2.js --json < draft.txt     # findings with line:column + score
node bin/hs2.js --fix < draft.txt      # safe mechanical fixes applied
node bin/hs2.js --fail-over 25 draft.md  # exit 1 if score > 25
```

Or start the studio (`npm start`, port 4173) and `POST /api/analyze` with
`{ "text": "..." }`.

## How to act on findings

1. Apply `--fix` first; it only deletes filler and swaps buzzwords for plain
   words, so facts are untouched.
2. For each remaining high/medium finding, rewrite that sentence yourself:
   state the concrete fact, number, or example the cliché was hiding.
3. Re-run until the score is 15 or below (grade B) for public writing.
4. Never delete a fact just to lower the score. A specific claim with one
   flagged word beats a vague claim with none.

## Limits

HS-2 is a style linter, not an AI detector. It flags habits, not authorship.
English rules are deepest; Bangla filler phrases are covered too.
