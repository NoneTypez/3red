# 3red

A personal macOS desktop app where an AI agent builds low-poly game assets in a live three.js scene, with
every action, agent status and limit usage visible and under control. The window follows the claude.ai
layout: sidebar, conversation, live 3D view.

## Status
Planning. See [ROADMAP.md](ROADMAP.md) (added via the "Approve project roadmap" PR).

## Getting started
- `npm install`, then `npm run dev` for the app with hot reload.
- `npm run check`: lint, type check and unit tests; `npm run e2e`: Electron tests on a fresh build.
- `npm run package`: `dist/mac-arm64/3red.app` (arm64, ad-hoc signed, own icon from `resources/icon.png`); copy it to `/Applications`.
  It uses the Claude subscription login of the Mac's user, like the dev app.

## Development process
Issue → branch → pull request with tests. Commits follow Conventional Commits.
