# Changelog

## 1.0.0 — 2026-12-20

- License identification for 15 common licenses by characteristic phrases,
  with confidence, holder/year extraction, and warnings for named-party
  exclusion clauses, unfilled placeholders and partial matches.
- Generation of MIT, MIT-0, ISC, BSD-2-Clause, BSD-3-Clause and Unlicense
  files; long copyleft texts are refused with a pointer to spdx.org.
- SPDX expression validation (AND/OR/WITH, parentheses, LicenseRef ids).
- Project audit: LICENSE/COPYING consistency against package.json.
- CLI, local web studio, and a five-tool MCP stdio server. Zero dependencies.
