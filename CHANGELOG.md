# Changelog

Changes follow [Semantic Versioning](https://semver.org/). Dates are in UTC.
The 2023 entries summarize the notes distributed on npm. No source history
before the recovered npm archive is implied.

## Unreleased

- Read JSON files without any runtime dependencies. Standard installs still include `js-yaml` for `.yaml` and `.yml` files.

## 1.2.0 — 2026-12-29

- Track generated files with --manifest and detect stale outputs with --check-strict. Keep existing generation and --check behavior unchanged by default. Update js-yaml and Vitest.
- Standardize the README badges.

## [1.1.0] — 2026-12-29

### Added

- `--typed` generates exported TypeScript request and success-response types. It follows local references and understands arrays, required keys, enums, composition, nullability and read-only or write-only fields.
- `--vitest` emits tests for JavaScript and TypeScript with Vitest and mocked Axios. It implies `--test`.
- `--check` reports missing or outdated files without writing. `--dry-run` lists expected output. `--base-url` sets the server for one invocation.
- `-v` and `--version` print the installed generator version.

### Upgrading from 1.0.4

No command changes are required. The test suite compares default output for both bundled specs to the published 1.0.4 package byte for byte. The existing `-t` flag still emits Jest tests. Both `-ts` and `-js` remain available.

Opt into `--typed` in a clean output directory first. Required request bodies and inherited parameters become required arguments in this mode. Axios response data now reflect documented success schemas, with `unknown` for unresolved shapes and `void` for 204 or 205 responses. Compile the consuming app and review the diff before adopting the stricter types.

[1.1.0]: https://github.com/D2ubleAA/swagger-to-vue/compare/v1.0.4...v1.1.0

## [1.0.4] — 2026-12-29

### Fixed

- Read YAML with either extension and handle uppercase extensions, UTF-8 byte order marks, nested output folders and empty server lists.
- Apply operation, path and root servers in order. Resolve server variable defaults and include Swagger schemes, host and base path without a duplicate slash.
- Generate one service per HTTP operation. Ignore path metadata and vendor extensions. Use stable names when IDs are missing or invalid identifiers.
- Resolve local JSON Pointer references for paths, parameters and request bodies. Preserve operation argument order and append inherited arguments after overrides.
- Interpolate path parameters, encode query values, send headers and preserve request bodies. Keep zero, false and empty strings distinct from missing values.
- Escape string literals and check for conflicting file names and linked outputs before writing.
- Emit plain JavaScript with no TypeScript annotations in JS mode. Fix Axios calls for write methods and type Jest mocks in TypeScript. Generated tests now supply arguments and check the response.

### Compatibility

The CLI flags, file suffixes, named exports, HTTP method names and Axios response Promise contract remain in place. The command still replaces same-named regular files. Corrected URLs, bodies and headers change requests that were malformed in 1.0.3. Review the generated diff if your application used a workaround. Keep custom code outside generated files.

## [1.0.3] — 2023-06-14

- Dropped file extensions from generated Jest imports.

## 1.0.2, 1.0.1 — 2023-06-13

- Minor fixes.

## 1.0.0 — 2023-06-13

- Initial release.

[1.0.4]: https://github.com/D2ubleAA/swagger-to-vue/compare/v1.0.3...v1.0.4
[1.0.3]: https://www.npmjs.com/package/swagger-to-vue/v/1.0.3
