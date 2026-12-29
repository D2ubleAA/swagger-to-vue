# Changelog

Changes follow [Semantic Versioning](https://semver.org/). Dates are in UTC.
The 2023 entries summarize the notes distributed on npm. No source history
before the recovered npm archive is implied.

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
