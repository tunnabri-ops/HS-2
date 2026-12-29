'use strict';

const { PHRASES } = require('./rules');

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchCase(replacement, original) {
  if (!replacement) return '';
  if (original[0] === original[0].toUpperCase() && original[0] !== original[0].toLowerCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

// Deterministic, conservative fixes only: phrase swaps with a known plain
// replacement, filler deletion, and punctuation tidying. Anything that needs
// judgement is left for the writer and stays in the findings list.
function fix(text) {
  if (typeof text !== 'string') throw new TypeError('fix(text) expects a string');
  let out = text;
  const changes = [];

  const fixable = PHRASES
    .filter(([, , , replacement]) => replacement !== null && replacement !== undefined)
    .sort((a, b) => b[0].length - a[0].length);

  for (const [phrase, , , replacement] of fixable) {
    const re = new RegExp(`${/^[A-Za-z0-9]/.test(phrase) ? '\\b' : ''}${escapeRegExp(phrase)}${/[A-Za-z0-9]$/.test(phrase) ? '\\b' : ''}`, 'gi');
    out = out.replace(re, (match) => {
      const next = matchCase(replacement, match);
      changes.push({ from: match, to: next });
      return next;
    });
  }

  const tidy = [
    [/!{2,}/g, '!'],
    [/\s+([,.!?;:])/g, '$1'],
    [/([.!?])\s*,\s*/g, '$1 '],
    [/ {2,}/g, ' '],
    [/^\s*,\s*/gm, ''],
    [/\n{3,}/g, '\n\n'],
  ];
  for (const [re, replacement] of tidy) {
    out = out.replace(re, (...args) => {
      const whole = args[0];
      const groups = args.slice(1, -2);
      let next = replacement;
      groups.forEach((g, i) => { next = next.replace(`$${i + 1}`, g || ''); });
      if (next !== whole) changes.push({ from: whole, to: next });
      return next;
    });
  }

  // Capitalise a sentence start left lowercase by a deleted opener
  out = out.replace(/(^|[.!?]\s+)([a-z])/g, (m, prefix, ch) => prefix + ch.toUpperCase());

  return { text: out.trim() + (text.endsWith('\n') ? '\n' : ''), changes };
}

function reportMarkdown(result, title = 'Writing style report') {
  const lines = [
    `# ${title}`,
    '',
    `Slop score: **${result.score}/100** (grade ${result.grade}) — lower is cleaner.`,
    '',
    `- Words: ${result.stats.words}`,
    `- Sentences: ${result.stats.sentences} (avg ${result.stats.avgSentenceWords} words, std-dev ${result.stats.sentenceStdDev})`,
    `- Findings: ${result.findings.length} (high ${result.stats.bySeverity.high}, medium ${result.stats.bySeverity.medium}, low ${result.stats.bySeverity.low})`,
    '',
  ];
  if (!result.findings.length) {
    lines.push('No findings. The text reads clean by these rules.');
  } else {
    lines.push('| Line:Col | Severity | Rule | Match | Suggestion |', '|---|---|---|---|---|');
    for (const f of result.findings) {
      const match = String(f.match).replace(/\|/g, '\\|').slice(0, 80);
      lines.push(`| ${f.line}:${f.col} | ${f.severity} | ${f.rule} | ${match} | ${f.suggestion} |`);
    }
  }
  return lines.join('\n') + '\n';
}

module.exports = { fix, reportMarkdown };
