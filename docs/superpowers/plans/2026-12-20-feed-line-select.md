# Feed line selects its object in 3D (4.8) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Clicking a feed row whose tool names an object selects that object in the 3D view with an indigo edge outline.

**Architecture:** The renderer only. `PanelView` keeps the selected feed row id; `objectOfRow` resolves a row to a scene object id through the existing `findObjectByName`. `SceneView` gets the selected object id as a prop and calls `view.select(id)`. `scene/outline.ts` draws `EdgesGeometry` lines as children of the selected meshes; the view clears and redraws them around every document change and hides them in `render_view` snapshots.

**Tech Stack:** React 19, three 0.187, Tailwind 4, i18next, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-20-feed-line-select-design.md`

## Global Constraints
- Indigo only for the selected object's outline (The Live Indigo Rule); the outline colour is `colors.indigo` `#7c8cf8` from DESIGN.md.
- Selected row: `bg-surface-raised text-text`; the current row keeps `bg-indigo/12` and wins over selected.
- Texts (owner-approved; the RU wording was given by the owner in the session and goes to `ru.json` and the vault UI texts table): `feed.select` EN "Select in scene"; `feed.deselect` EN "Clear selection". Used as the `title` of the row button; its accessible name stays the row text (time, action, object), with `aria-pressed` for the state.
- No IPC, main or persistence change. No new dependency.
- Code comments and docs in English; Cyrillic only in `src/renderer/src/i18n/ru.json`.

## Review Focus
- A scene with two objects of the same name (saved before 4.2): `findObjectByName` throws; the row must be plain, not crash the panel. Test in Task 1.
- The selected object is removed by the agent while selected: outline lines must not travel into the fading-out `leaving` group, and the selection clears. Test in Task 2 (lines cleared before apply) and Task 5 (selection clears).
- A selected group: every mesh inside it, nested groups included, is outlined. Test in Task 2.
- Conversation switch while selected: selection cleared (same effect as the snapshot close; not e2e-tested, said in the PR).
- Esc with a large snapshot open closes the snapshot only; the next Esc clears the selection. Test in Task 5.

---

### Task 1: `objectOfRow` — row to scene object

**Files:**
- Modify: `src/renderer/src/panel/feed.ts`
- Test: `src/renderer/src/panel/feed.test.ts`

**Interfaces:**
- Produces: `export function objectOfRow(doc: SceneDocument, row: FeedRow): string | null` — the id of the object the row names, or null.

- [ ] **Step 1: Failing tests** in `feed.test.ts`, `describe('objectOfRow')`:
  - `it('finds the object a tool row names, ignoring case and outer spaces')`: doc with `{id:'a', name:'Crate'}`, row `target: ' crate '` → `'a'`.
  - `it('gives null when the object is gone, the row names none, or the row is render_view')`: target `'Barrel'` → null; no target → null; row with `angle: 'front'` → null; a `stopped` row → null.
  - `it('gives null when several objects share the name')`: two objects named `Crate` → null (no throw).
