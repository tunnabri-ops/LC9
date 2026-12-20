'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const { detect, generate, validateSpdx, audit, listLicenses } = require('../src/license');
const { handle } = require('../src/mcp');
const { startServer } = require('../src/server');

test('generated MIT round-trips through detect at full confidence', () => {
  const { text } = generate('MIT', { holder: 'Ada Lovelace', year: '2026' });
  const result = detect(text);
  assert.equal(result.id, 'MIT');
  assert.equal(result.confidence, 1);
  assert.equal(result.holder, 'Ada Lovelace');
  assert.equal(result.year, '2026');
  assert.equal(result.standard, true);
  assert.deepEqual(result.warnings, []);
});

test('MIT-0 is not misread as MIT', () => {
  const { text } = generate('MIT-0', { holder: 'Ada Lovelace', year: '2026' });
  assert.equal(detect(text).id, 'MIT-0');
});

test('BSD-3 beats BSD-2, and BSD-2 stays BSD-2', () => {
  const three = generate('BSD-3-Clause', { holder: 'Ada', year: '2026' }).text;
  const two = generate('BSD-2-Clause', { holder: 'Ada', year: '2026' }).text;
  assert.equal(detect(three).id, 'BSD-3-Clause');
  assert.equal(detect(two).id, 'BSD-2-Clause');
});

test('ISC and Unlicense round-trip', () => {
  assert.equal(detect(generate('ISC', { holder: 'Ada', year: '2026' }).text).id, 'ISC');
  assert.equal(detect(generate('Unlicense').text).id, 'Unlicense');
});

test('Apache header identifies with partial confidence', () => {
  const header = [
    'Licensed under the Apache License, Version 2.0 (the "License");',
    'you may not use this file except in compliance with the License.',
  ].join('\n');
  const result = detect(header);
  assert.equal(result.id, 'Apache-2.0');
  assert.ok(result.confidence < 1);
  assert.ok(result.warnings.some((w) => w.includes('characteristic phrases')));
});

test('a named-party exclusion is flagged as non-standard', () => {
  const custom = generate('MIT', { holder: 'Ada', year: '2026' }).text +
    '\nNo license is granted to Example Corp or its subsidiaries.\n';
  const result = detect(custom);
  assert.equal(result.id, 'MIT');
  assert.equal(result.standard, false);
  assert.ok(result.warnings.some((w) => w.includes('custom restriction')));
});

test('unfilled placeholders and missing holders are flagged', () => {
  const template = 'MIT License\n\nCopyright (c) <year> <copyright holders>\n\n' +
    'Permission is hereby granted, free of charge, to any person obtaining a copy ' +
    'of this software, to deal in the Software without restriction. ' +
    'The above copyright notice and this permission notice shall be included in all copies. ' +
    'THE SOFTWARE IS PROVIDED "AS IS".';
  const result = detect(template);
  assert.equal(result.id, 'MIT');
  assert.ok(result.warnings.some((w) => w.includes('placeholder')));
  assert.ok(result.warnings.some((w) => w.includes('no copyright holder')));
});

test('unknown and empty texts are reported honestly', () => {
  assert.equal(detect('Do whatever you want, just be nice.').id, null);
  assert.equal(detect('').id, null);
  assert.ok(detect('').warnings[0].includes('empty'));
});

test('generate refuses long copyleft texts and bad input', () => {
  assert.throws(() => generate('GPL-3.0-only', { holder: 'Ada' }), /spdx\.org/);
  assert.throws(() => generate('MIT', {}), /holder is required/);
  assert.throws(() => generate('MIT', { holder: '<name>' }), /plain name/);
  assert.throws(() => generate('MIT', { holder: 'Ada', year: '26' }), /year must look like/);
  assert.equal(generate('mit', { holder: 'Ada', year: '2026' }).id, 'MIT');
});

test('SPDX expressions validate, including WITH and LicenseRef', () => {
  assert.equal(validateSpdx('MIT').valid, true);
  assert.equal(validateSpdx('(MIT OR Apache-2.0) AND BSD-3-Clause').valid, true);
  assert.equal(validateSpdx('GPL-2.0-only WITH Classpath-exception-2.0').valid, true);
  assert.equal(validateSpdx('LicenseRef-Proprietary').valid, true);
  assert.deepEqual(validateSpdx('MIT OR Apache-2.0').licenses, ['MIT', 'Apache-2.0']);
});

test('SPDX expressions reject unknown ids and broken syntax', () => {
  assert.equal(validateSpdx('mit').valid, false); // case-sensitive
  assert.equal(validateSpdx('MIT Apache-2.0').valid, false); // missing operator
  assert.equal(validateSpdx('(MIT OR Apache-2.0').valid, false); // unclosed
  assert.equal(validateSpdx('MIT AND').valid, false);
  assert.equal(validateSpdx('').valid, false);
  assert.ok(validateSpdx('FooBar-1.0').errors[0].includes('unknown SPDX'));
});

