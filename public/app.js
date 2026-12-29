'use strict';

const $ = (id) => document.getElementById(id);
const SAMPLE = [
  "In today's fast-paced world, it's worth noting that our cutting-edge platform is not just a tool, but also a game-changer.",
  'Furthermore, it leverages a wide range of robust features to unlock the power of seamless collaboration.',
  'In conclusion, look no further — this transformative solution will elevate your workflow to the next level!!',
].join(' ');

async function post(path, text) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function render(result) {
  $('results').hidden = false;
  $('score').textContent = `${result.score}/100`;
  $('grade').textContent = `Grade ${result.grade}`;
  const s = result.stats;
  $('stats').textContent = `${s.words} words · ${s.sentences} sentences · avg ${s.avgSentenceWords} words/sentence · high ${s.bySeverity.high} / medium ${s.bySeverity.medium} / low ${s.bySeverity.low}`;
  $('findingsTitle').textContent = `Findings (${result.findings.length})`;
  const box = $('findings');
  box.innerHTML = '';
  if (!result.findings.length) {
    box.textContent = 'No findings. The text reads clean by these rules.';
    return;
  }
  for (const f of result.findings) {
    const div = document.createElement('div');
    div.className = `finding ${f.severity}`;
    const head = document.createElement('div');
    const code = document.createElement('code');
    code.textContent = f.match;
    head.append(`${f.line}:${f.col} [${f.severity}] ${f.rule} — `, code);
    const tip = document.createElement('div');
    tip.className = 'muted';
    tip.textContent = f.suggestion;
    div.append(head, tip);
    box.append(div);
  }
}

async function run(action) {
  const text = $('input').value.trim();
  if (!text) { $('status').textContent = 'Paste some text first.'; return; }
  $('status').textContent = 'Working…';
  try {
    await action(text);
    $('status').textContent = '';
  } catch (err) {
    $('status').textContent = err.message;
  }
}

$('analyze').addEventListener('click', () => run(async (text) => render(await post('/api/analyze', text))));

$('fix').addEventListener('click', () => run(async (text) => {
  const data = await post('/api/fix', text);
  render(data.after);
  $('fixedCard').hidden = false;
  $('fixedText').textContent = data.text;
  $('fixedMeta').textContent = `— ${data.changes.length} change(s), score ${data.before.score} → ${data.after.score}`;
}));

$('sample').addEventListener('click', () => { $('input').value = SAMPLE; $('analyze').click(); });

$('report').addEventListener('click', () => run(async (text) => {
  const res = await fetch('/api/report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) throw new Error('Report failed');
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'hs2-report.md';
  a.click();
  URL.revokeObjectURL(a.href);
}));

$('copyFixed').addEventListener('click', async () => {
  await navigator.clipboard.writeText($('fixedText').textContent);
  $('status').textContent = 'Copied.';
});

$('useFixed').addEventListener('click', () => {
  $('input').value = $('fixedText').textContent;
  $('analyze').click();
});
