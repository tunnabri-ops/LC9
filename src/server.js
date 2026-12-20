'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { detect, generate, validateSpdx, audit, listLicenses } = require('./license');

const PUBLIC = path.join(__dirname, '..', 'public');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
const MAX_BODY = 256 * 1024;

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch { reject(new Error('invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    try {
      if (req.method === 'GET' && url.pathname === '/api/licenses') {
        return sendJson(res, 200, { licenses: listLicenses() });
      }
      if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
        const body = await readBody(req);
        if (url.pathname === '/api/detect') return sendJson(res, 200, detect(body.text));
        if (url.pathname === '/api/spdx') return sendJson(res, 200, validateSpdx(body.expression));
        if (url.pathname === '/api/audit') return sendJson(res, 200, audit(body.entries));
        if (url.pathname === '/api/generate') {
          try {
            return sendJson(res, 200, generate(body.id, { holder: body.holder, year: body.year }));
          } catch (err) {
            return sendJson(res, 400, { error: err.message });
          }
        }
        return sendJson(res, 404, { error: 'unknown endpoint' });
      }
      if (req.method === 'GET') {
        const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
        const file = path.join(PUBLIC, name);
        if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
          res.writeHead(404, { 'content-type': 'text/plain' });
          return res.end('not found');
        }
        res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'text/plain' });
        return res.end(fs.readFileSync(file));
      }
      res.writeHead(405, { 'content-type': 'text/plain' });
      return res.end('method not allowed');
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  });
}

function startServer(port) {
  const server = createServer();
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

module.exports = { createServer, startServer };
