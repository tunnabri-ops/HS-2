'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { analyze, splitSentences } = require('../src/analyze');
const { fix, reportMarkdown } = require('../src/fix');
const { createServer } = require('../src/server');

const SLOP = "In today's fast-paced world, it's worth noting that our cutting-edge platform is not just a tool, but also a game-changer. Furthermore, it leverages a wide range of robust features to unlock the power of seamless collaboration. In conclusion, look no further!!";
const CLEAN = 'The ferry left at six. Rain hit the windows hard enough that nobody talked for a while. By the time we reached the far bank, the driver had already put the kettle on.';

test('flags stock phrases with line and column', () => {
  const r = analyze(SLOP);
  const matches = r.findings.map((f) => f.match.toLowerCase());
  assert.ok(matches.some((m) => m.includes("fast-paced world")));
  assert.ok(matches.some((m) => m.includes('worth noting')));
  assert.ok(r.findings.every((f) => f.line >= 1 && f.col >= 1));
});

test('detects the not-just-but frame as high severity', () => {
  const r = analyze('This is not just a hammer, but also a symbol.');
  assert.ok(r.findings.some((f) => f.rule === 'not-just-but' && f.severity === 'high'));
});

test('slop scores far above clean prose', () => {
  assert.ok(analyze(SLOP).score > 30);
  assert.ok(analyze(CLEAN).score <= 15);
  assert.ok(analyze(SLOP).score > analyze(CLEAN).score);
});

test('grade boundaries follow the score', () => {
  assert.equal(analyze(CLEAN).grade, analyze(CLEAN).score <= 5 ? 'A' : 'B');
  assert.ok(['D', 'F', 'C'].includes(analyze(SLOP).grade));
});

test('stats count words and sentences', () => {
  const r = analyze('One two three. Four five!');
  assert.equal(r.stats.words, 5);
  assert.equal(r.stats.sentences, 2);
});

test('empty text scores zero without crashing', () => {
  const r = analyze('');
  assert.equal(r.score, 0);
  assert.equal(r.findings.length, 0);
});

test('analyze rejects non-string input', () => {
  assert.throws(() => analyze(42), TypeError);
  assert.throws(() => fix(null), TypeError);
});

test('repeated rule-of-three lists are flagged', () => {
  const text = 'It is fast, cheap, and reliable. It is simple, clear, and honest. It is small, light, and tough. It is open, free, and yours.';
  assert.ok(analyze(text).findings.some((f) => f.rule === 'rule-of-three'));
});

test('uniform sentence rhythm is flagged', () => {
  const s = 'The cat sat on the warm mat today.';
  const text = Array(8).fill(s).join(' ');
  assert.ok(analyze(text).findings.some((f) => f.rule === 'uniform-rhythm'));
});

test('Bangla filler phrases are flagged', () => {
  const r = analyze('উল্লেখ্য যে, বর্তমান যুগে এটি অত্যন্ত গুরুত্বপূর্ণ ভূমিকা পালন করে।');
  assert.ok(r.findings.length >= 2);
});

test('fix removes filler and swaps buzzwords', () => {
  const { text, changes } = fix("It's worth noting that we utilize cutting-edge tools in order to win.");
  assert.ok(!/worth noting/i.test(text));
  assert.ok(/\buse\b/.test(text));
  assert.ok(!/in order to/i.test(text));
  assert.ok(changes.length >= 3);
});

test('fix preserves capitalisation at sentence start', () => {
  const { text } = fix('Furthermore, the plan worked.');
  assert.match(text, /^Also, the plan worked\./);
});

test('fix tidies double exclamation and spacing', () => {
  const { text } = fix('Wow!!  That  worked .');
  assert.ok(!text.includes('!!'));
  assert.ok(!text.includes('  '));
});

test('fix lowers the score of slop text', () => {
  const before = analyze(SLOP).score;
  const after = analyze(fix(SLOP).text).score;
  assert.ok(after < before, `${after} !< ${before}`);
});

test('fix leaves clean text essentially unchanged', () => {
  assert.equal(fix(CLEAN).text, CLEAN);
});

test('markdown report contains score and findings table', () => {
  const md = reportMarkdown(analyze(SLOP));
  assert.match(md, /Slop score: \*\*\d+\/100\*\*/);
  assert.match(md, /\| Line:Col \|/);
});

test('splitSentences handles Bangla danda', () => {
  assert.equal(splitSentences('একটি বাক্য। আরেকটি বাক্য।').length, 2);
});

test('server health, analyze, fix and validation', async (t) => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const health = await (await fetch(`${base}/api/health`)).json();
  assert.equal(health.ok, true);

  const res = await fetch(`${base}/api/analyze`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: SLOP }),
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.score > 30 && body.findings.length > 3);

  const bad = await fetch(`${base}/api/analyze`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: '   ' }),
  });
  assert.equal(bad.status, 400);

  const fixed = await (await fetch(`${base}/api/fix`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: SLOP }),
  })).json();
  assert.ok(fixed.after.score < fixed.before.score);

  const home = await fetch(`${base}/`);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /HS-2/);

  const traversal = await fetch(`${base}/../package.json`);
  assert.equal(traversal.status, 404);
});

test('CLI analyses stdin, gates on score, and fixes', () => {
  const { execFileSync, spawnSync } = require('node:child_process');
  const bin = require('node:path').join(__dirname, '..', 'bin', 'hs2.js');
  const out = execFileSync(process.execPath, [bin, '--json'], { input: SLOP, encoding: 'utf8' });
  assert.ok(JSON.parse(out).score > 30);
  const gated = spawnSync(process.execPath, [bin, '--fail-over', '10'], { input: SLOP, encoding: 'utf8' });
  assert.equal(gated.status, 1);
  const clean = spawnSync(process.execPath, [bin, '--fail-over', '10'], { input: CLEAN, encoding: 'utf8' });
  assert.equal(clean.status, 0);
  const fixed = execFileSync(process.execPath, [bin, '--fix'], { input: 'Furthermore, we utilize it.', encoding: 'utf8' });
  assert.match(fixed, /^Also, we use it\./);
});

test('CLI rejects empty input with exit code 2', () => {
  const { spawnSync } = require('node:child_process');
  const bin = require('node:path').join(__dirname, '..', 'bin', 'hs2.js');
  const res = spawnSync(process.execPath, [bin], { input: '  \n', encoding: 'utf8' });
  assert.equal(res.status, 2);
});
