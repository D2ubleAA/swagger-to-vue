# swagger-to-vue

[![npm version](https://img.shields.io/npm/v/swagger-to-vue)](https://www.npmjs.com/package/swagger-to-vue)
[![Tests](https://github.com/D2ubleAA/swagger-to-vue/actions/workflows/test.yml/badge.svg)](https://github.com/D2ubleAA/swagger-to-vue/actions/workflows/test.yml)
[![ISC license](https://img.shields.io/badge/license-ISC-blue.svg)](./LICENSE)

Turn a local **Swagger 2** or **OpenAPI 3** document into JavaScript or TypeScript services that use Axios. Each operation gets its own file, named export and optional Jest test. The generated code runs without the generator.

## Try it in a Vue project

Install Axios in the consuming app with `npm install axios`. The services are plain ES modules, so you can also use them outside a component.

```sh
npm install --save-dev swagger-to-vue@1.0.4
npx swagger-to-vue -i node_modules/swagger-to-vue/examples/projects.yaml -o src/api -ts -t
```

The bundled [projects.yaml](./examples/projects.yaml) describes three operations. The command creates `ListProjects.service.ts`, `GetProject.service.ts` and `UpdateProject.service.ts`, plus a `.service.test.ts` file per operation.

```ts
// src/load-project.ts
import { GetProjectService } from './api/GetProject.service';

export async function loadProject(id: string) {
  const response = await GetProjectService.get(id, ['active', 'frontend'], 'trace-42');
  return response.data;
}
```

Pass `-js` instead of `-ts` for JavaScript. The returned Promise resolves to the full Axios response.

For `id = "A/B"` the request is

```http
GET /v1/projects/A%2FB?tag=active&tag=frontend HTTP/1.1
Host: api.example.com
X-Trace: trace-42
```

## CLI

| Option | Meaning |
| --- | --- |
| `-i`, `--input` | Required local `.json`, `.yaml` or `.yml` file |
| `-o`, `--output` | Required destination. Missing directories are created |
| `-ts`, `--typescript` | Emit TypeScript |
| `-js`, `--javascript` | Emit JavaScript. Choose one language. TypeScript wins if both are passed |
| `-t`, `--test` | Generate Jest tests with mocked Axios |
| `-h`, `--help` | Print help |

Use a dedicated directory and review changes in version control. **Existing generated file names are overwritten**, including edits made by hand. Unrelated or obsolete files are left in place. Invalid input, unresolved operation references and file collisions return a nonzero exit code.

## How inputs map to services

- A valid `operationId` such as `GetProject` becomes the named export `GetProjectService`. An absent ID uses the HTTP verb and path. Invalid identifier characters become underscores.
- Arguments follow operation parameter order. Inherited path-item parameters follow, except those overridden by name and location. The OpenAPI request body comes last. Pass `undefined` to skip an optional position before later arguments.
- For [books.json](./examples/books.json), `LookUpService` exposes `get(limit, include, cached, isbn)`. The inherited `isbn` goes into the URL. The `include` list uses Swagger CSV encoding.
- The first server at operation, path or document level wins. Variables use defaults. Swagger uses the first declared scheme, a protocol-relative address when only the host is set, or a relative path without a host.
- Use Axios interceptors for auth, retries and app-specific configuration. The CLI never needs your API keys.

## Scope of 1.x

The tested inputs cover Swagger 2.0 and OpenAPI 3.0/3.1, JSON bodies, scalar paths and headers, common array query styles, and local JSON Pointer references for routes, parameters and request bodies. Supported verbs are GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS and TRACE. Browser restrictions still apply to TRACE.

Bundle external references into one document first. This tool does not validate the full specification, generate response models, configure authentication, handle cookie parameters, or implement every media type and serialization style. Review multipart files, nested objects and non-JSON responses manually.

Generated tests assume Jest with ES module transformation or a TypeScript compilation step. The integration suite compiles both output modes and runs them in Jest. Separate tests exercise real Axios serialization through a local adapter.

## Development

Use Node.js 24.15+ within the 24.x line or Node.js 26 and npm.

```sh
npm ci --ignore-scripts
npm test
npm run test:pack
```

The last command installs the npm tarball into an empty directory, runs the installed CLI and checks the output. Integration tests make no calls to the example servers.

[Changelog](./CHANGELOG.md) · [Report an issue](https://github.com/D2ubleAA/swagger-to-vue/issues) · [AlexGF](https://github.com/D2ubleAA) · [ISC](./LICENSE)
