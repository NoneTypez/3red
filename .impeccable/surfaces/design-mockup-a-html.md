---
version: 1
slug: "design-mockup-a-html"
primary_target: "design/mockup-a.html"
related_targets: []
---

# Surface brief: design/mockup-a.html

Scope: static HTML mockup A of the 3red window (ROADMAP 2.2), 1512x868 CSS px, every right-panel state
switchable (idle, running, waiting, done, stopped, error, limit warning, limit reached). Mode: Operate.
Audience and job: PRODUCT.md. Layout pinned by the owner: sidebar left, chat centre, right panel with the 3D
view on top and the feed and status stacked below (variant A axis). Texts are drafts, English only.
Open decisions: window chrome, column widths, limit warning threshold (all at 2.5 or later).

## Direction contract

- THESIS: A pottery studio's firing log for an AI build: every agent step is a log line with a glaze tile in
  the object's material colour. Refuses the category default of rounded cards, pill badges and an indigo accent.
- OWN-WORLD: Slate ground #1e1f22 with slate panels and hairline rules; bone text; glaze colours only where they
  carry meaning: celadon for running and the primary action, ochre for waiting and warning, iron red for stop,
  error and limit reached, tenmoku and ash as material tiles. Small square tiles, tabular numerals, object codes.
- STORY: The owner sees at a glance what the agent is doing, which object each step touched, how far the
  subagents are and how much limit is left; answers a question in the chat card, stops the run, or waits for
  the reset.
- FIRST VIEWPORT: Three columns: 240 px sidebar, flexible chat with the composer at the bottom (Stop replaces
  Send while running), 560 px right panel: 3D view 352 px tall, then the firing-log feed, then ruled status
  modules (agent, subagents, limit). Primary action: Send or Stop in the composer.
- FORM: assigned direction, position 5 of the grounded list; seed:5adffcdf990d5bc5
- FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
