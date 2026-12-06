# Contributing to ArchGen

Thanks for helping out! A few ground rules keep the project safe to use and easy to distribute.

## Licensing of contributions

ArchGen is released under the [MIT license](./LICENSE). By submitting a contribution you agree that it is licensed under the same terms (inbound = outbound) and that you have the right to submit it.

## Checklist before opening a pull request

- **Tests**: `bun test` and `bun run typecheck` pass from the `App/` folder.
- **Dependencies**: do not add a dependency without discussing it first. Production dependencies must use an allowlisted license (MIT, ISC, Apache-2.0, BSD-2/3-Clause, MPL-2.0, EPL-2.0, CC0-1.0, 0BSD, BlueOak-1.0.0). After changing dependencies or icons run `bun run licenses:generate` and commit the updated `THIRD-PARTY-LICENSES.md` and `App/src/generated/licenses.json`.
- **Icons**: only submit artwork you drew yourself or that comes from a permissively licensed set. Every icon needs `source` and `license` metadata. Never add official logos or icons from cloud providers (AWS, Azure, GCP).
- **Safety**: every user-provided string that reaches the SVG must go through `escapeXml()`; never use `eval` or dynamic code execution.
- **Offline**: no network access at runtime and no headless browser.
- **Determinism**: the same input must always produce the same output.
