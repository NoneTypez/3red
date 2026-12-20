# Live visualization (4.7) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Scene changes made by the agent animate in the 3D view: added meshes fade in glowing indigo,
removed ones fade out, transforms, material values and camera framing glide; durations come from DESIGN.md
tokens.

**Architecture:** A pure `diffScene` compares the previous and next `SceneDocument` by content. An animator
(three.js objects only, no renderer, driven by a clock) captures what is on screen, lets `syncScene` set the
final values, then tweens from the captured values; removed meshes move to a `leaving` group outside the
framed model and fade there. The panel passes the current feed step id to the 3D view: a non-null step means
"a run is live, animate and glow"; a step change fades the glow.

**Tech Stack:** three 0.187.0, React 19, Vitest 5 (node env, three objects without WebGL), Playwright e2e.

**Spec:** `docs/superpowers/specs/2026-12-20-live-visualization-design.md`

## Global Constraints

- No new dependency; three.js only (stack locked by ADR).
- Durations: `scene-enter` 250ms, `scene-exit` 200ms, `scene-move` 250ms, `scene-glow` 150ms; easing
  ease-out cubic (`1 - (1 - t)^3`). Owner-approved 2026-12-20.
- Glow colour = DESIGN.md `indigo` (#7c8cf8) as emissive; strength tuned live (start at 0.35).
- No animation and no glow on: first document, conversation switch (`viewKey` change), updates while no run
  is live. `prefers-reduced-motion: reduce` → every duration 0; glow switches on/off without a fade.
- `render_view` snapshots show the final state: target values, opaque, no glow, no leaving meshes.
- No change to main, IPC, conversation files or GLB export.
- GitHub-bound text English; Conventional Commits; commits end with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; never `git add -A`.

## Review Focus

1. Conversation switch mid-animation: leaving meshes of the old scene are disposed at once and the new
   scene's meshes do not fade in → animator test "an instant apply finishes everything".
2. The render request applies main's document, then the store delivers an equal document (new reference):
   nothing restarts, the glow set is unchanged → diff test "equal content" + animator test "an equal document
   starts nothing".
3. A mesh removed while it is still fading in fades out from its current opacity, not from 1 → animator test.
4. The window is hidden and frames stop (rAF throttled): on the next tick every tween is complete and every
   leaving mesh disposed; `dispose()` frees leaving meshes too → animator tests.
5. The owner grabs the camera mid-glide: the glide stops and never pulls the camera back → `cameraGlide`
   unit test "cancel" + live check.

---

### Task 1: Motion tokens

**Files:**
- Modify: `DESIGN.md` (front matter + one narrative line under Components → after the Icons paragraph)
- Create: `src/renderer/src/scene/motion.ts`
- Test: `src/renderer/src/styles/tokens.test.ts`, `src/renderer/src/scene/motion.test.ts`

**Interfaces:**
- Produces: `sceneMotion: { enter: 250, exit: 200, move: 250, glow: 150 }` (ms, `as const`);
  `sceneGlow: { color: '#7c8cf8', strength: number }`; `easeOut(t: number): number` (clamps t to [0,1]);
  `tweenProgress(now: number, start: number, duration: number): number` (eased, 1 when duration ≤ 0).

- [ ] **Step 1: Failing tests.** In `tokens.test.ts` add `describe('3D motion')`:
  `it('durations are the DESIGN.md motion tokens')` — `section('motion')` values with quotes and `ms`
  stripped, as numbers, equal `{ enter: sceneMotion.enter, exit: …, move: …, glow: … }` keyed
  `scene-enter/scene-exit/scene-move/scene-glow`; and the section has exactly those four keys.
  `it('the glow is the indigo token')` — `sceneGlow.color === unquote(section('colors').indigo)`.
  In `motion.test.ts`: `easeOut(0) === 0`, `easeOut(1) === 1`, `easeOut(0.5) === 0.875`, `easeOut(-1) === 0`,
  `easeOut(2) === 1`; `tweenProgress(100, 0, 0) === 1`; `tweenProgress(125, 0, 250) === 0.875`.
- [ ] **Step 2: Run** `npx vitest run src/renderer/src/styles src/renderer/src/scene/motion.test.ts` —
  Expected: FAIL (no `motion` section, no module).
- [ ] **Step 3: Implement.** DESIGN.md front matter, after `spacing:`:
  ```yaml
  motion:
    scene-enter: "250ms"
    scene-exit: "200ms"
    scene-move: "250ms"
    scene-glow: "150ms"
  ```
  Narrative line after the Icons paragraph: "**3D motion.** Scene changes made during a run animate with
  ease-out: added shapes fade in over scene-enter, removed ones fade out over scene-exit, transforms, material
  values and camera framing glide over scene-move. The shapes the current step changed glow indigo (the live
  mark, not chrome) and the glow fades over scene-glow. With reduced motion everything applies at once."
  `motion.ts` with the Produces above.
- [ ] **Step 4: Run** the same command — Expected: PASS. Then `npm run check` — exit 0 (the impeccable
  sidecar and Biome must accept the new section).
- [ ] **Step 5: Commit** `feat(design): 3D motion tokens (4.7)` with `DESIGN.md`, `motion.ts`,
  `motion.test.ts`, `tokens.test.ts`.

### Task 2: Scene diff

**Files:**
- Create: `src/renderer/src/scene/diff.ts`, `src/renderer/src/scene/diff.test.ts`

**Interfaces:**
- Consumes: `SceneDocument`, `isGroup`, `materialOf`, `geometryKey` (existing).
- Produces:
  ```ts
  interface SceneDiff {
    added: Set<string>      // ids not in prev
    removed: Set<string>    // ids not in next
    moved: Set<string>      // same parent, position/rotation/scale differ
    reparented: Set<string> // parent differs (no glide, still glows)
    restyled: Set<string>   // mesh material values differ (color, roughness, metalness, flatShading)
    reshaped: Set<string>   // mesh geometryKey differs
    empty: boolean          // nothing above (a rename alone is empty)
  }
  diffScene(prev: SceneDocument | null, next: SceneDocument): SceneDiff
  glowTargets(diff: SceneDiff, next: SceneDocument): Set<string>  // mesh ids only
  ```
  `prev === null` → everything in `next` is `added`.

- [ ] **Step 1: Failing tests** (`diff.test.ts`, build documents with small `box`/`group` helpers like
  `sync.test.ts`): equal content with new array/object references → `empty: true`; add → `added`;
  remove → `removed`; position change → `moved`; parent change → `reparented` and not `moved`; colour
  change → `restyled`; size change → `reshaped`; name-only change → `empty: true`; `glowTargets`: an added
  group with two child meshes → both mesh ids, not the group id; a `moved` group → its descendant meshes;
  `reparented`/`restyled`/`reshaped` meshes → themselves; removed ids never included.
- [ ] **Step 2: Run** `npx vitest run src/renderer/src/scene/diff.test.ts` — Expected: FAIL (no module).
- [ ] **Step 3: Implement** `diff.ts`. Compare numbers exactly (the documents come from the same source).
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(scene): diff two scene documents by content (4.7)`.

### Task 3: Animator and leaving meshes

**Files:**
- Modify: `src/renderer/src/scene/sync.ts`, `src/renderer/src/scene/sync.test.ts`
- Create: `src/renderer/src/scene/animator.ts`, `src/renderer/src/scene/animator.test.ts`

**Interfaces:**
- Consumes: Task 1 `sceneMotion`, `sceneGlow`, `tweenProgress`; Task 2 `diffScene`, `glowTargets`.
- `syncScene(root: Group, doc: SceneDocument, onRemoved?: (mesh: SceneMesh, world: Matrix4) => void): void`
  — when `onRemoved` is given, each removed mesh is passed with its world matrix captured before anything is
  detached, and is not disposed (the callback owns it). Without it, behaviour is unchanged.
- Produces:
  ```ts
  interface Animator {
    /** Make `objects` match `doc`. live=false: at once, tweens finished, leaving disposed, glow off. */
    apply(doc: SceneDocument, live: boolean, now: number): void
    /** The current step ended or changed: the glow fades out over scene-glow. */
    endGlow(now: number): void
    /** Advance every tween; dispose leaving meshes whose fade ended. */
    tick(now: number): void
    /** Run fn with every node at its final values, opaque, no glow, leaving hidden; restore after. */
    settled<T>(fn: () => T): T
    dispose(): void
  }
  createAnimator(objects: Group, leaving: Group, options?: { reducedMotion?: () => boolean }): Animator
  ```
  Rotation glides by quaternion slerp; at the end the node's Euler is set to the document's exact numbers.
  Colour glides in linear space. A fading material is `transparent: true` during the fade and back to
  opaque after (with `needsUpdate` when the flag flips). Glow = `emissive` set to `sceneGlow.color`,
  `emissiveIntensity` tweened 0 → `sceneGlow.strength` over `scene-glow`.

- [ ] **Step 1: Failing tests.** `sync.test.ts`: "hands removed meshes to onRemoved with their world matrix
  and does not dispose them" (child of a moved group: world matrix includes the parent). `animator.test.ts`
  (clock is a number passed in):
  - first `apply(doc, true, 0)` from nothing while live → meshes added, opacity 0 at t=0, 0.875 at t=125,
    1 and `transparent === false` at t=250;
  - `apply(doc, false, 0)` → all at once, opacity 1, emissiveIntensity 0;
  - move: x 0→4 live at t=0, at t=125 x ≈ 3.5, at t=250 x === 4 and rotation numbers equal the document's;
  - retarget: at t=125 apply x=0 → glide starts at the on-screen 3.5, x at t=125 still 3.5;
  - reparent only → new local values at once, no glide, glows;
  - colour glides; flatShading flips at once;
  - remove → mesh in `leaving`, not in `objects`, opacity 1→0 over 200ms, disposed (geometry `dispose`
    spied) and detached at t=200;
  - remove while fading in (t=100, opacity ≈ 0.784) → fades out from that opacity;
  - glow: added/changed meshes reach strength at t=150; `endGlow(1000)` → 0 at t=1150; a later live apply
    glows only the new targets;
  - an equal document (new references) during a fade starts nothing new and keeps the glow set;
  - an instant apply mid-fade disposes leaving meshes and finishes tweens (Review Focus 1);
  - `tick(1e9)` after a pause → everything final, leaving disposed (Review Focus 4);
  - `dispose()` frees leaving meshes;
  - reduced motion → final at once, glow on without fade, `endGlow` off at once;
  - `settled(fn)`: inside fn values are final, opacity 1, emissiveIntensity 0, `leaving.visible === false`;
    after it the in-flight values are back.
- [ ] **Step 2: Run** `npx vitest run src/renderer/src/scene` — Expected: FAIL.
- [ ] **Step 3: Implement** `onRemoved` in `syncScene` and `animator.ts`. `apply(live=true)`: capture
  on-screen values of existing nodes → `diffScene(prev, doc)` → `syncScene(objects, doc, onRemoved)` →
  tweens from captured to final for `moved` (not `reparented`) and `restyled`; fade-in for meshes new to the
  tree; leaving meshes go to `leaving` via `leaving.add` + world matrix decomposed; glow on `glowTargets`
  (previous glow targets that are not in the new set keep their own fade state). Keep `prev` doc inside.
- [ ] **Step 4: Run** — Expected: PASS; then `npm run typecheck` clean.
- [ ] **Step 5: Commit** `feat(scene): animate scene changes with fades, glides and a glow (4.7)`.

### Task 4: Wire the view, the camera glide and the panel

**Files:**
- Modify: `src/renderer/src/scene/view.ts`, `src/renderer/src/scene/view.test.ts`,
  `src/renderer/src/scene/SceneView.tsx`, `src/renderer/src/panel/RightPanel.tsx`,
  `src/renderer/src/panel/RightPanel.test.tsx` (only if a prop test fits)

**Interfaces:**
- Consumes: Task 3 `createAnimator`.
- Produces:
  - `SceneView.setDocument(doc: SceneDocument, live?: boolean): void` (default false).
  - `SceneView.endGlow(): void`.
  - `cameraGlide()` in `view.ts`, pure, exported for tests:
    `{ start(from: {position: Vector3, target: Vector3}, to: same, now: number): void; at(now: number): {position, target} | null; cancel(): void }`
    — `null` when idle; uses `sceneMotion.move` and `easeOut`.
  - React `SceneView` prop `liveStep?: number | null`. `PanelView` passes the id of the `current` tool row
    (`rows.find(r => r.kind === 'tool' && r.current)?.id ?? null`).

- [ ] **Step 1: Failing tests** in `view.test.ts`: `cameraGlide` — idle → `null`; start (0,0,0)→(10,0,0),
  at t=125 position.x ≈ 8.75; at t=250 exact; after end → `null`; `cancel()` mid-way → `null` at once
  (Review Focus 5); start while gliding begins from the given `from`.
- [ ] **Step 2: Run** `npx vitest run src/renderer/src/scene/view.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `view.ts`: a `leaving` group added to the scene beside `objects` (never framed or snapshotted);
    `setDocument(doc, live)` → `animator.apply(doc, live, performance.now())`, then `frame(true, live)`;
    `frame` computes the destination from `objects` (already at final values because `apply` reads bounds
    before restoring — compute bounds inside `animator.settled(...)`), and when `live` and not reduced
    motion starts `cameraGlide` instead of jumping. Controls `'start'` → `glide.cancel()` as well as
    `framing.userMoved()`. Animation loop: `animator.tick(now)`, then apply `glide.at(now)` to
    `controls.target` / `camera.position`, then `controls.update()`, render. `snapshot()` runs inside
    `animator.settled(...)`. `resetView()` cancels the glide. `dispose()` calls `animator.dispose()`.
    Reduced motion: `window.matchMedia('(prefers-reduced-motion: reduce)').matches`, read per apply.
  - `SceneView.tsx`: keep `liveStep` in a ref; an effect on `liveStep` (declared before the document
    effect) calls `view.endGlow()` when it changes from a previous non-null value; the document effect calls
    `setDocument(document, liveStep !== null && sameKey)`, where `sameKey` is false on the first document and
    on the render right after a `viewKey` change; the render-request handler uses the ref.
  - `RightPanel.tsx`: pass `liveStep` as above.
- [ ] **Step 4: Run** `npm run check` — Expected: exit 0.
- [ ] **Step 5: Commit** `feat(scene): live scene updates animate in the 3D view (4.7)`.

### Task 5: e2e, live check, roadmap

**Files:**
- Create: `e2e/live-visualization.e2e.ts`
- Modify: `ROADMAP.md` (4.7 → `done (#PR)`, 4.8 → `in progress`, in the PR)

- [ ] **Step 1: e2e test** "a snapshot taken mid-animation equals the settled snapshot": send agent events
  over `3red:agent:event` (`status running`, a `tool` add, `scene` with one red box), at once take a render
  request (as in `e2e/snapshot.e2e.ts`) → PNG A; then `status done`, wait 600 ms, request again → PNG B;
  expect A === B (no glow, no half-faded box in A).
- [ ] **Step 2: Run** `npm run e2e` outside the sandbox — Expected: all pass (11).
- [ ] **Step 3: Live check** (`npm run build`, `./node_modules/.bin/electron . --remote-debugging-port=9333`
  outside the sandbox): prompt "add a red box, then a blue sphere on top, then move the box 2 units right,
  make it green, then remove the sphere". Screenshots over CDP at ~100 ms after a scene change (fade/glide
  visible) and after the step ends (glow gone). Tune `sceneGlow.strength` by eye; screenshots go in the PR.
- [ ] **Step 4: Roadmap** row 4.7 → `done (#<PR>)`, 4.8 → `in progress` (after the PR number exists).
- [ ] **Step 5: Commit** `test(e2e): snapshots ignore the live animation (4.7)` and
  `docs(roadmap): 4.7 done, 4.8 in progress`.
