# HS-2

An offline writing-style linter that flags the phrases and rhythms that make
text sound machine-made, scores it, and applies the fixes that are safe to
automate. Zero dependencies, no API key, nothing leaves your machine.

Inspired by [farrashaykar/not-just-x](https://github.com/farrashaykar/not-just-x);
this is an original implementation with its own rules and code.

## What it checks

- **Stock phrases** — 70+ English clichés and filler lines ("in today's
  fast-paced world", "unlock the power of", "look no further"…) plus common
  Bangla filler ("উল্লেখ্য যে", "পরিশেষে বলা যায়"…), each with a concrete
  suggestion instead of a bare warning.
- **Structural tells** — the "not just X, but Y" and "it's not X, it's Y"
  frames, exclamation and emoji runs.
- **Habits, by density** — intensifiers, hedges, em dashes, repeated
  rule-of-three lists, and passive voice, flagged only past a per-length
  allowance so normal use is not punished.
- **Rhythm** — uniform sentence length, very long average sentences, and
  repeated sentence starters.

Every finding carries line:column, severity, the exact match, and what to do
about it. The **slop score** runs 0 (clean) to 100 with an A–F grade.

## Quick start

Requires Node.js 18+. No install step.

```bash
# Analyse a file, or pipe text in
node bin/hs2.js draft.md
cat draft.md | node bin/hs2.js

# Machine-readable or Markdown report
node bin/hs2.js --json draft.md
node bin/hs2.js --report draft.md > report.md

# Apply safe deterministic fixes (filler deletion, plain-word swaps)
node bin/hs2.js --fix draft.md
node bin/hs2.js --fix --write draft.md

# CI gate: fail when the score is over 25
node bin/hs2.js --fail-over 25 draft.md
```

Example output on `examples/sample.txt`:

```
Slop score: 79/100 (grade F) — 16 finding(s) in 52 words
  1:1 [high] phrase: "In today's fast-paced world" — Delete the throat-clearing opener.
  1:30 [medium] phrase: "it's worth noting that" — Delete it and state the point directly.
  ...
```

## Web studio

```bash
npm start          # http://localhost:4173  (PORT env to change)
```

Paste a draft, analyse it, apply safe fixes, compare the score before/after,
and download a Markdown report. The same engine is exposed as JSON APIs:
`POST /api/analyze`, `POST /api/fix`, `POST /api/report`, `GET /api/health`
(each takes `{ "text": "..." }`, 512 KB max).

## Use as a library

```js
const { analyze } = require('./src/analyze');
const { fix } = require('./src/fix');

const result = analyze(text);   // { score, grade, findings, stats }
const cleaned = fix(text);      // { text, changes }
```

An agent-ready `SKILL.md` is included so AI assistants can run the linter on
their own drafts before sending them.

## Honest limits

- This is a style linter, not an AI detector. It cannot tell who or what
  wrote a text, and a low score does not prove a human wrote it.
- Rules are heuristics: passive-voice detection is a pattern match, and some
  flagged phrases are fine in context. Findings are prompts to reconsider,
  not verdicts.
- The fixer only makes mechanical swaps. Anything needing judgement (a
  "game-changer" claim, a not-just-but frame) is flagged, never rewritten
  for you, so facts and voice stay yours.
- English rules are the deepest; Bangla coverage is filler phrases and
  sentence rhythm, not full Bangla style checking.

## Tests

```bash
npm test   # 20 tests, node:test, no dependencies
```

## License

MIT — see [LICENSE](LICENSE).