test('audit passes a consistent project', () => {
  const report = audit([
    { path: 'LICENSE', content: generate('MIT', { holder: 'Ada', year: '2026' }).text },
    { path: 'package.json', content: JSON.stringify({ name: 'x', license: 'MIT' }) },
  ]);
  assert.equal(report.ok, true);
  assert.deepEqual(report.findings, []);
  assert.equal(report.licenses[0].id, 'MIT');
});

test('audit flags a missing license file', () => {
  const report = audit([{ path: 'package.json', content: '{"license":"MIT"}' }]);
  assert.equal(report.ok, false);
  assert.ok(report.findings.some((f) => f.message.includes('no LICENSE')));
});

test('audit flags package.json / LICENSE mismatch', () => {
  const report = audit([
    { path: 'LICENSE', content: generate('MIT', { holder: 'Ada', year: '2026' }).text },
    { path: 'package.json', content: JSON.stringify({ license: 'Apache-2.0' }) },
  ]);
  assert.equal(report.ok, false);
  assert.ok(report.findings.some((f) => f.message.includes('mismatch')));
});

test('audit flags an invalid declared license', () => {
  const report = audit([
    { path: 'LICENSE', content: generate('ISC', { holder: 'Ada', year: '2026' }).text },
    { path: 'package.json', content: JSON.stringify({ license: 'SEE LICENSE IN FILE' }) },
  ]);
  assert.equal(report.ok, false);
  assert.ok(report.findings.some((f) => f.message.includes('not a valid SPDX')));
});

test('listLicenses marks generatable licenses', () => {
  const list = listLicenses();
  assert.ok(list.length >= 14);
  assert.equal(list.find((l) => l.id === 'MIT').generatable, true);
  assert.equal(list.find((l) => l.id === 'GPL-3.0-only').generatable, false);
});

test('MCP handler lists and calls tools', () => {
  const list = handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  assert.equal(list.result.tools.length, 5);
  const call = handle({
    jsonrpc: '2.0', id: 2, method: 'tools/call',
    params: { name: 'spdx_validate', arguments: { expression: 'MIT' } },
  });
  assert.equal(JSON.parse(call.result.content[0].text).valid, true);
  const bad = handle({
    jsonrpc: '2.0', id: 3, method: 'tools/call',
    params: { name: 'license_generate', arguments: { id: 'MIT' } },
  });
  assert.equal(bad.result.isError, true);
  assert.equal(handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
});

test('CLI detect, generate, spdx and check work end to end', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc9-'));
  const cli = path.join(__dirname, '..', 'src', 'cli.js');
  execFileSync(process.execPath, [cli, 'generate', 'MIT', '--holder', 'Ada', '--year', '2026', '--out', path.join(dir, 'LICENSE')]);
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'x', license: 'MIT' }));

  const detected = execFileSync(process.execPath, [cli, 'detect', path.join(dir, 'LICENSE')], { encoding: 'utf8' });
  assert.match(detected, /^MIT —/);
  const checked = execFileSync(process.execPath, [cli, 'check', dir], { encoding: 'utf8' });
  assert.match(checked, /No findings/);
  const spdx = execFileSync(process.execPath, [cli, 'spdx', '(MIT OR Apache-2.0)'], { encoding: 'utf8' });
  assert.match(spdx, /Valid SPDX/);
  // Overwriting an existing LICENSE without --force must fail.
  assert.throws(() => execFileSync(
    process.execPath,
    [cli, 'generate', 'MIT', '--holder', 'Ada', '--out', path.join(dir, 'LICENSE')],
    { stdio: 'pipe' },
  ));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('studio server serves the page and the JSON API', async () => {
  const server = await startServer(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const page = await (await fetch(`${base}/`)).text();
    assert.match(page, /LC9/);
    const detected = await (await fetch(`${base}/api/detect`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: generate('ISC', { holder: 'Ada', year: '2026' }).text }),
    })).json();
    assert.equal(detected.id, 'ISC');
    const bad = await fetch(`${base}/api/generate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'MIT' }),
    });
    assert.equal(bad.status, 400);
    const traversal = await fetch(`${base}/../src/license.js`);
    assert.equal(traversal.status, 404);
  } finally {
    server.close();
  }
});

test('example files identify as labelled', () => {
  const examples = path.join(__dirname, '..', 'examples');
  const mit = fs.readFileSync(path.join(examples, 'mit.txt'), 'utf8');
  assert.equal(detect(mit).id, 'MIT');
  const custom = fs.readFileSync(path.join(examples, 'custom-exclusion.txt'), 'utf8');
  const result = detect(custom);
  assert.equal(result.standard, false);
});
