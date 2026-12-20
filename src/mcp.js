#!/usr/bin/env node
'use strict';

// Minimal MCP stdio server (JSON-RPC 2.0, newline-delimited) so coding
// agents can identify and generate licenses without shelling out.
// No dependencies; implements initialize, tools/list and tools/call.

const readline = require('node:readline');
const { detect, generate, validateSpdx, audit, listLicenses } = require('./license');

const TOOLS = [
  {
    name: 'license_detect',
    description: 'Identify a license text: SPDX id, confidence, holder/year, and warnings about custom restrictions or unfilled placeholders.',
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string', description: 'Full license text' } },
      required: ['text'],
    },
    run: (a) => detect(a.text),
  },
  {
    name: 'license_generate',
    description: 'Generate a standard short license file (MIT, MIT-0, ISC, BSD-2-Clause, BSD-3-Clause, Unlicense).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        holder: { type: 'string', description: 'Copyright holder (not needed for Unlicense)' },
        year: { type: 'string', description: 'Year or range, e.g. 2026' },
      },
      required: ['id'],
    },
    run: (a) => generate(a.id, { holder: a.holder, year: a.year }),
  },
  {
    name: 'license_list',
    description: 'List licenses LC9 can identify, and which it can generate.',
    inputSchema: { type: 'object', properties: {} },
    run: () => ({ licenses: listLicenses() }),
  },
  {
    name: 'spdx_validate',
    description: 'Validate an SPDX license expression such as "(MIT OR Apache-2.0)".',
    inputSchema: {
      type: 'object',
      properties: { expression: { type: 'string' } },
      required: ['expression'],
    },
    run: (a) => validateSpdx(a.expression),
  },
  {
    name: 'license_audit',
    description: 'Audit a project snapshot: pass [{path, content}] for LICENSE/COPYING/package.json and get consistency findings.',
    inputSchema: {
      type: 'object',
      properties: {
        entries: {
          type: 'array',
          items: {
            type: 'object',
            properties: { path: { type: 'string' }, content: { type: 'string' } },
            required: ['path', 'content'],
          },
        },
      },
      required: ['entries'],
    },
    run: (a) => audit(a.entries),
  },
];

function handle(message) {
  const { id, method, params } = message;
  if (method === 'initialize') {
    return {
      jsonrpc: '2.0', id,
      result: {
        protocolVersion: (params && params.protocolVersion) || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'lc9', version: '1.0.0' },
      },
    };
  }
  if (method === 'tools/list') {
    return {
      jsonrpc: '2.0', id,
      result: { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) },
    };
  }
  if (method === 'tools/call') {
    const tool = TOOLS.find((t) => t.name === (params && params.name));
    if (!tool) {
      return { jsonrpc: '2.0', id, error: { code: -32602, message: `unknown tool: ${params && params.name}` } };
    }
    try {
      const value = tool.run((params && params.arguments) || {});
      return {
        jsonrpc: '2.0', id,
        result: { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] },
      };
    } catch (err) {
      return {
        jsonrpc: '2.0', id,
        result: { isError: true, content: [{ type: 'text', text: err.message }] },
      };
    }
  }
  if (id === undefined) return null; // notification, e.g. notifications/initialized
  return { jsonrpc: '2.0', id, error: { code: -32601, message: `unknown method: ${method}` } };
}

if (require.main === module) {
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let message;
    try { message = JSON.parse(line); } catch { return; }
    const reply = handle(message);
    if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`);
  });
}

module.exports = { handle, TOOLS };
