# Contributing

Thanks for helping. LC9 is deliberately small and dependency-free.

- Run the tests before and after your change: `node --test`.
- New license signatures need characteristic phrases that cannot collide
  with an existing signature, plus a test with a real text or header.
- New generated templates are only accepted for short standard texts whose
  canonical wording is unambiguous; long copyleft texts stay on spdx.org.
- Detection warnings must be actionable: say what is wrong and why it
  matters, not just that something looks odd.
- Keep the CLI, studio and MCP server on the shared core in
  `src/license.js` — no duplicated logic.
