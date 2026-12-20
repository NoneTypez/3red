# render_view (4.6) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A scene tool `render_view` that returns a 768 × 768 PNG of the model from an angle the agent picks, and shows each snapshot in the feed (preview in the row, large on click).

**Architecture:** The tool in main asks the window for a snapshot over IPC (`3red:view:render` send, `3red:view:rendered` invoke), with the current scene in the request. The window renders it with its own renderer and a separate camera in one JS task. The tool returns the image to the agent and emits a `snapshot` event keyed by the SDK's `toolUseId`. The renderer store attaches the event to the matching feed line in either order.

**Tech Stack:** Electron 45 IPC, zod 4, three 0.187, React 19 + Tailwind 4, zustand 5, i18next, Vitest 5, Playwright 1.66.

**Spec:** `docs/superpowers/specs/2026-12-20-render-view-design.md`

## Global Constraints

- Angles: `three-quarter` (default), `front`, `back`, `left`, `right`, `top`, `bottom`.
- Snapshot 768 × 768 PNG; timeout 10 s; PNG cap 4 MB of base64 (builder's call).
- Every payload crossing IPC is zod-checked on the receiving side; the reply handler runs `checkSender`.
- `render_view` is read-only: no `scene` event, scene unchanged.
- Refusal texts verbatim: "The scene is empty, so there is nothing to show." and "The 3D view could not take a snapshot. Nothing changed."
- Success text: `View from <angle>: <n> shapes.` (n counts shapes, not groups).
- UI texts (approved, EN): `feed.tools.view` view; `feed.angles.<angle>` 3/4, front, back, left, right, top, bottom; `feed.snapshot.show` Show snapshot; `feed.snapshot.close` Close snapshot; `feed.snapshot.alt` Agent's view, {{angle}}. The approved Russian texts are in the vault table (UI texts); Cyrillic only in `ru.json`.
- Agent tools stay whitelisted (ADR-005); snapshots are not saved in the conversation.
- Preview 37 × 21 px, object-fit cover, 4 px radius, 1 px `line` border; large panel 256 px wide, bottom-right of the 3D card.

## Review Focus

1. A refused `render_view` (empty scene, timeout) leaves a line without a snapshot; a later call's snapshot must not land on it. Test in Task 5.
2. Window reloaded or closed while a request waits: the tool must refuse after the timeout, not hang, and a late reply must be ignored. Test in Task 2.
3. Two windows showing the app: only one is asked (the first live app window), and a reply from any other sender frame is rejected. Test in Task 2.
4. Conversation switch while the large snapshot is open: it closes, and the new chat's feed has no stale snapshot. Test in Task 5.
5. Snapshot from a scene with only groups (no shapes) counts as empty and is refused. Test in Task 3.

---

### Task 1: Shared angles and IPC contract

**Files:**
- Create: `src/shared/view.ts`, `src/shared/view.test.ts`
- Modify: `src/shared/ipc.ts`, `src/shared/ipc.test.ts`

**Interfaces:**
- Produces: `viewAngles` (readonly tuple of the seven ids), `type ViewAngle`, `SNAPSHOT_SIZE = 768`, `angleCamera(angle): { direction: [number, number, number]; up: [number, number, number] }` (direction unit length, model centre → camera), `isSnapshotPng(base64: string): boolean` (PNG signature, IHDR width and height `SNAPSHOT_SIZE`, length ≤ `SNAPSHOT_MAX_BASE64 = 4_000_000`).
- Produces in `ipc.ts`: `IPC.viewRender = '3red:view:render'`, `IPC.viewRendered = '3red:view:rendered'`; `viewRenderRequestSchema = { requestId: uuid, angle, document: sceneDocumentSchema }`; `viewRenderReplySchema = { requestId, png: string } | { requestId, error: string(1..500) }`; tool event gains optional `angle` and optional `toolUseId: string(1..200)`; new event `{ type: 'snapshot', toolUseId, png }`; `ThreeRedApi.onRenderRequest(render: (request) => Promise<string>): () => void`.

- [ ] **Step 1: Failing tests.** `view.test.ts`: each angle's direction has length 1; `front` → `[0,0,1]`, `back` → `[0,0,-1]`, `right` → `[1,0,0]`, `left` → `[-1,0,0]`, `top` → direction `[0,1,0]` up `[0,0,-1]`, `bottom` → direction `[0,-1,0]` up `[0,0,1]`, `three-quarter` → `(6,5,8)` normalised, up `[0,1,0]` for the side angles; `isSnapshotPng` true for a built 768 × 768 PNG, false for 767 wide, non-PNG bytes, invalid base64, over-cap length. `ipc.test.ts`: request/reply/snapshot schemas accept valid and reject extra keys; tool event with `angle` outside the enum is rejected.
- [ ] **Step 2:** `npx vitest run src/shared` → FAIL (module missing).
- [ ] **Step 3:** Implement. `isSnapshotPng` decodes only the first 33 bytes (signature 8 + IHDR length/type 8 + width/height 8) with `Buffer`-free code (`atob`), since it runs in main and in tests.
- [ ] **Step 4:** `npx vitest run src/shared` → PASS.
- [ ] **Step 5:** Commit `feat(shared): view angles and render IPC contract (4.6)`.

### Task 2: Main render requests

**Files:**
- Create: `src/main/view-requests.ts`, `src/main/view-requests.test.ts`
- Modify: `src/main/ipc.ts` (+ test): register the reply channel

**Interfaces:**
- Consumes: Task 1 schemas, `isSnapshotPng`.
- Produces: `createViewRequests({ send(request): boolean, timeoutMs = 10_000, newId = randomUUID })` → `{ render(angle, document): Promise<string> /* base64 */, reply(payload: unknown): void }`. `send` returns false when no app window can take it → `render` rejects at once. `reply` zod-parses, ignores unknown/late ids, rejects on `error` replies or a PNG failing `isSnapshotPng`. `registerAgentIpc` gets an optional fourth argument `onViewRendered(payload)` and handles `IPC.viewRendered` with `checkSender` first.
- Produces in `ipc.ts`: `sendViewRequest(windows, appUrl, request): boolean` sends to the first live window showing the app page (the same `showsAppPage` check as `broadcastAgentEvent`).

- [ ] **Step 1: Failing tests:** resolves with the png of its own `requestId`; unknown id ignored; reply after timeout ignored and `render` rejected with a timeout error (fake timers); error reply rejects; wrong-size PNG rejects; `send` false rejects without waiting; `viewRendered` handler throws "Untrusted IPC sender" for a foreign frame and never calls `onViewRendered`; `sendViewRequest` skips destroyed and non-app windows and returns false when none is left.
- [ ] **Step 2:** `npx vitest run src/main/view-requests.test.ts src/main/ipc.test.ts` → FAIL.
- [ ] **Step 3:** Implement (a `Map<requestId, {resolve, reject, timer}>`).
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(main): render requests to the window with timeout (4.6)`.

### Task 3: The `render_view` tool, whitelist, feed fields, wiring

**Files:**
- Modify: `src/main/agent/scene-tools.ts` (+ test), `src/main/agent/permissions.ts` (+ test), `src/main/agent/run.ts` (+ test), `src/main/index.ts`

**Interfaces:**
- Consumes: Task 1 (`viewAngles`, angle descriptions), Task 2 `render`.
- Produces: `SceneToolsDeps.snapshot?: (angle, document) => Promise<string>`; tool `renderView` in the returned object; tool name `mcp__scene__render_view` in `SCENE_TOOL_NAMES`; `run.ts` tool events carry `toolUseId: block.id` for every tool and `angle` for `render_view` (`input.angle` if valid, else `three-quarter`).

- [ ] **Step 1: Failing tests:** success returns `[image(png, image/png), text "View from front: 2 shapes."]` and calls `snapshot('front', doc)`; default angle `three-quarter`; emits `{type:'snapshot', toolUseId, png}` when `extra._meta['claudecode/toolUseId']` is set, emits nothing and still returns the image when it is missing; empty scene and groups-only scene refused with the empty text and `snapshot` not called; `snapshot` rejecting → the could-not text, `isError`; no `scene` event in any case; whitelist has `mcp__scene__render_view`; `run.ts` maps a `render_view` tool_use without angle to `angle: 'three-quarter'` and carries `toolUseId`.
- [ ] **Step 2:** `npx vitest run src/main/agent` → FAIL.
- [ ] **Step 3:** Implement. Tool description states the angle conventions (front = +Z side, right = +X, top looks down with −Z up, three-quarter = default view from front right above) and that it returns a picture of the whole model. In `index.ts` build `createViewRequests` once, pass `snapshot: (angle, doc) => views.render(angle, doc)` to `createSceneTools`, and `views.reply` to `registerAgentIpc`. `snapshot` emission failure is logged, not returned.
- [ ] **Step 4:** `npx vitest run src/main` → PASS.
- [ ] **Step 5:** Commit `feat(scene): render_view tool returns a snapshot to the agent (4.6)`.

### Task 4: Window renders snapshots

**Files:**
- Modify: `src/preload/api.ts` (+ test), `src/renderer/src/scene/view.ts`, `src/renderer/src/scene/SceneView.tsx`, `src/renderer/src/panel/RightPanel.tsx`

**Interfaces:**
- Consumes: Task 1 `angleCamera`, `SNAPSHOT_SIZE`, request/reply schemas.
- Produces: preload `onRenderRequest(render)`: on `IPC.viewRender` parses the request, awaits `render`, invokes `IPC.viewRendered` with `{requestId, png}` or `{requestId, error}` (message cut to 500); invalid requests are dropped. `SceneView.snapshot(angle): string` (base64, no data-URL prefix). `SceneView` component prop `onRenderRequest?: ThreeRedApi['onRenderRequest']`; on a request it calls `view.setDocument(request.document)` then `view.snapshot(request.angle)`. `RightPanel` passes `window.threeRed.onRenderRequest`; `PanelView` forwards an optional prop.

- [ ] **Step 1: Failing tests** (`api.test.ts`): a valid request calls `render` and invokes `viewRendered` with the png; a throwing `render` invokes with `error`; an invalid request calls neither; unsubscribe removes the listener.
- [ ] **Step 2:** `npx vitest run src/preload` → FAIL.
- [ ] **Step 3:** Implement. `snapshot` per the spec technique: shapes' bounding sphere (empty → throw), camera fov 50 aspect 1 at `centre + direction × frameDistance(radius, 50, 1)`, `up` from `angleCamera`, fog from `fogRange`; save and restore pixel ratio, drawing-buffer size, fog near/far; render the owner's view again before returning. Framing state and controls untouched.
- [ ] **Step 4:** `npx vitest run src/preload && npm run typecheck` → PASS (WebGL output is checked in Task 6 e2e).
- [ ] **Step 5:** Commit `feat(scene): window renders a snapshot from a chosen angle (4.6)`.

### Task 5: Feed shows snapshots

**Files:**
- Modify: `src/renderer/src/agent/store.ts` (+ test), `src/renderer/src/panel/feed.ts` (+ test), `src/renderer/src/panel/RightPanel.tsx` (+ test), `src/renderer/src/i18n/en.json`, `ru.json`, `design/ui-texts.md`

**Interfaces:**
- Consumes: Task 1 event shapes.
- Produces: `FeedLine` gains `toolUseId?`, `angle?: ViewAngle`, `snapshot?: string` (data URL `data:image/png;base64,…`). Store keeps a private `pending: Map<toolUseId, dataUrl>`, cleared at run end and on `conversation`. `FeedRow` tool rows gain `angle?` and `snapshot?`; `sceneTools.mcp__scene__render_view = { key: 'view' }`. `PanelView` holds `openSnapshotLineId: number | null`.

- [ ] **Step 1: Failing tests.** Store: tool then snapshot → attached; snapshot then tool → attached; a refused call's line (no snapshot) keeps none while the next call's line gets its own; pending dropped when status leaves `running`; snapshot with unknown id after run end ignored. Feed: render_view row has `action: 'view'`, `angle`, `snapshot`. Panel (Testing Library): row with a snapshot is a button named "Show snapshot" with a 37 × 21 preview `img`; click opens the large panel with alt "Agent's view, front"; second click, Esc, the close button "Close snapshot" each close it; a new `conversationId` closes it; i18n test: every new key exists in `en.json` and `ru.json`.
- [ ] **Step 2:** `npx vitest run src/renderer` → FAIL.
- [ ] **Step 3:** Implement. Row text `view <b>{angle}</b>` through `feed.tools.view` + `feed.angles.<angle>`. Large panel: `absolute bottom-3 right-3 w-64`, card surface, hairline border, image square, close button top-right; it sits inside the 3D card and does not block orbiting outside its box. Add the keys to `design/ui-texts.md`.
- [ ] **Step 4:** `npx vitest run src/renderer` → PASS; `npm run check` → exit 0.
- [ ] **Step 5:** Commit `feat(feed): snapshot preview and large view in the feed (4.6)`.

### Task 6: End to end, live run, docs

**Files:**
- Create: `e2e/snapshot.e2e.ts`
- Modify: `ROADMAP.md` (4.6 → `done (#<PR>)`, next task → `in progress`)

- [ ] **Step 1:** e2e on the built app (hidden window, empty scene): from main (`electronApp.evaluate`) send a render request with a one-box document; the reply is a 768 × 768 PNG (`isSnapshotPng`) that is not one flat colour (this proves the window applied the request's document before rendering, since its own scene is empty); then emit a tool + snapshot event pair and check the row preview, click opens the large panel, Esc closes it.
- [ ] **Step 2:** `npm run e2e` (outside the sandbox) → all pass.
- [ ] **Step 3:** Live run (`npm run build`, Electron with `--remote-debugging-port=9333`): prompt "add a red box and a blue sphere on top, then look at it from the front and tell me what you see". The agent calls `render_view` and describes the colours and the layout correctly; screenshot the feed row and the large snapshot; the visible view did not change while the snapshot was taken.
- [ ] **Step 4:** Commit `test(e2e): render_view snapshot path (4.6)` and the ROADMAP status in the same PR; PR → `byte-grill-review` → merge on `VERDICT: SATISFIED`.
