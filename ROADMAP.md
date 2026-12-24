# 3red — Roadmap

> Status: draft for approval · Created: 2026-12-17 · Owner: @NoneTypez

## 1. Goal and problem
AI tools for 3D work like a black box: you cannot see what the model does to the scene, what it costs, or
where it got stuck. 3red is a personal macOS desktop app where an AI agent builds low-poly game assets in a
three.js scene while every action, agent and subagent status, and limit usage is visible live and under the
owner's control. The window follows the familiar claude.ai layout: sidebar on the left, conversation in the
middle, live 3D view and status on the right.

## 2. MVP
**Features**
- claude.ai-style window: sidebar with saved conversations, chat in the middle, right panel with the 3D view,
  the action feed and statuses; UI in Russian and English with a switcher.
- When the `byte-prompt` skill is installed, every request is first formatted by it (ADR-013); the owner sees the formatted prompt, can
  answer its questions, edit it, and confirms it before the agent starts.
- The agent changes the three.js scene only through scene tools (add / remove / transform objects, materials,
  groups, boolean operations, a view snapshot).
- Every tool call is a line in the action feed and a visible change in the 3D view: added objects fade in
  highlighted, removed objects fade out, transforms animate.
- Live status of the main agent and every subagent (running / waiting for an answer / done / stopped /
  failed), questions from the agent answered in the UI, a Stop button, limit utilization with reset time, and
  the estimated cost of a run.
- Export to GLB through a save dialog, validated by the Khronos glTF validator.
- Conversations, scenes and the action log are stored locally.
- Optional, cut first: attach a reference image; the agent compares a snapshot of the scene with it.

**MVP is done when:** on a Mac the owner opens the packaged 3red app, types "make a low-poly wooden chest",
sees the formatted prompt and confirms it; on the right the chest's parts appear and change step by step,
every action is a line in the feed, the agent status and limit usage are visible, and Stop halts the work;
the saved GLB opens in Blender (or Godot) without errors.

## 3. Non-goals (not in the first version)
- Blender or text-to-3D generators (e.g. Meshy) inside the app — geometry is three.js only (ADR-003).
- Image textures, UV unwrapping, rigging, animation — low-poly flat-material assets first (procedural textures came in Stage 11, ADR-012).
- FBX export — three.js has no FBX exporter; GLB covers Unity, Godot and Blender.
- Rollback to a step and per-step approval — the feed and Stop are enough control for the MVP.
- Windows / Linux builds, code signing, notarization, auto-update — personal macOS app.
- Accounts, cloud storage, sync — single user, local data.
- macOS system notifications, OBJ / STL export — see Open questions.

## 4. Definition of Done (every task)
- The result described in the task is visible or runnable, and its verification step was run with output.
- Tests for the change are in the same PR and pass locally (`npm run check`); no GitHub Actions CI (removed 2026-12-19).
- Lint and format are clean (Biome).
- No secrets in the diff; `.env.example` updated if a new variable appeared.
- The issue's acceptance criteria (the task's Result and Verify columns plus this list) are checked one by one
  in the PR description.
- PR is one coherent change, uses Conventional Commits, links its issue when there is one, and `byte-grill-review`
  ended with `VERDICT: SATISFIED` on its head.
- UI changes are compared side by side with the approved mockup; Electron windows in tests are not shown
  (`show: false`) so they do not take focus.
- Project memory updated at session end: stage checklist, journal entry, ADR if a decision was made, "Current status".

