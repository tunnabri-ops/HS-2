'use strict';

const { PHRASES, INTENSIFIERS, HEDGES, PATTERNS } = require('./rules');

const SEVERITY_WEIGHT = { high: 8, medium: 4, low: 2 };

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function lineCol(text, index) {
  const before = text.slice(0, index);
  const line = before.split('\n').length;
  const col = index - before.lastIndexOf('\n');
  return { line, col };
}

function splitSentences(text) {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function wordsOf(text) {
  return text.toLowerCase().match(/[\p{L}\p{N}'-]+/gu) || [];
}

function analyze(text) {
  if (typeof text !== 'string') throw new TypeError('analyze(text) expects a string');
  const findings = [];
  const add = (rule, severity, index, match, suggestion) => {
    const { line, col } = lineCol(text, index);
    findings.push({ rule, severity, index, line, col, match, suggestion });
  };

  // Phrase rules (longest first so specific phrases win over substrings)
  const claimed = [];
  const overlaps = (start, end) => claimed.some(([a, b]) => start < b && end > a);
  const phrases = [...PHRASES].sort((a, b) => b[0].length - a[0].length);
  for (const [phrase, severity, suggestion] of phrases) {
    const re = new RegExp(`${/^[A-Za-z0-9]/.test(phrase) ? '\\b' : ''}${escapeRegExp(phrase)}${/[A-Za-z0-9]$/.test(phrase) ? '\\b' : ''}`, 'gi');
    let m;
    while ((m = re.exec(text)) !== null) {
      if (!overlaps(m.index, m.index + m[0].length)) {
        claimed.push([m.index, m.index + m[0].length]);
        add('phrase', severity, m.index, m[0], suggestion);
      }
      if (m.index === re.lastIndex) re.lastIndex += 1;
    }
  }

  // Structural patterns
  for (const pattern of PATTERNS) {
    const re = new RegExp(pattern.regex.source, pattern.regex.flags);
    let m;
    while ((m = re.exec(text)) !== null) {
      add(pattern.id, pattern.severity, m.index, m[0].trim(), pattern.suggestion);
      if (m.index === re.lastIndex) re.lastIndex += 1;
    }
  }

  const words = wordsOf(text);
  const sentences = splitSentences(text);
  const wordCount = words.length;

  // Density rules: only flag when a habit is clearly overused
  const density = (list, rule, perThousand, severity, suggestion) => {
    const hits = [];
    for (const word of list) {
      const re = new RegExp(`\\b${escapeRegExp(word)}\\b`, 'gi');
      let m;
      while ((m = re.exec(text)) !== null) hits.push({ index: m.index, match: m[0] });
    }
    const allowed = Math.max(2, Math.floor((wordCount / 1000) * perThousand));
    if (hits.length > allowed) {
      hits.sort((a, b) => a.index - b.index);
      for (const hit of hits.slice(allowed)) add(rule, severity, hit.index, hit.match, suggestion);
    }
    return hits.length;
  };

  const intensifierCount = density(INTENSIFIERS, 'intensifier', 6, 'low',
    'Intensifiers weaken the sentence. Cut it or give a number.');
  const hedgeCount = density(HEDGES, 'hedge', 5, 'low',
    'Hedging stacks up. Commit to the claim or drop it.');

  // Em-dash density
  const emDashes = [...text.matchAll(/—|--/g)];
  const emAllowed = Math.max(1, Math.floor(wordCount / 250));
  if (emDashes.length > emAllowed) {
    for (const m of emDashes.slice(emAllowed)) {
      add('em-dash', 'low', m.index, m[0], 'Em dashes everywhere is a stock rhythm. Use a comma or a full stop.');
    }
  }

  // Rule-of-three lists, repeated
  const triads = [...text.matchAll(/\b[\p{L}'-]+,\s+[\p{L}'-]+,\s+(?:and|or)\s+[\p{L}'-]+/giu)];
  if (triads.length > 2) {
    for (const m of triads.slice(2)) {
      add('rule-of-three', 'low', m.index, m[0], 'Repeated three-item lists sound generated. Vary the count.');
    }
  }

  // Passive voice heuristic: be-verb + past participle
  const passive = [...text.matchAll(/\b(?:is|are|was|were|be|been|being)\s+(?:\w+ly\s+)?\w+(?:ed|en)\b/gi)];
  const passiveAllowed = Math.max(2, Math.floor(sentences.length / 4));
  if (passive.length > passiveAllowed) {
    for (const m of passive.slice(passiveAllowed)) {
      add('passive-voice', 'low', m.index, m[0], 'Passive voice hides the actor. Name who did it.');
    }
  }

  // Sentence rhythm: uniform length or very long average
  const lengths = sentences.map((s) => wordsOf(s).length).filter((n) => n > 0);
  let avgSentence = 0;
  let sentenceStdDev = 0;
  if (lengths.length) {
    avgSentence = lengths.reduce((a, b) => a + b, 0) / lengths.length;
    const variance = lengths.reduce((a, n) => a + (n - avgSentence) ** 2, 0) / lengths.length;
    sentenceStdDev = Math.sqrt(variance);
  }
  if (lengths.length >= 6 && sentenceStdDev < 3) {
    add('uniform-rhythm', 'medium', 0, `${lengths.length} sentences`,
      'Every sentence is about the same length. Mix short and long sentences.');
  }
  if (avgSentence > 28) {
    add('long-sentences', 'medium', 0, `avg ${avgSentence.toFixed(1)} words/sentence`,
      'Sentences average over 28 words. Split the longest ones.');
  }

  // Repeated sentence starters
  const starters = new Map();
  for (const s of sentences) {
    const first = (wordsOf(s)[0] || '').toLowerCase();
    if (first) starters.set(first, (starters.get(first) || 0) + 1);
  }
  for (const [word, count] of starters) {
    if (sentences.length >= 8 && count / sentences.length > 0.3) {
      add('repeated-starter', 'low', 0, `"${word}" starts ${count}/${sentences.length} sentences`,
        'Too many sentences start the same way. Reorder a few.');
    }
  }

  findings.sort((a, b) => a.index - b.index || SEVERITY_WEIGHT[b.severity] - SEVERITY_WEIGHT[a.severity]);

  // Slop score: weighted findings against text length, saturating at 100 so
  // even a very dense paragraph still shows improvement after fixes.
  const weighted = findings.reduce((sum, f) => sum + SEVERITY_WEIGHT[f.severity], 0);
  const score = wordCount ? Math.round((100 * weighted) / (weighted + wordCount * 0.35)) : 0;
  const grade = score <= 5 ? 'A' : score <= 15 ? 'B' : score <= 30 ? 'C' : score <= 50 ? 'D' : 'F';

  return {
    score,
    grade,
    findings,
    stats: {
      words: wordCount,
      sentences: sentences.length,
      avgSentenceWords: Number(avgSentence.toFixed(1)),
      sentenceStdDev: Number(sentenceStdDev.toFixed(1)),
      intensifiers: intensifierCount,
      hedges: hedgeCount,
      emDashes: emDashes.length,
      triads: triads.length,
      passiveHits: passive.length,
      bySeverity: {
        high: findings.filter((f) => f.severity === 'high').length,
        medium: findings.filter((f) => f.severity === 'medium').length,
        low: findings.filter((f) => f.severity === 'low').length,
      },
    },
  };
}

module.exports = { analyze, splitSentences, wordsOf, SEVERITY_WEIGHT };
