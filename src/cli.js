#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { detect, generate, validateSpdx, audit, listLicenses } = require('./license');

const HELP = `LC9 — identify, generate and audit license files. Zero dependencies.

Usage:
  lc9 detect <file|->            Identify a license text (use - for stdin)
  lc9 generate <id> [options]    Print a standard license file
      --holder "Your Name"       Copyright holder (required except Unlicense)
      --year 2026                Copyright year or range (default: this year)
      --out LICENSE              Write to a file instead of stdout
  lc9 check [dir]                Audit a project folder (default: .)
  lc9 spdx "<expression>"        Validate an SPDX expression, e.g. "(MIT OR Apache-2.0)"
  lc9 list                       Licenses LC9 can identify / generate
  lc9 serve [--port 4173]        Local web studio

Exit codes: 0 ok, 1 findings/errors, 2 usage error.
LC9 is a checking tool, not legal advice.`;

function fail(message) {
  console.error(`lc9: ${message}`);
  process.exit(2);
}

function parseFlags(args) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) {
      const key = args[i].slice(2);
      flags[key] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
    } else rest.push(args[i]);
  }
  return { flags, rest };
}

function readInput(file) {
  if (file === '-') return fs.readFileSync(0, 'utf8');
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (err) {
    fail(`cannot read ${file}: ${err.message}`);
  }
}

function printDetect(result, json) {
  if (json) { console.log(JSON.stringify(result, null, 2)); return; }
  if (result.id) {
    console.log(`${result.id} — ${result.name} (confidence ${Math.round(result.confidence * 100)}%)`);
  } else {
    console.log('Unknown / custom license');
  }
  if (result.holder) console.log(`Holder: ${result.holder}${result.year ? ` (${result.year})` : ''}`);
  console.log(`Standard SPDX text: ${result.standard && result.id ? 'yes' : 'no / not confirmed'}`);
  for (const w of result.warnings) console.log(`  warning: ${w}`);
}

function collectProject(dir) {
  const wanted = /^(licen[cs]e|copying|notice)(\..*)?$|^package\.json$/i;
  const entries = [];
  for (const name of fs.readdirSync(dir)) {
    if (!wanted.test(name)) continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isFile()) {
      entries.push({ path: name, content: fs.readFileSync(full, 'utf8') });
    }
  }
  return entries;
}

function main(argv) {
  const [command, ...args] = argv;
  const { flags, rest } = parseFlags(args);

  switch (command) {
    case 'detect': {
      if (!rest[0]) fail('detect needs a file (or - for stdin)');
      const result = detect(readInput(rest[0]));
      printDetect(result, flags.json);
      process.exit(result.id && result.standard ? 0 : 1);
      break;
    }
    case 'generate': {
      if (!rest[0]) fail('generate needs a license id, e.g. lc9 generate MIT --holder "Your Name"');
      let out;
      try {
        out = generate(rest[0], { holder: flags.holder, year: flags.year });
      } catch (err) {
        fail(err.message);
      }
      if (flags.out) {
        if (fs.existsSync(flags.out) && !flags.force) {
          fail(`${flags.out} already exists — pass --force to overwrite`);
        }
        fs.writeFileSync(flags.out, out.text);
        console.log(`Wrote ${out.id} license to ${flags.out}`);
      } else {
        process.stdout.write(out.text);
      }
      break;
    }
    case 'check': {
      const dir = rest[0] || '.';
      if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) fail(`not a directory: ${dir}`);
      const report = audit(collectProject(dir));
      if (flags.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        for (const l of report.licenses) {
          console.log(`${l.path}: ${l.id || 'unknown'}${l.holder ? ` — ${l.holder}` : ''}`);
        }
        if (!report.findings.length) console.log('No findings. License setup looks consistent.');
        for (const f of report.findings) console.log(`  ${f.level}: ${f.message}`);
      }
      process.exit(report.ok ? 0 : 1);
      break;
    }
    case 'spdx': {
      if (!rest[0]) fail('spdx needs an expression, e.g. lc9 spdx "(MIT OR Apache-2.0)"');
      const result = validateSpdx(rest.join(' '));
      if (flags.json) console.log(JSON.stringify(result, null, 2));
      else if (result.valid) console.log(`Valid SPDX expression: ${result.expression} [${result.licenses.join(', ')}]`);
      else for (const e of result.errors) console.log(`  error: ${e}`);
      process.exit(result.valid ? 0 : 1);
      break;
    }
    case 'list': {
      for (const l of listLicenses()) {
        console.log(`${l.id.padEnd(16)} ${l.name}${l.generatable ? '  (can generate)' : ''}`);
      }
      break;
    }
    case 'serve': {
      const { startServer } = require('./server');
      const port = Number(flags.port || 4173);
      startServer(port).then((server) => {
        console.log(`LC9 studio at http://127.0.0.1:${server.address().port}/ (Ctrl+C to stop)`);
      });
      break;
    }
    case undefined:
    case 'help':
    case '--help':
    case '-h':
      console.log(HELP);
      break;
    default:
      fail(`unknown command "${command}" — run lc9 help`);
  }
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { main, collectProject };
