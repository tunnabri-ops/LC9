# LC9 — license checking skill for coding agents

Use LC9 before adding, changing or relying on a license in a repository.

## When to use

- A repo has a LICENSE file and you need to know what it actually is.
- You are about to write a LICENSE file or a `license` field.
- A license looks standard but may carry a custom clause (for example a
  named-party exclusion). A modified MIT text is not MIT and must not be
  declared as `MIT` in package metadata.

## How

MCP server: `node src/mcp.js` (stdio). Tools: `license_detect`,
`license_generate`, `license_list`, `spdx_validate`, `license_audit`.

CLI equivalents:

```sh
node src/cli.js detect LICENSE
node src/cli.js generate MIT --holder "Name" --year 2026 --out LICENSE
node src/cli.js check .
node src/cli.js spdx "(MIT OR Apache-2.0)"
```

## Rules

- If `detect` reports `standard: false` or any custom-restriction warning,
  do not label the project with the plain SPDX id; surface the warning to
  the user and use a `LicenseRef-…` id if a field must be filled.
- For GPL/Apache/MPL and other long texts, fetch the canonical wording
  from spdx.org; never retype them.
- LC9 is a checker, not legal advice — say so when the stakes are real.
