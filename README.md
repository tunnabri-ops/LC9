# LC9

Identify a license text, spot non-standard modifications, generate a
standard license file, and validate SPDX expressions — from the command
line, a local web studio, or an MCP server for coding agents.
Zero dependencies; Node.js 18 or newer.

Inspired by [the-shop/mitnc](https://github.com/the-shop/mitnc), which went
viral for a MIT-style license with a named-party exclusion. LC9 is the
checking tool for that moment: when a license looks standard but is not,
LC9 says so plainly instead of letting a scanner mislabel it.

## Why

- A modified MIT text is not MIT. Package registries, `license` fields and
  compliance scanners assume standard SPDX texts; a custom exclusion clause
  quietly breaks that assumption.
- Templates ship with `<year>` and `<copyright holders>` placeholders that
  people forget to fill in.
- `package.json` often declares a different license than the LICENSE file
  actually contains.

LC9 checks all three, locally, in milliseconds.

## Install

```sh
git clone https://github.com/tunnabri-ops/LC9.git
cd LC9
node src/cli.js help
```

No install step and no dependencies. To put `lc9` on your PATH:
`npm link` (optional).

## Usage

Identify a license file:

```sh
$ node src/cli.js detect examples/mit.txt
MIT — MIT License (confidence 100%)
Holder: Example Author (2026)
Standard SPDX text: yes
```

Flag a custom restriction hiding inside a familiar text:

```sh
$ node src/cli.js detect examples/custom-exclusion.txt
MIT — MIT License (confidence 100%)
Holder: Example Author (2026)
Standard SPDX text: no / not confirmed
  warning: possible custom restriction ("no license is granted to Example Corp") — …
```

Generate a standard license file (refuses to overwrite without `--force`):

```sh
node src/cli.js generate MIT --holder "Your Name" --year 2026 --out LICENSE
```

Audit a project folder (LICENSE/COPYING vs `package.json`):

```sh
node src/cli.js check .
```

Validate an SPDX expression:

```sh
node src/cli.js spdx "(MIT OR Apache-2.0)"
```

List what LC9 knows, or open the local studio:

```sh
node src/cli.js list
node src/cli.js serve          # http://127.0.0.1:4173/
```

Every command accepts `--json` where structured output makes sense
(`detect`, `check`, `spdx`). Exit codes: `0` ok, `1` findings, `2` usage
error — so `lc9 check` drops straight into CI.

## What it identifies

MIT, MIT-0, ISC, BSD-2-Clause, BSD-3-Clause, Apache-2.0, GPL-2.0, GPL-3.0,
LGPL-3.0, AGPL-3.0, MPL-2.0, EPL-2.0, Unlicense, CC0-1.0 and Zlib, by
characteristic phrases, with a confidence score. A short Apache header
identifies as Apache-2.0 with partial confidence and a warning that it may
be a header rather than the full text.

Warnings cover: named-party exclusion clauses, unfilled template
placeholders, a missing copyright holder or year, `"All rights reserved"`
next to a permissive grant, and partial phrase matches.

## What it generates

MIT, MIT-0, ISC, BSD-2-Clause, BSD-3-Clause and Unlicense — the short
texts that are safe to template. For long copyleft licenses (GPL, Apache,
MPL…) LC9 refuses and points you at the canonical text on
[spdx.org](https://spdx.org/licenses/); those texts should never be
retyped from memory.

## MCP server (for coding agents)

```sh
node src/mcp.js
```

Newline-delimited JSON-RPC over stdio with five tools:
`license_detect`, `license_generate`, `license_list`, `spdx_validate`,
`license_audit`. See [SKILL.md](SKILL.md) for agent usage notes.

## Tests

```sh
node --test
```

20 tests: detection round-trips, MIT vs MIT-0 and BSD-2 vs BSD-3
disambiguation, exclusion/placeholder warnings, SPDX validation, project
audit, CLI end-to-end, MCP handler, and the studio server API.

## Limits, stated plainly

- Identification is phrase matching, not legal analysis. A heavily edited
  text can match a signature while meaning something different — LC9 flags
  the common edits, but reading the text is still on you.
- The SPDX id list covers common licenses, not the full SPDX registry;
  `LicenseRef-…` ids are accepted for custom licenses.
- LC9 is a checking tool, not legal advice.

## License

MIT — see [LICENSE](LICENSE). Generated license texts are the standard
SPDX wordings for the named licenses.
