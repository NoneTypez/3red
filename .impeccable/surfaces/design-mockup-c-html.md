---
version: 1
slug: "design-mockup-c-html"
primary_target: "design/mockup-c.html"
related_targets: []
---

# Surface brief: design/mockup-c.html

Scope: static HTML mockup C of the 3red window (ROADMAP 2.4), 1512x868 CSS px, no JavaScript, offline,
all eight states switchable by URL hash (idle, running, waiting, done, stopped, error, warning, limit).
Mode: Operate. Audience and job: PRODUCT.md. Layout pinned by the owner (variant C axis, control centre):
sidebar collapsed by default to a ~56 px icon rail; chat; the 3D view; a separate narrow column at the
right edge with status, subagents, limit and the action feed. Visual world: mockup B's "The usual"
(owner's choice), quality bar claude.ai, Linear, Raycast. Texts are drafts, English only; only
#1e1f22 is approved. Open decisions: exact column widths, accent colour (2.5 or later).

## Direction contract

- THESIS: The same plain dark AI app as mockup B, arranged as a control centre: everything the owner
  monitors sits in one narrow column at the right edge, so the 3D view is a clean full-height stage
  and the chat keeps its claude.ai shape. Refuses a dashboard grid of equal tiles.
- OWN-WORLD: Inherited from mockup B: ground #1e1f22, surfaces #2b2d31 / #313338, hairlines #3a3c42,
  text #ececec / #9a9aa0, indigo #7c8cf8 only for running, the current feed row and Send; amber for
  waiting and the limit warning; soft red for stop, error and limit reached; 12 px cards, pills,
  system SF faces, tabular figures.
- STORY: The owner glances right to see the state, time, subagents and limit in one column, watches the
  model grow in the middle, reads every step in the feed under them, answers questions in the chat and
  stops the run from the composer.
- FIRST VIEWPORT: 56 px icon rail (new chat, expand, conversations), 500 px chat, 636 px 3D view card at
  full height, 320 px control column: status card (pill, run time), limit card (bar, percent, reset),
  subagents card (two rows), feed card filling the rest. Primary action: Stop or Send at the composer.
- FORM: seed: none (pinned) — "the sidebar is collapsed by default; the right panel splits into the 3D
  view and a separate narrow column: status, subagents, limit, feed" (owner-approved design brief 2.1,
  translated), plus the owner's answers: icon rail ~56 px, column to the right of the 3D view.
- FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
