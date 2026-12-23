# Dependency licences

Checked 2026-12-23 for task 7.4 against `dist/mac-arm64/3red.app` built by `npm run package` (7.3).

## Result

No incompatible licence. Every package is MIT, ISC or Apache-2.0, except the Claude Agent SDK, which is
proprietary (see below). No npm package in the app is under a copyleft licence (GPL, LGPL, AGPL, MPL).

| Licence | Packages |
|---|---|
| MIT | 60 |
| ISC | 1 (`@ungap/structured-clone`) |
| Apache-2.0 | 1 (`gltf-validator`) |
| Proprietary (Anthropic) | 2 (`@anthropic-ai/claude-agent-sdk`, `@anthropic-ai/claude-agent-sdk-darwin-arm64`) |

Electron (MIT) and Chromium ship their own notices in `Contents/Resources/LICENSE.electron.txt` and
`LICENSES.chromium.html`. Some Chromium parts are LGPL or MPL, e.g. FFmpeg (LGPL-2.1) in
`Electron Framework.framework/Versions/A/Libraries/libffmpeg.dylib`. They are dynamically linked and their
notices ship in the app, so they are compatible.

## Claude Agent SDK

Both SDK packages carry the same `LICENSE.md`: "© Anthropic PBC. All rights reserved. Use is subject to
the Legal Agreements outlined here: https://code.claude.com/docs/en/legal-and-compliance."

Accepted by the owner (2026-12-23): 3red is a personal app used only by its owner and is not distributed.
**Review these terms before giving `3red.app` to anyone else**, because the app bundles the SDK and its
`claude` binary.

## What was checked

A package counts when its code is inside the app:

- `node_modules` in `app.asar` (and `app.asar.unpacked`): `npx asar list .../app.asar`;
- packages bundled by Vite into `out/main`, `out/preload` and `out/renderer` (some are devDependencies,
  e.g. `gltf-validator`, `i18next`, `react-markdown`): the `sources` of a one-off
  `npx electron-vite build --sourcemap`;
- the Electron runtime and `tailwindcss` (its generated CSS is in the renderer bundle).

Licence = the `license` field of each package's `package.json`; every package also has a licence file.
The two SDK packages point to a file instead (`SEE LICENSE IN README.md` / `LICENSE.md`); their licence is
read from their `LICENSE.md`.

## Packages

| Package | Licence | File |
|---|---|---|
| @anthropic-ai/claude-agent-sdk-darwin-arm64@0.3.350 | Proprietary (Anthropic) | LICENSE.md |
| @anthropic-ai/claude-agent-sdk@0.3.350 | Proprietary (Anthropic) | LICENSE.md |
| @ungap/structured-clone@1.4.0 | ISC | LICENSE |
| bail@2.0.2 | MIT | license |
| comma-separated-tokens@2.0.3 | MIT | license |
| decode-named-character-reference@1.3.0 | MIT | license |
| devlop@1.1.0 | MIT | license |
| electron@45.8.0 | MIT | LICENSE |
| estree-util-is-identifier-name@3.0.0 | MIT | license |
| extend@3.0.2 | MIT | LICENSE |
| gltf-validator@2.0.0-dev.3.10 | Apache-2.0 | LICENSE |
| hast-util-to-jsx-runtime@2.3.7 | MIT | license |
| hast-util-whitespace@3.0.0 | MIT | license |
| html-url-attributes@3.0.1 | MIT | license |
| i18next@27.2.13 | MIT | LICENSE |
| inline-style-parser@0.2.9 | MIT | LICENSE |
| is-plain-obj@4.1.0 | MIT | license |
| mdast-util-from-markdown@2.1.0 | MIT | license |
| mdast-util-to-hast@13.2.2 | MIT | license |
| mdast-util-to-string@4.0.0 | MIT | license |
| micromark-core-commonmark@2.0.4 | MIT | license |
| micromark-factory-destination@2.0.1 | MIT | license |
| micromark-factory-label@2.0.1 | MIT | license |
| micromark-factory-space@2.1.0 | MIT | license |
| micromark-factory-title@2.0.1 | MIT | license |
| micromark-factory-whitespace@2.0.1 | MIT | license |
| micromark-util-character@2.1.1 | MIT | license |
| micromark-util-chunked@2.0.1 | MIT | license |
| micromark-util-classify-character@2.0.1 | MIT | license |
| micromark-util-combine-extensions@2.0.1 | MIT | license |
| micromark-util-decode-numeric-character-reference@2.0.2 | MIT | license |
| micromark-util-decode-string@2.0.1 | MIT | license |
| micromark-util-edit-map@1.0.0 | MIT | license |
| micromark-util-html-tag-name@2.0.1 | MIT | license |
| micromark-util-normalize-identifier@2.0.1 | MIT | license |
| micromark-util-resolve-all@2.0.1 | MIT | license |
| micromark-util-sanitize-uri@2.0.1 | MIT | license |
| micromark-util-subtokenize@2.1.0 | MIT | license |
| micromark@4.0.3 | MIT | license |
| property-information@7.2.0 | MIT | license |
| react-dom@19.3.1 | MIT | LICENSE |
| react-markdown@10.1.0 | MIT | license |
| react@19.3.1 | MIT | LICENSE |
| remark-parse@11.0.0 | MIT | license |
| remark-rehype@11.1.2 | MIT | license |
| scheduler@0.28.0 | MIT | LICENSE |
| space-separated-tokens@2.0.2 | MIT | license |
| style-to-object@2.0.2 | MIT | LICENSE |
| tailwindcss@4.3.5 | MIT | LICENSE |
| three-bvh-csg@0.0.19 | MIT | LICENSE |
| three-mesh-bvh@0.10.1 | MIT | LICENSE |
| three@0.187.0 | MIT | LICENSE |
| trim-lines@3.0.1 | MIT | license |
| trough@2.2.0 | MIT | license |
| unified@11.0.5 | MIT | license |
| unist-util-is@6.0.1 | MIT | license |
| unist-util-position@5.0.0 | MIT | license |
| unist-util-stringify-position@4.0.0 | MIT | license |
| unist-util-visit-parents@6.1.0 | MIT | license |
| unist-util-visit@5.2.0 | MIT | license |
| vfile-message@4.0.4 | MIT | license |
| vfile@6.0.3 | MIT | license |
| zod@4.6.7 | MIT | LICENSE |
| zustand@5.1.0 | MIT | LICENSE |
