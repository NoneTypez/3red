# 4.7 Live visualization — design

Status: approved by the owner 2026-12-20 (design and token numbers).

## Intent
The owner watches the agent build. Today every scene change lands in one frame: a new box is suddenly
there, a removed one is suddenly gone, a moved one jumps. The owner has to compare before and after in
their head to see what the agent did. 4.7 makes every change visible as it happens: added objects fade in
highlighted, removed ones fade out, transforms glide to their new values.

ROADMAP acceptance: live check plus a test that durations come from tokens.

## Goals
- An object the agent adds fades in, with an indigo glow.
- An object the agent removes fades out.
- Position, rotation and scale changes glide to the new value; material colour, roughness and metalness
  glide too.
- The objects changed by the current step glow while that step is the current one (the feed row marked
  "now"); the glow fades when the next step starts or the run ends (owner, 2026-12-20).
- The camera's automatic framing glides instead of jumping when it follows a scene change.
- Durations live in DESIGN.md as tokens, and a test keeps the scene's numbers equal to them.

## Non-goals
- Selecting an object, its outline, clicking a feed row (4.8).
- A mark for refused calls in the feed (later task, owner).
- Animation when a conversation opens, on a conversation switch, or at app start: the scene appears at once
  (design brief §8: no load animation).
- Any change to main, IPC, the conversation file or GLB export.

## Anti-goals
- `render_view` snapshots must show the true final scene: no glow, no half-faded or mid-move objects. The
  agent judges colours and placement from them (4.6); an indigo tint would read as the object's colour.
- No decorative motion: nothing moves that the agent did not change.
- The camera never fights the owner: once the owner has moved it, framing stays off as today (3.8).

## Constraints
- Stack is locked (ADR): three.js only, no animation library. The tween is a few lines in the existing
  render loop.
- DESIGN.md Live Indigo Rule: indigo marks only what is live now. A glow on the objects of the current step
  is a live role; the outline stays reserved for the selected object (4.8).
- Design brief §8 motion budget: 150–250 ms, state changes only, respect macOS "reduce motion".
- With "reduce motion" requested (`prefers-reduced-motion: reduce`), every change applies at once; the glow
  still marks the current step's objects but switches on and off without a fade.

## Approaches
1. **The scene diffs old and new itself (chosen by the owner, 2026-12-20).** The window compares the
   previous document with the next one by object id: added, removed, changed. Added objects fade in,
   removed ones fade out, changed ones glide. The glow goes on the objects this update added or changed.
   Main, IPC and the protocol stay as they are.
2. Main sends what changed with each scene event. More precise only where the diff already is; adds
   protocol and coupling for no visible gain.
3. An animation library (gsap, tween.js). Richer curves, but a new dependency against the locked stack
   (needs an ADR) for what is ten lines of easing in the existing loop.

## Tokens (approved by the owner, 2026-12-20)
A new `motion:` section in the DESIGN.md front matter, mirrored by a `sceneMotion` constant in
`src/renderer/src/scene/motion.ts` (built there, not in `view.ts`, so the animator imports it without a cycle), and a test in `tokens.test.ts` that keeps them equal
(the ROADMAP's "durations come from tokens"):

| Token | Value | Used for |
|---|---|---|
| `motion.scene-enter` | 250ms | an added object fades in |
| `motion.scene-exit` | 200ms | a removed object fades out |
| `motion.scene-move` | 250ms | transforms, material values, camera framing glide |
| `motion.scene-glow` | 150ms | the glow fades on and off |

Easing: ease-out (cubic) for all, as the existing UI transitions (DESIGN.md: 150ms ease-out). A short
narrative line under Motion in DESIGN.md names the tokens and the reduce-motion rule.

The glow is the indigo token (#7c8cf8) as the material's emissive colour. Its strength is tuned by eye on
live screenshots, like `sceneLights` (4.3), and shown to the owner in the live check.

## How it behaves (decided)
- **When it animates.** Only for a scene update that arrives while a run is going on in the open
  conversation. A conversation switch (`viewKey` change), the first document, and updates while idle apply
  at once with no glow.
- **Diff by content, not reference.** The render request (4.6) applies main's document before the store
  delivers the same scene; the second, equal document must start nothing.
- **Added:** fades from transparent to opaque over `scene-enter`, glowing. Only meshes that are new in the
  document fade in; meshes already on screen never fade, even when they move into a new group.
- **Removed:** the node leaves the framed model at once (framing and snapshots no longer see it) and fades
  out over `scene-exit` before it is disposed. Only meshes that are gone from the document fade out:
  children that survive their group's removal (`ungroup`) are reattached to their new parent first and
  stay opaque.
- **Groups** (builder check, my call): a group is an empty node with no material, so it never fades or
  glows itself. When a group is added or changed (moved, members changed), its descendant meshes glow;
  `group` therefore lights up the objects it gathered, which is the visible trace of that step.
- **Changed transform:** position, rotation and scale glide over `scene-move` from the value on screen to
  the new one. If the object's parent changed (`group`, `ungroup`, `set_parent` keep world placement, 4.4),
  the new local values apply at once: the object does not move on screen, so nothing glides. It still
  glows: the step touched it (my call, builder check).
- **Changed material:** colour, roughness and metalness glide over `scene-move`; flat shading switches at
  once.
- **Changed geometry** (`boolean`, 4.5): the shape swaps at once; the glow marks it.
- **Rename only:** no motion, no glow.
- **Retarget.** An update that arrives mid-animation starts from the value on screen, never from the old
  target: no jumps.
- **Glow.** The objects an update added or changed glow while the step that made the change is the current
  feed step. When the current step changes (a new tool call, even one that changes nothing) or the run
  ends (done, stopped, failed), the glow fades out over `scene-glow`. The panel already knows the current
  step (`runFirstLineId`, `current` on feed rows, 3.7); it passes its id to the 3D view.
- **Several tool calls in one message** (builder check, my call): the SDK sends all their feed rows at once
  and the last becomes the current step, so the changes of all of them glow until the current step
  changes. Tying each change to its own call would need the call id in the scene event, a main and IPC
  change this task does not make.
- **Camera.** When framing follows a scene change (owner has not moved the camera), the camera glides to
  the new framing over `scene-move`, aiming at the final bounds of the model (target transforms, without
  leaving objects). If the owner grabs the camera mid-glide, the glide stops (framing is already off after
  `userMoved`).
- **Snapshots.** `render_view` renders the final state: every object at its target values, opaque, no
  glow, no leaving objects. The owner's visible animation continues afterwards as if nothing happened.

## Tests (what must be proven)
- `tokens.test.ts`: `sceneMotion` equals the DESIGN.md `motion:` section (the acceptance test).
- Pure diff: added / removed / transform-changed / material-changed / geometry-changed / reparented /
  renamed-only / equal documents with new references.
- Pure easing and retarget: value at 0, middle, end; retarget mid-way starts from the current value.
- Reduce motion and non-running updates apply at once.
- e2e: a render request during an animation returns a snapshot without the glow colour.
- Live: the agent adds, moves, recolours and removes objects; screenshots mid-animation show the fade,
  the glide and the glow; the glow moves to the next step's objects.

## Left to the builder
- Where the animation state lives (a small module next to `sync.ts` is expected) and how `syncScene` hands
  it the diff.
- How materials switch to transparent during a fade and back to opaque after it.
- How the snapshot sets final values and restores the in-flight ones inside its one JS task.
- The glow strength value (tuned live; the screenshot goes in the PR for the owner, it does not block the
  merge — my call).
