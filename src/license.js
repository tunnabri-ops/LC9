'use strict';

// LC9 core: identify license texts, flag non-standard modifications,
// generate standard short license files, and validate SPDX expressions.
// Everything here is pure and dependency-free so the CLI, the MCP server
// and the web studio all share exactly the same logic.

const KNOWN_SPDX = new Set([
  'MIT', 'MIT-0', 'ISC', 'BSD-1-Clause', 'BSD-2-Clause', 'BSD-3-Clause',
  'Apache-2.0', 'GPL-2.0-only', 'GPL-2.0-or-later', 'GPL-3.0-only',
  'GPL-3.0-or-later', 'LGPL-2.1-only', 'LGPL-2.1-or-later', 'LGPL-3.0-only',
  'LGPL-3.0-or-later', 'AGPL-3.0-only', 'AGPL-3.0-or-later', 'MPL-2.0',
  'EPL-1.0', 'EPL-2.0', 'EUPL-1.2', 'CC0-1.0', 'Unlicense', 'Zlib',
  'BSL-1.0', 'Artistic-2.0', 'PostgreSQL', 'Python-2.0', 'Ruby',
  'MS-PL', 'MS-RL', 'OFL-1.1', 'WTFPL', '0BSD', 'BlueOak-1.0.0',
]);

const KNOWN_EXCEPTIONS = new Set([
  'Classpath-exception-2.0', 'LLVM-exception', 'OpenJDK-assembly-exception-1.0',
  'Bison-exception-2.2', 'GCC-exception-3.1', 'Universal-FOSS-exception-1.0',
]);

// Each signature is a list of phrases (matched against normalised text).
// A license is identified when enough of its phrases are present; the
// strongest match wins, so a short header that only names a license still
// identifies, but with lower confidence.
const SIGNATURES = [
  {
    id: 'MIT',
    name: 'MIT License',
    phrases: [
      'permission is hereby granted, free of charge',
      'to deal in the software without restriction',
      'the above copyright notice and this permission notice shall be included',
      'the software is provided "as is"',
    ],
    needsHolder: true,
  },
  {
    id: 'MIT-0',
    name: 'MIT No Attribution',
    phrases: [
      'permission is hereby granted, free of charge',
      'to deal in the software without restriction',
      'the software is provided "as is"',
    ],
    needsHolder: false,
    // MIT-0 is MIT without the attribution condition.
    absent: ['the above copyright notice and this permission notice shall be included'],
  },
  {
    id: 'ISC',
    name: 'ISC License',
    phrases: [
      'permission to use, copy, modify, and/or distribute this software for any purpose with or without fee',
      'the above copyright notice and this permission notice appear in all copies',
      'the software is provided "as is"',
    ],
    needsHolder: true,
  },
  {
    id: 'BSD-3-Clause',
    name: 'BSD 3-Clause License',
    phrases: [
      'redistribution and use in source and binary forms',
      'redistributions of source code must retain the above copyright notice',
      'neither the name of',
      'this software is provided by the copyright holders',
    ],
    needsHolder: true,
  },
  {
    id: 'BSD-2-Clause',
    name: 'BSD 2-Clause License',
    phrases: [
      'redistribution and use in source and binary forms',
      'redistributions of source code must retain the above copyright notice',
      'this software is provided by the copyright holders',
    ],
    needsHolder: true,
    absent: ['neither the name of'],
  },
  {
    id: 'Apache-2.0',
    name: 'Apache License 2.0',
    phrases: [
      'apache license',
      'version 2.0, january 2004',
      'licensed under the apache license, version 2.0',
      'unless required by applicable law or agreed to in writing, software distributed under the license is distributed on an "as is" basis',
    ],
    needsHolder: false,
  },
  {
    id: 'GPL-3.0-only',
    name: 'GNU General Public License v3.0',
    phrases: [
      'gnu general public license',
      'version 3, 29 june 2007',
      'everyone is permitted to copy and distribute verbatim copies of this license document',
    ],
    needsHolder: false,
  },
  {
    id: 'GPL-2.0-only',
    name: 'GNU General Public License v2.0',
    phrases: [
      'gnu general public license',
      'version 2, june 1991',
      'everyone is permitted to copy and distribute verbatim copies of this license document',
    ],
    needsHolder: false,
  },
  {
    id: 'LGPL-3.0-only',
    name: 'GNU Lesser General Public License v3.0',
    phrases: [
      'gnu lesser general public license',
      'version 3, 29 june 2007',
    ],
    needsHolder: false,
  },
  {
    id: 'AGPL-3.0-only',
    name: 'GNU Affero General Public License v3.0',
    phrases: [
      'gnu affero general public license',
      'version 3, 19 november 2007',
    ],
    needsHolder: false,
  },
  {
    id: 'MPL-2.0',
    name: 'Mozilla Public License 2.0',
    phrases: [
      'mozilla public license version 2.0',
      'this source code form is subject to the terms of the mozilla public license',
    ],
    needsHolder: false,
  },
  {
    id: 'Unlicense',
    name: 'The Unlicense',
    phrases: [
      'this is free and unencumbered software released into the public domain',
      'anyone is free to copy, modify, publish, use, compile, sell, or distribute this software',
    ],
    needsHolder: false,
  },
  {
    id: 'CC0-1.0',
    name: 'Creative Commons Zero v1.0 Universal',
    phrases: [
      'the person who associated a work with this deed has dedicated the work to the public domain',
      'cc0 1.0 universal',
    ],
    needsHolder: false,
  },
  {
    id: 'EPL-2.0',
    name: 'Eclipse Public License 2.0',
    phrases: [
      'eclipse public license - v 2.0',
      'the accompanying program is provided under the terms of this eclipse public license',
    ],
    needsHolder: false,
  },
  {
    id: 'Zlib',
    name: 'zlib License',
    phrases: [
      'this software is provided \'as-is\', without any express or implied warranty',
      'altered source versions must be plainly marked as such',
    ],
    needsHolder: true,
  },
];