- [ ] **Step 2:** `npx vitest run src/renderer/src/panel/feed.test.ts` → FAIL (`objectOfRow` not exported).
- [ ] **Step 3:** Implement with `findObjectByName` from `src/shared/scene.ts`, catching its `SceneActionError` as null.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(panel): resolve a feed row to its scene object (4.8)`.

### Task 2: `scene/outline.ts` — edge outline

**Files:**
- Create: `src/renderer/src/scene/outline.ts`
- Test: `src/renderer/src/scene/outline.test.ts`

**Interfaces:**
- Produces: `export function setOutline(root: Object3D, id: string | null): void` — removes and disposes every outline line under `root`, then, when a node with `userData.sceneId === id` exists, adds one `LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(new EdgesGeometry(mesh.geometry)), new LineMaterial({ color: '#7c8cf8', linewidth: 3, worldUnits: false }))` (3 CSS px; `LineSegments2` sets the material resolution from the renderer viewport before each draw) as a child of every mesh in its subtree (the node itself when it is a mesh). Outline lines carry `userData.outline = true` and no `sceneId`; `isSceneMesh` excludes them, so sync, dispose and the animator never treat them as shapes.
- Produces: `export const outlineColor = '#7c8cf8'`, guarded against DESIGN.md `indigo` in `tokens.test.ts` like the other scene colours.

- [ ] **Step 1: Failing tests** in `outline.test.ts` (build the tree with `syncScene(new Group(), doc)`):
  - `it('outlines a selected mesh with indigo edge lines')`: one `LineSegments2` child under mesh `a`, material colour `#7c8cf8`, `linewidth` 3.
  - `it('outlines every shape inside a selected group, nested groups included')`.
  - `it('moves the outline on a new selection and clears it with null, freeing the lines')`: spy on the old line's `geometry.dispose`/`material.dispose`; after `setOutline(root, null)` no line is left.
  - `it('draws nothing for an id not in the tree')`.
  - `it('leaves the scene nodes to syncScene')`: after outlining, `syncScene(root, docWithoutA)` removes mesh `a` and its lines go with it from `root` — and `setOutline(root, null)` called before the sync (as the view does) leaves no line attached anywhere.
- [ ] **Step 2:** `npx vitest run src/renderer/src/scene/outline.test.ts` → FAIL.
- [ ] **Step 3:** Implement; add the `outlineColor` check to `tokens.test.ts`.
- [ ] **Step 4:** `npx vitest run src/renderer/src/scene` → PASS.
- [ ] **Step 5:** Commit `feat(scene): indigo edge outline of the selected object (4.8)`.

### Task 3: view and SceneView wiring

**Files:**
- Modify: `src/renderer/src/scene/view.ts`, `src/renderer/src/scene/SceneView.tsx`

**Interfaces:**
- Consumes: `setOutline` (Task 2).
- Produces: `SceneView` interface gains `select(id: string | null): void`; React `SceneView` gains prop `selected?: string | null` (default null) and puts `data-selected={selected ?? undefined}` on the canvas for e2e.

- [ ] **Step 1:** In `createSceneView`: keep `let selected: string | null = null`. `select(id)`: store and `setOutline(objects, id)`. `setDocument`: `setOutline(objects, null)` before `animator.apply`, `setOutline(objects, selected)` after it (lines never ride into `leaving`; geometry rebuilt by boolean gets fresh edges). `snapshotSettled`: `setOutline(objects, null)` before render and `setOutline(objects, selected)` in its `finally`. `dispose`: `setOutline(objects, null)` before `syncScene(objects, emptyScene)`.
- [ ] **Step 2:** In React `SceneView`: an effect on `[selected]` calling `viewRef.current?.select(selected)`, declared after the document effect.
- [ ] **Step 3:** `npm run typecheck && npx vitest run src/renderer/src/scene` → exit 0. (WebGL is not available in Vitest; the view is checked by e2e in Task 5.)
- [ ] **Step 4:** Commit `feat(scene): select an object in the 3D view (4.8)`.

### Task 4: clickable feed rows, texts, DESIGN.md

**Files:**
- Modify: `src/renderer/src/panel/RightPanel.tsx`, `src/renderer/src/i18n/en.json`, `src/renderer/src/i18n/ru.json`, `design/ui-texts.md`, `DESIGN.md`, `.impeccable/design.json` (feed-row selected sample, if the sidecar has feed-row variants)
- Test: `src/renderer/src/panel/RightPanel.test.tsx`

**Interfaces:**
- Consumes: `objectOfRow` (Task 1), `SceneView` prop `selected` (Task 3).

