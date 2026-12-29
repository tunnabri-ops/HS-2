#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const { analyze } = require('../src/analyze');
const { fix, reportMarkdown } = require('../src/fix');

const HELP = `HS-2 — offline writing-style linter

Usage:
  hs2 [file]                 Analyse a file (or stdin when no file is given)
  hs2 --json [file]          Print the full result as JSON
  hs2 --report [file]        Print a Markdown report
  hs2 --fix [file]           Print text with safe deterministic fixes applied
  hs2 --fix --write file     Apply fixes in place
  hs2 --fail-over N [file]   Exit 1 when the slop score is above N (CI gate)
  hs2 --help                 This help

The slop score runs 0 (clean) to 100. Lower is cleaner.
`;

function readInput(file) {
  if (file) return fs.readFileSync(file, 'utf8');
  return fs.readFileSync(0, 'utf8');
}

function main(argv) {
  const args = [...argv];
  if (args.includes('--help') || args.includes('-h')) {
    process.stdout.write(HELP);
    return 0;
  }
  const json = args.includes('--json');
  const report = args.includes('--report');
  const doFix = args.includes('--fix');
  const write = args.includes('--write');
  let failOver = null;
  const failIdx = args.indexOf('--fail-over');
  if (failIdx !== -1) {
    failOver = Number(args[failIdx + 1]);
    if (!Number.isFinite(failOver)) {
      process.stderr.write('--fail-over needs a number\n');
      return 2;
    }
    args.splice(failIdx, 2);
  }
  const file = args.find((a) => !a.startsWith('--'));

  let text;
  try {
    text = readInput(file);
  } catch (err) {
    process.stderr.write(`Cannot read input: ${err.message}\n`);
    return 2;
  }
  if (!text.trim()) {
    process.stderr.write('Input is empty\n');
    return 2;
  }

  if (doFix) {
    const fixed = fix(text);
    if (write) {
      if (!file) {
        process.stderr.write('--write needs a file argument\n');
        return 2;
      }
      fs.writeFileSync(file, fixed.text);
      process.stderr.write(`Applied ${fixed.changes.length} fix(es) to ${file}\n`);
    } else {
      process.stdout.write(fixed.text.endsWith('\n') ? fixed.text : fixed.text + '\n');
      process.stderr.write(`Applied ${fixed.changes.length} fix(es)\n`);
    }
    return 0;
  }

  const result = analyze(text);
  if (json) {
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } else if (report) {
    process.stdout.write(reportMarkdown(result, file ? `Style report: ${file}` : 'Writing style report'));
  } else {
    process.stdout.write(`Slop score: ${result.score}/100 (grade ${result.grade}) — ${result.findings.length} finding(s) in ${result.stats.words} words\n`);
    for (const f of result.findings) {
      process.stdout.write(`  ${f.line}:${f.col} [${f.severity}] ${f.rule}: "${f.match}" — ${f.suggestion}\n`);
    }
  }

  if (failOver !== null && result.score > failOver) {
    process.stderr.write(`Score ${result.score} is over the limit ${failOver}\n`);
    return 1;
  }
  return 0;
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = { main };