## 5. Stack
| Layer | Choice | Version | Why | Alternative — why not |
|---|---|---|---|---|
| Desktop shell | Electron | 45.8.0 (Node 24.24, Chromium 156) | Web UI as a Mac app; the Agent SDK runs natively in Node | Tauri — Rust plus a separate Node sidecar for the SDK |
| Build tooling | electron-vite + Vite | 6.0.0 + 8.4.4 | Fast dev server with hot reload for main, preload and renderer | Electron Forge — more setup for the same result |
| Language | TypeScript | 7.0.2 | Types catch errors before running | — |
| UI | React + Tailwind CSS | 19.3.1 + 4.3.5 | Component UI; utility styles driven by design tokens | Vue / Svelte — owner's projects are TS + React |
| UI state | zustand | 5.1.0 | Small store for feed, statuses, selection | Redux — heavier |
| 3D | three + three-bvh-csg (+ three-mesh-bvh) | 0.187.0 + 0.0.19 (+ 0.10.1) | Scene, rendering, GLTFExporter; CSG for boolean operations | React Three Fiber — an extra layer between agent actions and the scene |
| AI | @anthropic-ai/claude-agent-sdk + zod | 0.3.350 + 4.6.7 | Agents, subagents, hooks, status events, in-process tools | Own loop on the Messages API — subagents and statuses rebuilt by hand |
| i18n | i18next + react-i18next | 27.2.13 + 18.0.3 | RU / EN switch | Own dictionary — reinventing it |
| Markdown | react-markdown | 10.1.0 | Agent replies in the chat; no raw HTML (added in 3.6, owner's choice 2026-12-19) | Own renderer — more code and tests to own |
| Storage | Plain files (JSON, JSONL) | — | Conversations, scenes and the action log in `~/Library/Application Support/3red/` | SQLite — overkill for one user |
| Auth | None in the app; the SDK uses the local Claude Code login | — | Single user (ADR-004) | API key — kept as the fallback |
| Tests | Vitest, Playwright, gltf-validator | 5.1.2, 1.66.0, 2.0.0-dev.3.10 | Unit tests; Electron e2e run locally; official GLB validation | — |
| Lint / format | Biome | 2.6.11 | One fast tool for lint and format | ESLint + Prettier — two tools and configs |
| CI | none | — | Removed 2026-12-19: `npm run check` runs locally before a PR | — |
| Packaging | electron-builder | 26.18.0 | Unsigned arm64 `3red.app` for the owner | — |
| Hosting | None | — | Local desktop app | — |

Versions checked on 2026-12-17 with `npm view <package> version` and nodejs.org/dist/index.json.
The Agent SDK is pre-1.0 and released almost daily: versions are pinned exactly and upgraded in their own PR.

## 6. Skills and tools by stage
| Stage | Skill / tool | Purpose | Status |
|---|---|---|---|
| all | superpowers:test-driven-development | Tests in the same task as the code | installed |
| all | superpowers:verification-before-completion, superpowers:systematic-debugging | "Done" only with evidence; root-cause debugging | installed |
| all | byte-grill-review | Review every PR before merge, until `VERDICT: SATISFIED` | installed |
| 1, 4, 5, 6 | claude-api | Agent SDK reference | installed |
| 2, 3 | impeccable, frontend-design | Mockup variants, then UI built to the mockup | installed |
| 1, 4, 7, 11 | threejs-skills (CloudAI-X) | Current three.js API (geometry, materials, textures, loaders, asset pipeline) | install: `npx skills add cloudai-x/threejs-skills` (github.com/CloudAI-X/threejs-skills) |
| 5 | dataviz | Limit meter | installed |
| all | run | Launch the app and check changes live | installed |

## 7. Stages and tasks

### Stage 0 — Foundation
**Result:** an empty 3red window opens; lint, type check and tests run locally (CI removed 2026-12-19); direct
pushes to `main` are refused.

| # | Task | Result | Verify | Depends on | Skills | Est. (min) | Status |
|---|---|---|---|---|---|---|---|
| 0.1 | Scaffold electron-vite (React + TS), exact versions (`save-exact`) | Empty 3red window opens | `npm run dev` shows a window titled 3red; `npm run build` passes | — | verification | 25 | done (#4) |
| 0.2 | Biome lint and format | `lint` and `format` scripts | `npm run lint` exits 0 | 0.1 | — | 15 | done (#6) |
| 0.3 | Vitest and an aggregate `check` script (lint + types + tests) | First passing test | `npm run check` shows 1 passed | 0.2 | TDD | 20 | done (#8) |
| 0.4 | CI on pull requests (ubuntu, Node 26, npm cache), Dependabot alerts, `npm audit` | Checks run on PRs only | A PR shows a green check in under 10 minutes | 0.3 | — | 20 | done (#10); CI removed 2026-12-19 (#68) |
| 0.5 | PR and issue templates (English, acceptance-criteria checklist) | `.github/` templates | A new issue shows the template | — | — | 15 | done (#12) |
| 0.6 | Protect `main` (API; on the free plan a pre-push hook) | Direct pushes to `main` refused | `gh api …/protection` shows rules, or `git push origin HEAD:main` is refused | 0.4 | — | 10 | done (#16) |
| 0.7 | Electron isolation baseline: `contextIsolation`, `sandbox`, no `nodeIntegration`, CSP | Renderer isolated from Node | Unit test asserts `webPreferences` | 0.3 | TDD | 20 | done (#18) |
| 0.8 | `.env.example` and env loading for development flags | Documented dev variables | App starts with `.env` copied from the example; `.env` is ignored | 0.1 | — | 10 | done (#20) |

### Stage 1 — End-to-end slice and spikes (real agent, real scene)
**Result:** the owner types "add a cube"; a real agent (Claude Code subscription) calls a tool; the cube
appears in the three.js view with a feed line and a running / done status; Stop works; the cube exports to a
GLB that passes the validator; spike findings (auth, limits, byte-prompt in the SDK) are recorded.

| # | Task | Result | Verify | Depends on | Skills | Est. (min) | Status |
|---|---|---|---|---|---|---|---|
| 1.1 | Spike: Agent SDK in the main process via the subscription login | Script logs every SDK message; vault note on `apiKeySource`, `rate_limit_event`, session state, `interrupt()`; ADR-004 confirmed or switched to API key | Log shows the agent's reply and the limit fields are documented | 0.7 | claude-api | 25 | done (#22) |
| 1.2 | Spike: `byte-prompt` inside the SDK | Note on invoking the skill and how its questions reach `canUseTool` | Log shows a formatted prompt or the skill's question | 1.1 | claude-api | 20 | done (#25) |
| 1.3a | Typed IPC contract (channels, zod schemas, `ThreeRedApi`) and main-process handlers | Channels: send prompt, stop, agent events; payloads validated on receipt | Unit test: an invalid event is rejected | 0.7 | TDD | 25 | done (#27) |
| 1.3b | Preload bridge: `contextBridge` exposes `window.threeRed`; preload built as CJS for the sandbox | Renderer can send a prompt and receive events | Unit test of the bridge; live: `window.threeRed` exists in the running app | 1.3a | TDD, run | 25 | done (#29) |
| 1.4 | Scene core: `SceneDocument` and an action reducer (add, remove) | Plain data plus reducer, no rendering | Unit tests for each action | 0.3 | TDD | 25 | done (#31) |
| 1.5 | 3D view: three.js renders `SceneDocument` (camera, light, orbit, grid) | Empty scene with a grid, updates on document change | Test: document with an object → a mesh in the three.js scene; grid visible live | 1.4 | threejs-skills | 25 | done (#33) |
| 1.6 | Agent tool `add_box` (`createSdkMcpServer`); `canUseTool` denies everything else | An agent call changes the scene and emits an event | Unit test of the handler; test: Bash and Write are denied | 1.1, 1.3a, 1.4 | claude-api, TDD | 25 | done (#35) |
| 1.7a | Agent wiring in main: `query` with `agentOptions()` and the scene tools, SDK messages → agent events (status, text, tool, scene, error), filtered `env` | A prompt sent through `window.threeRed` runs a real agent | Unit tests with a mocked SDK; live: running → tool → scene → done events | 1.3b, 1.6, 1.10 | claude-api, TDD | 25 | done (#38) |
| 1.7b-1 | IPC sender-frame check: agent invokes are accepted only from the top-level app page | Other frames and pages cannot drive the agent | Unit tests (null frame, subframe, other origin, other file) plus a live prompt | 1.7a | TDD | 15 | done (#42) |
| 1.7b-2 | i18n setup: i18next with EN + RU dictionaries for the temporary chat texts (input, send, statuses) | UI texts come from dictionaries | Unit test: both locales have the same keys and resolve | 1.7b-1 | TDD | 20 | done (#45) |
| 1.7b-3 | Minimal chat and feed: zustand event store, input → agent run, events as lines, status, the scene event updates the 3D view | End-to-end path on a real agent | Store unit tests; live: "add a cube" → cube in 3D, a feed line, status changes | 1.5, 1.7a, 1.7b-2 | run, TDD | 30 | done (#47) |
| 1.7c | Keep agent events inside the app page: block navigation and `window.open`, `broadcast` only to the app frame (from the #42 review, issue #43) | Another page cannot read agent events | Unit tests for the guard and the filter; live prompt still works | 1.7b-1 | TDD | 20 | done (#49) |
| 1.7d | Send the current scene and run status to a window after it loads (from the #47 review, issue #48) | A reloaded or reopened window shows the real state | Unit tests for runner status and per-window sync; live: add a cube, reload, cube still shown | 1.7b-3 | TDD | 20 | done (#50) |
| 1.8a | Stop in main: streaming input so `interrupt()` works, `runner.stop()`, an interrupted run ends as `stopped`, close as fallback | Run halts, status "stopped" | Tests with a mocked query plus a live `window.threeRed.stop()` | 1.7b-3 | TDD | 20 | done (#52) |
| 1.8b | Stop button in the chat while a run is going (EN + RU texts approved by the owner) | Owner can stop from the UI | Live: long prompt, click Stop → status "Stopped" | 1.8a | run | 15 | done (#54) |
| 1.9 | Spike: export the scene to GLB (GLTFExporter) and validate with gltf-validator | Export function and test | Test: validator reports 0 errors; the file opens in Blender | 1.4 | threejs-skills | 25 | done (#56) |
| 1.10 | Isolate the agent from the owner's Claude Code setup: shared SDK options (no built-in tools, only the scene MCP server, `strictMcpConfig`, no setting sources, plugins, skills or auto memory, default permission mode) | `agentOptions()` used by every agent run | Unit test of the options; live: `init` lists only the scene tool and the scene MCP server | 1.6 | claude-api, TDD | 20 | done (#36) |

### Stage 2 — Mockup
**Result:** the owner has chosen one of three mockups of the window; design tokens and UI texts are approved.

| # | Task | Result | Verify | Depends on | Skills | Est. (min) | Status |
|---|---|---|---|---|---|---|---|
| 2.1 | Design brief: claude.ai-style layout, muted palette, the owner's real screen size, right-panel states (running / waiting / stopped / limit) | Vault note | Owner confirms the brief | — | impeccable | 15 | done (#58) |
| 2.2 | Mockup variant A (static HTML) | `design/mockup-a.html` | Opens in a browser; all panel states shown | 2.1 | impeccable | 25 | done (#58) |
| 2.3 | Mockup variant B | `design/mockup-b.html` | Same | 2.1 | impeccable | 25 | done (#60) |
| 2.4 | Mockup variant C | `design/mockup-c.html` | Same | 2.1 | impeccable | 25 | done (#62) |
| 2.5a | Choice and lock-in: mockup B chosen; colour, type and spacing tokens in `DESIGN.md` | `DESIGN.md` | Owner's "yes" in chat; linked from an ADR | 2.2, 2.3, 2.4 | impeccable | 20 | done (#64) |
| 2.5b | All UI texts (EN + RU) approved by the owner | Text table for the window | Owner's "yes" on every text | 2.5a | impeccable | 20 | done (#69) |
| 2.5c | impeccable sidecar for `DESIGN.md` (split from 2.5a for the size limit) | `.impeccable/design.json` | `npm run check` green; values match `DESIGN.md` | 2.5a | impeccable | 10 | done (#66) |

### Stage 3 — Window built to the mockup
**Result:** the app looks like the approved mockup: three columns, saved conversations in the sidebar, chat,
right panel with the 3D view, feed and status area; RU / EN switch; the Stage 1 slice works inside it.

| # | Task | Result | Verify | Depends on | Skills | Est. (min) | Status |
|---|---|---|---|---|---|---|---|
| 3.1 | Tailwind 4 with tokens from `DESIGN.md` | Window styles use the tokens | Test or screenshot: colours match the tokens | 2.5a | frontend-design | 20 | done (#70) |
| 3.2 | Three-column layout per mockup (collapsible sidebar) | Layout as in the mockup | Live plus Playwright e2e: three regions present | 3.1 | impeccable | 25 | done (#71) |
| 3.3 | i18n RU / EN: all strings from dictionaries, switcher | Language changes without restart | Unit test: both dictionaries have the same keys | 3.2, 2.5b | TDD | 25 | done (#72) |
| 3.4 | Conversation storage: JSON in `Application Support/3red` | Save, load, list | Unit tests on a temp directory | 1.3 | TDD | 25 | done (#74) |
| 3.5 | Sidebar: conversation list, New, switching | Conversations survive a restart | Live: restart → conversation still there | 3.2, 3.4 | run | 25 | done (#75) |
| 3.6 | Chat column per mockup (markdown messages, input); move the chat from 1.7 | Chat as in the mockup | Live plus a message-rendering test | 3.2 | frontend-design | 30 | done (#76) |
| 3.7 | Right panel per mockup: 3D view, feed, status area (move 1.5 and 1.7) | Panel as in the mockup | Live: the Stage 1 slice works in the new window | 3.2 | frontend-design | 25 | done (#77) |
| 3.8 | Side-by-side comparison with the mockup (lesson C1) and fixes | No visible differences | Two screenshots side by side in the PR | 3.5, 3.6, 3.7 | impeccable | 20 | done (#78) |

### Stage 4 — Scene tools and live visualization
**Result:** the agent builds an asset from primitives, transforms, materials, groups and boolean operations,
checks itself with view snapshots; every action is animated in the 3D view and listed in the feed; the scene
is saved with the conversation.

| # | Task | Result | Verify | Depends on | Skills | Est. (min) | Status |
|---|---|---|---|---|---|---|---|
| 4.1 | `add_primitive`: box, sphere, cylinder, cone, torus, plane with parameters and a name | Agent builds from primitives | Unit test per type | 1.6 | threejs-skills, TDD | 25 | done (#79) |
| 4.2 | Object edit tools: `transform_object`, `remove_object` | Move, rotate, scale, delete | Unit tests | 4.1 | TDD | 20 | done (#80) |
| 4.3 | `set_material`: colour, roughness, metalness, flat shading | Materials | Unit tests | 4.1 | threejs-skills | 20 | done (#81) |
| 4.4 | Hierarchy tools: `group`, `ungroup`, `set_parent` | Object hierarchy | Unit tests | 4.2 | TDD | 25 | done (#82) |
| 4.5 | `boolean`: union, subtract, intersect (three-bvh-csg) | Cut-outs and compound shapes | Test: box minus cylinder → valid mesh | 4.1 | threejs-skills | 30 | done (#83) |
| 4.6 | `render_view`: PNG snapshot of the 3D view returned to the agent | Agent sees its own result | Test: tool returns an image; the feed shows the snapshot | 3.7 | threejs-skills | 30 | done (#84) |
| 4.7 | Live visualization: added objects fade in highlighted, removed ones fade out, transforms animate | Every action is visible | Live plus a test that durations come from tokens | 4.2 | frontend-design | 30 | done (#85) |
| 4.8 | A feed line per action (RU / EN, object name); clicking selects the object in 3D | Feed linked to the scene | Formatter test; live click → selection | 4.7, 3.3 | TDD | 25 | done (#86) |
| 4.9 | Save the scene and the action log (JSONL) with the conversation | Scene restored after restart | Save / load unit test; live restart | 3.4, 4.4 | TDD | 25 | done (#87) |
| 4.10 | Agent system prompt: low-poly game assets, tools only, self-check with `render_view` | Predictable agent behaviour | Live: a chest is built without tool errors | 4.6 | claude-api | 20 | done (#88) |

### Stage 5 — Agent, subagent and limit control
**Result:** the right panel always shows the main agent's state, every subagent's state, the agent's
questions (answered in the UI), the limit meter and run cost; Stop halts everything.

| # | Task | Result | Verify | Depends on | Skills | Est. (min) | Status |
|---|---|---|---|---|---|---|---|
| 5.1 | Event model: SDK messages (`task_*`, `result`, `rate_limit_event`, tool results) → app events (session state dropped: the SDK sends it only behind an undocumented env var) | One clear event stream | Unit tests on SDK logs recorded by `scripts/record-agent-events.ts` (spike 1.1 logs were lost) | 1.1, 1.3 | TDD | 30 | done (#89) |
| 5.2 | Main agent status: running / waiting for answer / done / stopped / error | Always visible | Reducer test; live during a run | 5.1, 3.7 | frontend-design | 20 | done (#90) |
| 5.3 | Subagent list: started, short progress, done / failed / stopped | Subagents visible | Test on logs; live with a subagent request | 5.1 | TDD | 25 | done (#91) |
| 5.4 | Agent questions: `AskUserQuestion` → option card in the UI → answer returned | Agent waits, owner answers | `canUseTool` test; live | 5.2 | claude-api | 30 | done (#92) |
| 5.5 | Limit meter (utilization, reset time, warning) and run cost marked as an estimate | Usage visible live | Test on logs; live | 5.1 | dataviz | 25 | done (#93) |
| 5.6 | Stop halts the agent and subagents; UI per mockup | Full stop | e2e plus live: statuses → stopped | 1.8a, 1.8b, 5.3 | TDD | 20 | done (#94) |
| 5.7 | Chat limit line and closed composer per mockup `#limit` | Owner sees in the chat that the limit is reached and cannot send | Unit + e2e; live | 5.2, 5.5 | TDD | 25 | done (#95) |

### Stage 6 — Prompt preparation (byte-prompt)
**Result:** every request is formatted by `byte-prompt`; the owner answers its questions, edits or confirms
the prompt, and only then the agent starts.

| # | Task | Result | Verify | Depends on | Skills | Est. (min) | Status |
|---|---|---|---|---|---|---|---|
| 6.1 | Separate SDK run limited to the Skill tool: `byte-prompt` formats the raw text; the app extracts the prompt | Function raw text → formatted prompt | Parser unit test; live | 1.2, 5.1 | claude-api, TDD | 30 | done (#96) |
| 6.2 | Prompt card: show, Confirm, Edit | Prompt visible before the run | Component test; live | 6.1, 3.6 | frontend-design | 25 | done (#97) |
| 6.3 | `byte-prompt` questions go through the card from 5.4 | Clarifications can be answered | Live on a vague request | 6.2, 5.4 | — | 15 | done (#98) |
| 6.4 | The confirmed prompt starts the agent; raw and formatted texts saved in the conversation | Full path from request to agent | Storage test; live | 6.2 | TDD | 20 | done (#99) |

### Stage 7 — Export and packaging
**Result:** GLB export through a save dialog, validated on every export; a packaged `3red.app`; the MVP
criterion checked end to end.

| # | Task | Result | Verify | Depends on | Skills | Est. (min) | Status |
|---|---|---|---|---|---|---|---|
| 7.1 | Export GLB button and save dialog | File on disk | e2e: file created | 1.9, 3.7 | — | 20 | done (#100) |
| 7.2 | Run gltf-validator on every export; result as a feed line | Validity visible at once | Unit test | 7.1 | TDD | 20 | done (#101) |
| 7.3 | Package `3red.app` (electron-builder, arm64, unsigned; SDK binary unpacked from asar) | App runs from `/Applications` | Launch the packaged app; the slice works | 7.2 | — | 30 | done (#102) |
| 7.4 | Dependency licence check | Licence list with no incompatible licences | Licence report attached to the PR | 7.3 | — | 10 | done (#103) |
| 7.5 | MVP acceptance: the chest scenario in the packaged app; GLB opened in Blender | MVP criterion met | Screenshots and a vault entry; each criterion item checked | 7.3, 4.10, 5.6, 6.4 | verification | 30 | done (#104) |

### Stage 8 — Reference image (cut first)
**Result:** a reference image can be attached; the agent compares a scene snapshot with it, visible in the feed.

| # | Task | Result | Verify | Depends on | Skills | Est. (min) | Status |
|---|---|---|---|---|---|---|---|
| 8.1 | Drag or paste an image into the chat; stored and sent to the agent | Agent sees the reference | Storage test; live | 3.6 | — | 30 | done (#105) |
| 8.2 | Agent compares the `render_view` snapshot with the reference; a feed line shows it | Comparison visible | Live | 8.1, 4.6 | claude-api | 20 | done (#106) |

### Stage 10 — Step history
**Result:** every step that changed the scene keeps the scene after it; the owner rolls back to any step from the feed.

| # | Task | Result | Verify | Depends on | Skills | Est. (min) | Status |
|---|---|---|---|---|---|---|---|
| 10.1 | The action log entry of each scene-changing call keeps the scene after it | Scenes per step on disk | Controls test; live | 4.9 | — | 30 | done (#107) |
| 10.2 | A button on a feed step rolls the scene back to that step (no confirmation) | Rollback works | Store test; live | 10.1 | — | 40 | done (#108) |

### Stage 12 — Comfort
**Result:** the owner deletes chats from the sidebar and hears from the agent when it waits.

| # | Task | Result | Verify | Depends on | Skills | Est. (min) | Status |
|---|---|---|---|---|---|---|---|
| 12.1 | A trash button on a chat row deletes the chat and its files after a second click | Chats can be deleted | Store, session, list tests; live | 3.5 | — | 40 | done (#109) |
| 12.2 | A macOS notification when the agent waits for an answer or a prompt confirmation and the window is not focused | Owner is told | Renderer test; live | 5.4, 6.2 | — | 30 | done (#110) |

### Stage 9 — More formats
**Result:** the owner exports the scene as GLB, OBJ or STL; OBJ and STL carry the shape only (owner, 2026-12-23).

| # | Task | Result | Verify | Depends on | Skills | Est. (min) | Status |
|---|---|---|---|---|---|---|---|
| 9.1 | The Export button opens a GLB / OBJ / STL menu; OBJ and STL through three.js exporters, geometry only, logged in the feed without a check | Three formats | Renderer, IPC, main tests; e2e | 7.2 | taste | 40 | done (#111) |

### Stage 11 — Textures (ADR-012)
**Result:** the agent gives a shape a procedural texture (wood, planks, stone, brick, noise) drawn in three.js in two
colours, 64x64 px without smoothing, laid on by box projection in world units; GLB carries it as PNG, OBJ and STL
stay shape only (owner, 2026-12-23).

| # | Task | Result | Verify | Depends on | Skills | Est. (min) | Status |
|---|---|---|---|---|---|---|---|
| 11.1 | Optional material `texture` {pattern, color2, scale}; `set_material` sets or clears it; first pattern `noise` drawn by a pure deterministic function as 64x64 RGBA pixels into a `DataTexture`, nearest filter, repeat; box-projection UV per face normal on a non-indexed geometry (`toNonIndexed()`), in world units: the object's world scale (parent groups included), computed from the document by `worldMatrix` in `src/shared/transform.ts` (three.js nodes are not reparented yet when the mesh updates), is part of the geometry cache key, so a scale or parent change rebuilds the UV; meshes free the texture with the material; the scene diff counts a texture change; OBJ export drops the UV (shape only) | One texture on any shape | Shared pixel + UV tests (box and sphere, scale, parent-scale and reparent change), tool test, OBJ has no `vt`; `render_view` live | 4.3 | threejs-textures | 60 | done (#114) |
| 11.2 | Patterns `wood`, `planks`, `stone`, `brick` | Five patterns | Pixel tests; `render_view` per pattern | 11.1 | threejs-textures | 50 | done (#115) |
| 11.3 | GLB export embeds the textures as PNG (GLTFExporter needs a canvas, so after 11.1 a textured GLB may already carry an unchecked image; this task makes it right); validator 0 errors | Textured GLB | e2e export of a textured scene + main validator 0 errors; Blender import | 11.1, 9.1 | threejs-loaders | 40 | done (#116) |
| 11.4 | Agent prompt: when and how to texture; live check on a textured asset | Agent uses textures | Prompt test; live chest | 11.2 | — | 30 | done (#117) |

### Stage 13 — More scene tools
**Result:** the agent renames objects, copies an object or group in a row or a ring in one call, and builds two new
shapes from a profile: an extruded polygon and a lathe (owner, 2026-12-24). Mirror is left out: a negative scale breaks
normals and export, and symmetric parts are copies with a turn. Feed texts of every new tool are approved by the owner
in its task.

| # | Task | Result | Verify | Depends on | Skills | Est. (min) | Status |
|---|---|---|---|---|---|---|---|
| 13.1 | Tool `rename_object` {name, newName, nth?}: renames an object or group; newName must not belong to another object (case and outer spaces ignored, like every name lookup; the object itself does not count, so "crate" -> "Crate" works); when name matches several objects (scenes saved before 4.2), `nth` (1-based, list_objects order) picks one and is required, with a unique name `nth` other than 1 is refused; only this tool accepts `nth`; the tool joins `SCENE_TOOL_NAMES` and the prompt's tool list in this task (the prompt test names every scene tool); feed key `feed.tools.rename` (target = new name); older feed rows keep the old name and stop selecting the object (accepted) | Old scenes with repeated names become editable | Scene action tests (free name, taken name, case-only change, nth required / refused); tool test on a scene with repeated names | 4.2 | — | 30 | done (#123) |
| 13.2 | Tool `duplicate` {name, count 1-32, offset?, angle?, center?}: copies the object with its whole subtree into the same parent, new ids; names are compared as the name lookup compares them (case and outer spaces ignored); each copy takes one number n, the smallest from 2 up for which every name of the subtree, with a trailing number replaced by n, is free ("Leg" + "Foot" -> "Leg 2" + "Foot 2"; "Leg 1" -> "Leg 2"); when replacing would give two names of one copy the same name (children "Leg 1".."Leg 4"), every name keeps its number and gets " n" appended instead ("Leg 1 2".."Leg 4 2"), n then chosen free for the appended names; copy k is moved by k x offset, and with `angle` (radians) also turned by k x angle about the parent's vertical axis through `center` [x, z] (default the parent origin), its rotation composed with the shared `src/shared/transform.ts` math; boolean geometry is built once per recipe and shared by its copies in the renderer (CSG on 32 copies would freeze the window), UV stays per mesh; the tool joins `SCENE_TOOL_NAMES` and the prompt's tool list; one feed row `feed.tools.duplicate` with the count: tool event, log entry and `FeedRow` gain `count`, RU plural keys | Rows and rings of copies in one call | Scene action tests (subtree, ids, names incl. a subtree with numbered children, linear and ring placement, group copy keeps world placement); tool test; sync test (one CSG build for copies); feed test with count; `render_view` live | 4.4 | — | 60 | done (#125) |
| 13.3 | Geometry kind `extrude` {points [x, y] 3-64, depth}: a simple polygon (self-crossing, zero area, repeated or collinear neighbouring points refused with a clear message, so no zero-area triangle reaches the exporter) extruded along Z, centred on its bounds, flat caps, no bevel; `add_primitive` offers it (feed `feed.tools.add.extrude`); rests on the grid by its bounds (`restingHeight` case); texture box-projection works as on other shapes; boolean accepts it as target and tool (always closed) | Shields, wedges, stars, arrows | Geometry tests (vertex count, bounds, refusals); boolean test; e2e GLB / OBJ / STL export of an extruded scene, main validator 0 errors | 4.5, 11.1 | threejs-geometry | 60 | done (#126) |
| 13.4 | Geometry kind `lathe` {points [r, y] 2-64 with r >= 0, not all r = 0, segments 3-64, default 12}: the profile turned about the Y axis, which stays the object's axis (centred only along Y: odd segments make x/z bounds uneven), rests on the grid by its lowest point (`restingHeight` case); a profile is refused when any two of its segments cross or touch, except that segments sharing an end point may meet at that point (neighbours, and first and last when the last point repeats the first); no closing edge and no axis closure in this check, so an open S-vase passes; a profile with negative signed area (shoelace in (r, y) over the profile closed along the axis: last -> (0, y_last) -> (0, y_first) -> first; zero area keeps the order) is reversed so faces point outward (three's `LatheGeometry` expects an upward wall; otherwise the view, CSG volume and exported normals are inside out); repeated neighbouring points are refused as in 13.3, and the zero-area triangles `LatheGeometry` makes where r = 0 are dropped (their flat-shading normal (0,0,0) is a validator error, ACCESSOR_VECTOR3_NON_UNIT); open ends allowed (vase) and drawn `DoubleSide` like a plane, so the inside wall shows; boolean accepts it only when it is closed (both profile ends on the axis, or a ring whose last point repeats the first; a ring is watertight, review r1), otherwise refused like a plane; `add_primitive` offers it (feed `feed.tools.add.lathe`) | Vases, bottles, columns, goblets | Geometry tests (closed/open, bounds, axis on the origin with odd segments, downward and ring profiles face outward, self-crossing refused, open S-vase accepted, ring with the first point repeated at the end accepted, no zero-area triangles, refusals); boolean test; e2e export of a closed and an open lathe, main validator 0 errors | 4.5, 11.1 | threejs-geometry | 60 | done (#127) |
| 13.5 | Agent prompt (shared with builder): when to rename, duplicate in a row or a ring, extrude a profile, lathe a profile; the byte-prompt formatter prompt (`src/main/prompt/system-prompt.ts`) says `add_primitive` extrudes and lathes profiles and leaves them to the agent, as 11.4 did for textures; live check on assets that need them | Agent uses the new tools | Prompt tests; live: table (legs by duplicate), vase (lathe), shield (extrude) | 13.1-13.4 | — | 30 | done (#128) |

## 8. Key decisions
One line each; the full ADRs live in the local vault (`vault/ADR/`).
- ADR-001 — Electron + electron-vite, macOS only — the Agent SDK runs natively in Node; one user on a Mac.
- ADR-002 — Stack locked with exact versions (section 5) — changes need a new ADR and the owner's consent.
- ADR-003 — Geometry only in three.js through agent scene tools — the owner's choice; a deliberate exception
  to the general "Blender for models" lesson; quality ceiling is low-poly / blockout.
- ADR-004 — Agent SDK in the main process, login through the local Claude Code subscription — the owner's
  accepted risk against the SDK's stated policy; fallback is an API key (decided after spike 1.1).
- ADR-005 — Security model: agent tools whitelisted (scene tools, Skill, subagents), everything else denied in
  `canUseTool`; isolated renderer.
- ADR-006 — Local file storage (JSON / JSONL), no database, no accounts.
- ADR-007 — Every request goes through `byte-prompt` before the agent runs.
- ADR-008 — Merge policy: Claude merges after `npm run check` passes locally and `byte-grill-review` ends with
  `VERDICT: SATISFIED` (standing permission, 2026-12-17; changed by ADR-011, 2026-12-19).
- ADR-009 — Mockup first; UI is built and checked against the approved mockup.
- ADR-010 — Mockup B and its design tokens are the UI baseline; a new color or component only through
  `DESIGN.md` with the owner's consent.
- ADR-011 — Theater-style process: no GitHub Actions CI, `npm run check` locally before a PR, one coherent
  PR per task (issue optional), one `byte-grill-review` loop until `VERDICT: SATISFIED`; changes ADR-008.
- ADR-012 — Procedural textures in three.js only (five patterns, two colours, 64x64 px, nearest filter), box-projection
  UV in world units, patterns drawn by pure deterministic functions, embedded PNG in GLB, OBJ/STL shape only; no Blender,
  generators or image textures.
- ADR-013 — `byte-prompt` is optional: without the skill (not bundled, not public) a request goes to the agent as
  typed, with no prompt card; with it, ADR-007 holds.

## 9. Risks
| Risk | Probability | Impact | Mitigation | Task |
|---|---|---|---|---|
| Subscription login in the SDK stops working or is blocked | Med | High | Spike first; API-key fallback ready | 1.1 |
| 5-hour / weekly subscription windows are not exposed by the SDK | High | Med | Show what `rate_limit_event` gives; gap documented in the spike | 1.1, 5.5 |
| Pre-1.0 SDK breaks its API | Med | Med | Exact pin; upgrades in their own PR | 0.1 |
| Low-poly from primitives looks poor | Med | High | `render_view` self-check; tuned system prompt | 4.6, 4.10 |
| three-bvh-csg (0.0.x) produces broken meshes | Med | Med | Validity test; clear error in the feed | 4.5 |
| Exported GLB fails in engines | Low | High | Validator in tests and on every export | 1.9, 7.2 |
| Agent touches files or runs commands | Low | High | Tool whitelist; `canUseTool` denies the rest | 1.6 |
| SDK native binary fails inside the packaged app | Med | Med | Unpack it from asar; test the packaged app | 7.3 |
| `AskUserQuestion` is unavailable in subagents | High | Low | Only the main agent asks questions | 5.4 |

## 10. Security and secrets
- `.env` is never committed; `.env.example` lists every variable with a placeholder (task 0.8).
- No API keys in the project: the SDK uses the login stored by Claude Code. No CI, no hosting.
- Personal data stored: conversations, scenes, action logs and reference images, only locally in
  `~/Library/Application Support/3red/`; deleted by removing the conversation folder (UI deletion is after
  the MVP).
- The agent cannot read or write files, run commands or use the network beyond the SDK itself (ADR-005).
- Licences: private repository, no licence; dependency licences checked in task 7.4.
- Dependency vulnerabilities: Dependabot alerts; run `npm audit --audit-level=high` locally before a release
  (it ran in the CI removed on 2026-12-19).

## 11. Open questions
| Question | Decide before | Notes |
|---|---|---|
| Subscription login or API key? | End of Stage 1 | Spike 1.1 decides; ADR-004 updated |
| Delete conversations from the UI in the MVP? | Stage 3 | Done after the MVP in 12.1 |
| macOS notifications when the agent waits | After the MVP (Stage 12) | Done in 12.2 |
| OBJ / STL export | After the MVP (Stage 9) | Done in 9.1 |

## 12. Where to start
First task: **0.1 Scaffold electron-vite (React + TS)**. Create the issue, branch `feat/<issue>-scaffold`,
scaffold the app with exact versions and show the empty 3red window.