Behaviour in `PanelView`:
- State `selectedRow: number | null`; `selectedObject = selectedRow row ? objectOfRow(scene, row) : null` (memo on scene, rows, selectedRow).
- An effect clears `selectedRow` when `selectedObject` is null (object removed) and on `conversationId` change.
- Esc: when a snapshot is open, close it (as now); else clear the selection. One keydown listener while either is set.
- `FeedRowView` gets `selected: boolean` and `onSelect(id)`. A tool row with `objectOfRow(scene, row) !== null` wraps `ToolRowContent` in `<button type="button" aria-pressed={selected} title={t(selected ? 'feed.deselect' : 'feed.select')} onClick={() => onSelect(row.id)} className="flex min-w-0 flex-1 items-center gap-row-gap self-stretch text-left">`; clicking the selected row clears. render_view rows never name an object, so the select and snapshot buttons never share a row.
- Row class order: current → `bg-indigo/12 text-text`; else selected or last → `bg-surface-raised text-text`; else muted.

- [ ] **Step 1: Failing test** in `RightPanel.test.tsx` (static markup via `renderToStaticMarkup`, as the file does; clicks, Esc and effects are covered by e2e in Task 5):
  - `it('offers Select in scene on rows whose object is in the scene, and none on others (4.8)')`: scene with `box('Crate')`; lines for add_primitive `Crate`, remove_object `Barrel`, list_objects → exactly one `<button` with `title="Select in scene"` and `aria-pressed="false"`, inside the Crate row.
- [ ] **Step 2:** `npx vitest run src/renderer/src/panel` → FAIL.
- [ ] **Step 3:** Implement; add the two keys to `en.json`/`ru.json` under `feed`; rows for them in `design/ui-texts.md` ("Feed row button; approved in 4.8"); DESIGN.md Feed row: "Selected row (its object outlined in 3D): surface raised, text colour; the current row's indigo tint wins."
- [ ] **Step 4:** `npm run check` → exit 0.
- [ ] **Step 5:** Commit `feat(panel): click a feed row to select its object (4.8)`.

### Task 5: e2e "click → selection", ROADMAP

**Files:**
- Create: `e2e/feed-select.e2e.ts`
- Modify: `e2e/live-visualization.e2e.ts` and `e2e/app.ts` (move `snapshotAfter` to `app.ts` as an export, unchanged), `ROADMAP.md`

- [ ] **Step 1:** Test `'clicking a feed row outlines its object, and snapshots never show the outline'`: send `status running`, `tool add_primitive target 'Crate'`, `scene {objects:[box]}`, `status done`; wait 600 ms; take canvas screenshot `before` and `snapshotAfter(app, [])` → `plain`. Click the button titled "Select in scene" (English UI, as the other e2e). Expect canvas `data-selected="box"`, the button now titled "Clear selection", its accessible name still the row text with "Crate", with `aria-pressed="true"`, its row with class `bg-surface-raised`, canvas screenshot differs from `before`, and `snapshotAfter(app, [])` equals `plain`. Click again → `data-selected` gone.
- [ ] **Step 1b:** Test `'Esc closes an open snapshot first, then clears the selection'`: a scene with Crate plus a render_view row with a snapshot (`tool` with `toolUseId` + `snapshot` event, as `snapshot.e2e.ts` does); select Crate, open the snapshot; Escape → snapshot closed, `data-selected="box"` stays; Escape → `data-selected` gone.
- [ ] **Step 1c:** Test `'removing the selected object clears the selection'`: select Crate, send a `scene` event without it → `data-selected` gone, no "Clear selection" button.
- Conversation switch clearing uses the same effect pattern as the snapshot (4.6) and is not e2e-tested; say so in the PR.
- [ ] **Step 2:** `npm run e2e` outside the sandbox → all pass (11 + 3).
- [ ] **Step 3:** ROADMAP 4.8 status `done (#<PR>)` and 4.9 `in progress` (set the PR number once the PR exists).
- [ ] **Step 4:** Commit `test(e2e): feed row click selects the object (4.8)`.
- [ ] **Step 5:** Live check in the running app (CLAUDE.md recipe, CDP): a real agent run, click a row, screenshot of the outline, RU UI label.
