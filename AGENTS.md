# AGENTS.md

LC9 identifies, generates and audits license files. Zero dependencies,
Node.js 18+.

- Core logic lives in `src/license.js` and is pure: `detect`, `generate`,
  `validateSpdx`, `audit`, `listLicenses`. The CLI (`src/cli.js`), studio
  server (`src/server.js`) and MCP server (`src/mcp.js`) are thin shells.
- Tests: `node --test` (20 tests). Add a test for every signature,
  warning or template change.
- Never add a generated template for a long copyleft license; point to
  spdx.org instead. Never claim a text is standard when a warning fired.
- The studio binds to 127.0.0.1 only and caps request bodies; keep it that way.
