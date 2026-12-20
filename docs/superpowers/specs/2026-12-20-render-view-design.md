# 4.6 `render_view` — design

Status: approved by the owner 2026-12-20; built in PR #84.

## Intent

The agent builds a model blind: it only knows numbers. `render_view` gives it a picture of what it built,
so it can check shape and proportions itself. Task 4.10 (system prompt: "self-check with `render_view`")
and 8.2 (compare the snapshot with a reference) build on it. ROADMAP 4.6 verify: "tool returns an image;
the feed shows the snapshot".

## Goals

- An agent tool `render_view` that returns a PNG of the scene, seen from an angle the agent picks, with the
  model framed in the picture.
- The owner sees every snapshot in the feed and can open it large.

## Non-goals

- Comparing with a reference (8.2), a system prompt that uses the tool (4.10).
- Several angles in one call; free angles in numbers.
- Saving snapshots with the conversation (feed lines are not saved today; the action log is 4.9).
- A "refused" mark on feed rows (separate task, owner 2026-12-20).

## Anti-goals

- The owner's camera moves or the 3D view flickers when the agent takes a snapshot.
- The snapshot looks different from the 3D view (other colours, lights or background).
- The agent gets any new power beyond seeing the scene (ADR-005).

## Owner's decisions (2026-12-20)

1. **What the agent sees:** a separate frame with its own camera, model framed, angle chosen by the agent.
   The owner's view does not move.
2. **Angles:** `three-quarter` (default), `front`, `back`, `left`, `right`, `top`, `bottom`.
3. **Size:** 768 × 768 px (about 790 input tokens per snapshot).
4. **Feed:** option A — the usual 27 px row with a small preview on the right; a click opens the snapshot
   large in the corner of the 3D card.
5. **Feed text:** EN `view <b>3/4</b>`; angle names front, back, left, right, top, bottom, 3/4. The Russian
   texts are agreed too and live in the vault table (UI texts) and later in `ru.json`.
6. **Closing the large snapshot:** a close button, Esc, or a second click on the row; it also goes away when
   the conversation changes.

## Approaches

1. **Render in the window, on request from main (chosen).** The scene exists only in the renderer (WebGL).
   Main sends a render request, the window renders an off-screen 768 × 768 frame with its own camera and
   answers with the PNG. Costs a new request/response path main → window → main.
2. Copy the visible canvas (`toDataURL`). Simplest, but the agent cannot pick the angle and sees whatever
   the owner turned the camera to. Ruled out by decision 1.
