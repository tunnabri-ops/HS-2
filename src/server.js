'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { analyze } = require('./analyze');
const { fix, reportMarkdown } = require('./fix');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const MAX_BODY = 512 * 1024;

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('Body too large (512 KB max)'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');

      if (req.method === 'GET' && url.pathname === '/api/health') {
        return sendJson(res, 200, { ok: true, service: 'HS-2', version: '1.0.0' });
      }

      if (req.method === 'POST' && ['/api/analyze', '/api/fix', '/api/report'].includes(url.pathname)) {
        const raw = await readBody(req);
        let body;
        try { body = JSON.parse(raw || '{}'); } catch { return sendJson(res, 400, { error: 'Invalid JSON body' }); }
        if (typeof body.text !== 'string' || !body.text.trim()) {
          return sendJson(res, 400, { error: 'Field "text" (non-empty string) is required' });
        }
        if (url.pathname === '/api/analyze') return sendJson(res, 200, analyze(body.text));
        if (url.pathname === '/api/fix') {
          const fixed = fix(body.text);
          return sendJson(res, 200, { ...fixed, before: analyze(body.text), after: analyze(fixed.text) });
        }
        const result = analyze(body.text);
        res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8' });
        return res.end(reportMarkdown(result));
      }

      if (req.method === 'GET') {
        const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
        const file = path.join(PUBLIC_DIR, path.normalize(name));
        if (!file.startsWith(PUBLIC_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
          return sendJson(res, 404, { error: 'Not found' });
        }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
        return res.end(fs.readFileSync(file));
      }

      return sendJson(res, 405, { error: 'Method not allowed' });
    } catch (err) {
      return sendJson(res, err.status || 500, { error: err.message || 'Internal error' });
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 4173);
  createServer().listen(port, () => {
    console.log(`HS-2 studio at http://localhost:${port}`);
  });
}

module.exports = { createServer };