function normalise(text) {
  return String(text || '')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const RESTRICTION_PATTERNS = [
  /\bno (?:license|rights?|permission) is (?:hereby )?granted to\b[^.]*/i,
  /\bthis license does not (?:apply|extend) to\b[^.]*/i,
  // Case-sensitive on purpose: the excluded party is a proper name, and
  // standard texts say things like "except in compliance with the License".
  /\b(?:[Ee]xcept|[Ee]xcluding|[Ee]xcluded from this license)[,:]?\s+(?:for\s+)?[A-Z][^.,;]{2,60}/,
  /\bnot (?:licensed|granted) to\b[^.]*/i,
  /\bmay not be used by\b[^.]*/i,
  /\bprohibited from (?:using|exercising)\b[^.]*/i,
];

function extractCopyright(text) {
  const m = String(text || '').match(
    /copyright\s*(?:\(c\)|©)?\s*(\d{4}(?:\s*[-–]\s*\d{4})?)?\s*([^\n\r]*)/i,
  );
  if (!m) return { year: null, holder: null };
  const holder = (m[2] || '').replace(/\s+all rights reserved\.?$/i, '').trim();
  return {
    year: m[1] ? m[1].replace(/\s+/g, '') : null,
    holder: holder && !/^<.*>$/.test(holder) ? holder : null,
  };
}

function detect(text) {
  const raw = String(text || '');
  const norm = normalise(raw);
  const warnings = [];
  if (!norm) {
    return {
      id: null, name: null, confidence: 0, matched: [], holder: null,
      year: null, warnings: ['empty text — nothing to identify'],
      standard: false,
    };
  }

  let best = null;
  for (const sig of SIGNATURES) {
    if (sig.absent && sig.absent.some((p) => norm.includes(p))) continue;
    const matched = sig.phrases.filter((p) => norm.includes(p));
    if (!matched.length) continue;
    const score = matched.length / sig.phrases.length;
    // Prefer more matched phrases, then higher coverage, so BSD-3 beats
    // BSD-2 and full MIT beats MIT-0 on a complete text.
    if (!best || matched.length > best.matched.length ||
        (matched.length === best.matched.length && score > best.score)) {
      best = { sig, matched, score };
    }
  }

  const { year, holder } = extractCopyright(raw);

  for (const pattern of RESTRICTION_PATTERNS) {
    const m = raw.match(pattern);
    if (m) {
      warnings.push(
        `possible custom restriction ("${m[0].trim().slice(0, 90)}") — ` +
        'a license that excludes named parties is not a standard SPDX license; ' +
        'package registries and license scanners may reject or mislabel it',
      );
      break;
    }
  }
  if (/<(year|copyright holders?|name of (?:author|copyright owner))>/i.test(raw)) {
    warnings.push('template placeholder left unfilled (<year> / <copyright holders>)');
  }
  if (best && best.sig.needsHolder && !holder) {
    warnings.push(`no copyright holder found — ${best.sig.id} texts normally start with "Copyright (c) <year> <holder>"`);
  }
  if (best && best.sig.needsHolder && holder && !year) {
    warnings.push('copyright holder found but no year');
  }
  if (/all rights reserved/i.test(raw) && best &&
      ['MIT', 'ISC', 'Unlicense', 'CC0-1.0'].includes(best.sig.id)) {
    warnings.push('"All rights reserved" sits oddly next to a permissive/public-domain grant — check the wording is intentional');
  }
  if (best && best.score < 1) {
    warnings.push(
      `only ${best.matched.length} of ${best.sig.phrases.length} characteristic phrases matched — ` +
      'this may be a header/short form, or the text may have been modified',
    );
  }

  if (!best) {
    return {
      id: null, name: null, confidence: 0, matched: [], holder, year,
      warnings: warnings.concat(
        'no known license signature matched — treat this as a custom license and read it in full',
      ),
      standard: false,
    };
  }
  return {
    id: best.sig.id,
    name: best.sig.name,
    confidence: Math.round(best.score * 100) / 100,
    matched: best.matched,
    holder,
    year,
    warnings,
    standard: !warnings.some((w) => w.startsWith('possible custom restriction')),
  };
}

// ---------------------------------------------------------------- templates

function requireHolderYear(opts) {
  const holder = String((opts && opts.holder) || '').trim();
  const year = String((opts && opts.year) || new Date().getFullYear());
  if (!holder) throw new Error('a copyright holder is required (e.g. --holder "Ada Lovelace")');
  if (!/^\d{4}(-\d{4})?$/.test(year)) throw new Error(`year must look like 2026 or 2020-2026, got "${year}"`);
  if (/[<>]/.test(holder)) throw new Error('holder must be a plain name, not a <placeholder>');
  return { holder, year };
}

const TEMPLATES = {
  MIT: (h, y) => `MIT License

Copyright (c) ${y} ${h}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`,
  'MIT-0': (h, y) => `MIT No Attribution

Copyright ${y} ${h}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`,
  ISC: (h, y) => `ISC License

Copyright (c) ${y} ${h}

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY
AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR
OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
PERFORMANCE OF THIS SOFTWARE.
`,
  'BSD-2-Clause': (h, y) => `BSD 2-Clause License

Copyright (c) ${y} ${h}

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
`,
  'BSD-3-Clause': (h, y) => `BSD 3-Clause License

Copyright (c) ${y} ${h}

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
`,
  Unlicense: () => `This is free and unencumbered software released into the public domain.

Anyone is free to copy, modify, publish, use, compile, sell, or distribute
this software, either in source code form or as a compiled binary, for any
purpose, commercial or non-commercial, and by any means.

In jurisdictions that recognize copyright laws, the author or authors of this
software dedicate any and all copyright interest in the software to the public
domain. We make this dedication for the benefit of the public at large and to
the detriment of our heirs and successors. We intend this dedication to be an
overt act of relinquishment in perpetuity of all present and future rights to
this software under copyright law.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN
ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

For more information, please refer to <https://unlicense.org>
`,
};

const GENERATABLE = Object.keys(TEMPLATES);

function generate(id, opts) {
  const key = GENERATABLE.find((g) => g.toLowerCase() === String(id || '').toLowerCase());
  if (!key) {
    throw new Error(
      `LC9 generates ${GENERATABLE.join(', ')} only. For ${id || '(none)'} take the ` +
      `canonical text from https://spdx.org/licenses/${id || ''}.html — long ` +
      'copyleft texts should never be retyped from memory.',
    );
  }
  if (key === 'Unlicense') return { id: key, text: TEMPLATES[key]() };
  const { holder, year } = requireHolderYear(opts);
  return { id: key, text: TEMPLATES[key](holder, year) };
}

// ------------------------------------------------------------------- SPDX

function validateSpdx(expression) {
  const expr = String(expression || '').trim();
  const errors = [];
  if (!expr) return { valid: false, expression: expr, licenses: [], errors: ['empty expression'] };

  const tokens = expr.match(/\(|\)|[^\s()]+/g) || [];
  let pos = 0;
  const licenses = [];

  function peek() { return tokens[pos]; }
  function parseOr() {
    parseAnd();
    while (peek() === 'OR') { pos++; parseAnd(); }
  }
  function parseAnd() {
    parseWith();
    while (peek() === 'AND') { pos++; parseWith(); }
  }
  function parseWith() {
    parseAtom();
    if (peek() === 'WITH') {
      pos++;
      const exc = tokens[pos++];
      if (!exc) errors.push('WITH must be followed by an exception id');
      else if (!KNOWN_EXCEPTIONS.has(exc) && !/^LicenseRef-/.test(exc)) {
        errors.push(`unknown exception id "${exc}"`);
      }
    }
  }
  function parseAtom() {
    const t = tokens[pos++];
    if (t === undefined) { errors.push('unexpected end of expression'); return; }
    if (t === '(') {
      parseOr();
      if (tokens[pos++] !== ')') errors.push('missing closing parenthesis');
      return;
    }
    if (['AND', 'OR', 'WITH', ')'].includes(t)) {
      errors.push(`unexpected "${t}" — expected a license id`);
      return;
    }
    const bare = t.replace(/\+$/, '');
    if (KNOWN_SPDX.has(bare) || /^LicenseRef-[A-Za-z0-9.-]+$/.test(bare)) {
      licenses.push(bare);
    } else {
      errors.push(`unknown SPDX license id "${t}" (ids are case-sensitive, e.g. "MIT", "Apache-2.0")`);
    }
  }

  parseOr();
  if (pos < tokens.length) {
    errors.push(`unexpected trailing token "${tokens[pos]}" — join licenses with AND/OR`);
  }
  return { valid: errors.length === 0, expression: expr, licenses, errors };
}

// ------------------------------------------------------------------ audit

const LICENSE_FILE = /^(licen[cs]e|copying|notice)(\..*)?$/i;

// entries: [{ path, content }] — a project snapshot. Returns findings a
// maintainer can act on; it never guesses a license it cannot see.
function audit(entries) {
  const list = Array.isArray(entries) ? entries : [];
  const findings = [];
  const licenseFiles = list.filter((e) => LICENSE_FILE.test(baseName(e.path)));
  const detected = licenseFiles.map((e) => ({ path: e.path, ...detect(e.content) }));

  if (!licenseFiles.length) {
    findings.push({
      level: 'error',
      message: 'no LICENSE / COPYING file — without one, default copyright applies and nobody may legally reuse the code',
    });
  }
  for (const d of detected) {
    if (!d.id) {
      findings.push({ level: 'warn', message: `${d.path}: not recognised as a standard license — read it in full before depending on it` });
    }
    for (const w of d.warnings) {
      findings.push({ level: 'warn', message: `${d.path}: ${w}` });
    }
  }
  const ids = [...new Set(detected.map((d) => d.id).filter(Boolean))];
  if (ids.length > 1) {
    findings.push({
      level: 'warn',
      message: `multiple license files identify as different licenses (${ids.join(', ')}) — make sure that is intentional (dual licensing should say so)`,
    });
  }

  const pkg = list.find((e) => baseName(e.path) === 'package.json');
  if (pkg) {
    let declared = null;
    try { declared = JSON.parse(pkg.content).license || null; } catch { /* reported below */ }
    if (declared === null) {
      findings.push({ level: 'warn', message: 'package.json has no "license" field' });
    } else {
      const check = validateSpdx(declared);
      if (!check.valid) {
        findings.push({ level: 'error', message: `package.json license "${declared}" is not a valid SPDX expression: ${check.errors.join('; ')}` });
      } else if (ids.length && !check.licenses.some((l) => ids.includes(l))) {
        findings.push({
          level: 'error',
          message: `package.json declares "${declared}" but the license file reads as ${ids.join(', ')} — registries and scanners will flag the mismatch`,
        });
      }
    }
  }

  return {
    ok: !findings.some((f) => f.level === 'error'),
    licenses: detected.map((d) => ({ path: d.path, id: d.id, confidence: d.confidence, holder: d.holder, year: d.year })),
    findings,
  };
}

function baseName(p) {
  return String(p || '').split(/[\\/]/).pop();
}

function listLicenses() {
  return SIGNATURES.map((s) => ({
    id: s.id, name: s.name, generatable: GENERATABLE.includes(s.id),
  }));
}

module.exports = {
  detect, generate, validateSpdx, audit, listLicenses,
  GENERATABLE, KNOWN_SPDX: [...KNOWN_SPDX],
};