3. Render in main with headless GL in Node. A new native dependency and a second copy of the scene code
   path in main. Ruled out: heavier and against the stack (ADR-003 keeps three.js in this app's renderer).

## Design

### Tool (main, `src/main/agent/scene-tools.ts`)

- `render_view({ angle?: 'three-quarter' | 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom' })`,
  default `three-quarter`. Added to `SCENE_TOOL_NAMES` (`src/main/agent/permissions.ts`).
- Read-only: it does not change the scene and emits no `scene` event.
- Result on success: `content: [{ type: 'image', data: <base64 PNG>, mimeType: 'image/png' },
  { type: 'text', text: 'View from <angle>: <n> shapes.' }]`.
- Refusals (via `failure`, scene unchanged):
  - empty scene: "The scene is empty, so there is nothing to show." (no request is sent);
  - the window does not answer in time or answers with an error: "The 3D view could not take a snapshot.
    Nothing changed." (details go to `console.error`, not to the agent).
- The tool gets the snapshot through an injected dependency `snapshot(angle): Promise<string>` in
  `createSceneTools` deps, so unit tests run without Electron.

### Angles (shared, pure)

- A pure function maps an angle to a camera direction (unit vector from the model's centre towards the
  camera) and an up vector, in the scene's world space (Y up; the default camera looks from +X+Y+Z):
  - `front` from +Z, `back` from −Z, `right` from +X, `left` from −X;
  - `top` from +Y with up = −Z, `bottom` from −Y with up = +Z;
  - `three-quarter`: the direction of the app's default camera position (6, 5, 8), normalised.
- The tool description states these conventions so the agent knows which side is "front".

### Request path (IPC)

- New channels in `src/shared/ipc.ts`:
  - main → renderer (send): `3red:view:render` `{ requestId, angle, document }`, where `document` is main's
    current `SceneDocument`. The window applies it to the scene view (`setDocument`) right before it
    renders, so the snapshot never lags behind the last change (the normal path, store → effect →
    `setDocument`, can still be one step behind when the request arrives);
  - renderer → main (invoke): `3red:view:rendered` `{ requestId, png } | { requestId, error }`.
- Main keeps a map of pending requests; the reply handler runs `checkSender` (1.7b-1) and zod-parses the
  payload. Unknown or late `requestId`s are ignored. Timeout: 10 s (builder's call, see below).
- The request goes to the window that shows the app page (the same target as `broadcastAgentEvent`).
  With no such window the tool refuses as above.
- The reply's PNG is checked: base64, starts with the PNG signature, width and height 768 from the IHDR
  chunk, size cap (builder's call, a few MB).

### Rendering (renderer, `src/renderer/src/scene/`)

- The scene view exposes `snapshot(angle): Promise<string>` (base64 PNG).
- It renders the same `Scene` (objects, lights, environment, grid, background `#17181a`) with a separate
  `PerspectiveCamera` (same fov 50, aspect 1), placed along the angle's direction at the distance from
  `frameDistance` for the bounding sphere of the shapes, fog range from the same `fogRange`.
- The owner's camera, controls and canvas size stay untouched; the visible view must not flicker.
- Colours must match the 3D view (sRGB output, same tone mapping).
- Technique (builder, 2026-12-20): the same renderer, in one JS task: pixel ratio 1 and drawing buffer
  768 × 768 (`setSize(..., false)`, CSS size untouched), render with the snapshot camera, read
  `canvas.toDataURL('image/png')`, restore size and pixel ratio, render the owner's view again. The page is
  composited only after the task, so nothing flickers; the drawing buffer is read before it is cleared, so
  `preserveDrawingBuffer` is not needed. Same context means the same PMREM environment, output colour space
  and tone mapping. Not chosen: a render target (three.js skips output colour conversion there) and a
  second renderer (the PMREM environment lives in the first GL context).

### Feed (renderer)

- The tool event for `render_view` carries a new optional field `angle` (the input's angle, or
  `three-quarter` when left out; set in `src/main/agent/run.ts`), so the row reads `view <b>3/4</b>` as
  soon as the call starts. A separate field, not `target`, because the row translates it.
- The tool event carries the call's `toolUseId` (the `tool_use` block id). When the snapshot is ready, the
  tool emits a new agent event `{ type: 'snapshot', toolUseId, png }` before it returns. The handler reads
  the id from `extra._meta['claudecode/toolUseId']` (seen live on the pinned SDK, 2026-12-20: equal to the
  `tool_use` block id). Without that id the tool still returns the image to the agent but emits no
  snapshot event (logged with `console.error`).
- Order is not guaranteed: the `tool` event comes from the SDK stream (`run.ts`), the `snapshot` event from
  the tool handler. The store matches them by `toolUseId`: a snapshot whose line is not there yet waits in
  a pending map and is attached when the line arrives. Pending snapshots are dropped when the run ends or
  the feed is cleared. Tests cover both orders, and a refused call (a line without a snapshot) never takes
  a later call's snapshot.
- Row: the usual 27 px row, plus a preview 37 × 21 px (object-fit cover, 4 px radius, 1 px `line` border)
  pushed to the right, as in the approved mockup A. Rows with a snapshot are buttons.
- Large snapshot: a panel in the bottom-right corner of the 3D card, 256 px wide (builder's call), with a
  close button. Esc, the close button, a second click on the same row, or a conversation switch close it;
  a click on another snapshot row swaps the picture.
- Snapshots live in the renderer store only (data URLs), cleared with the feed.

### Texts (EN) — approved by the owner 2026-12-20, Russian in the vault table

| Key | EN | Status |
|---|---|---|
| `feed.tools.view` | view | approved |
| `feed.angles.*` | 3/4, front, back, left, right, top, bottom | approved |
| snapshot row accessible name | Show snapshot | approved |
| close button label | Close snapshot | approved |
| image alt | Agent's view, {angle} | approved |

All go to `en.json` / `ru.json` and `design/ui-texts.md`, and the vault UI-texts table.

## Tests

- Unit (Vitest):
  - angle → direction/up mapping, all seven angles;
  - tool: success returns an image block plus text; empty scene refused without a request; snapshot error
    and timeout refused; scene unchanged and no `scene` event; `snapshot` event emitted;
  - whitelist contains `mcp__scene__render_view`;
  - IPC: schemas (the request carries the document), the window applies the document before rendering,
    the reply handler rejects a foreign sender, ignores unknown ids, checks the PNG header;
  - store: the snapshot attaches to the right line, for both orders (`tool` first, `snapshot` first);
    a pending snapshot is dropped at run end; feed rows carry the preview; i18n keys exist in both
    locales.
- e2e (Playwright, built app): a render request to the hidden window returns a 768 × 768 PNG; a feed row
  with a preview opens and closes the large snapshot (click, Esc).
- Live run with the real agent: the agent calls `render_view` and describes what it sees correctly
  (proves the CLI passes the image to the model); screenshot of the feed and the large snapshot.

## Left to the builder

- Off-screen rendering technique (within the rules above).
- Timeout (10 s proposed), PNG size cap, large-panel size (256 px proposed).
- File layout for the new renderer and IPC code.

## Order of work (owner, 2026-12-20)

Spike first: a minimal `render_view` that returns a fixed PNG, run live with the real agent. Only if the
agent sees and describes the picture does the rest (IPC, rendering, feed) get built. If it does not, stop
and ask the owner.

Spike result (2026-12-20): passed. A standalone script on the pinned SDK (same isolation options as
`agentOptions`) gave an in-process MCP tool returning a 128 × 128 PNG (red left half, blue right half,
yellow square top-left). The agent called the tool once and described all three correctly. The CLI passes
image blocks from in-process MCP tools to the model, so the full design gets built.
