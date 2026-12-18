---
version: 1
slug: "design-mockup-b-html"
primary_target: "design/mockup-b.html"
related_targets: []
---

# Surface brief: design/mockup-b.html

Scope: static HTML mockup B of the 3red window (ROADMAP 2.3), 1512x868 CSS px, no JavaScript, offline,
all eight states switchable by URL hash (idle, running, waiting, done, stopped, error, warning, limit),
plus #subagents (running with the Subagents tab open), added after the finish review with the owner's OK.
Mode: Operate. Audience and job: PRODUCT.md. Layout pinned by the owner (variant B axis, scene first):
sidebar left, chat centre, right panel ~760 px; above the 3D view a strip with agent status, run time,
limit bar and reset time only; large 3D view; under it tabs Feed (open by default) and Subagents N.
Quality bar chosen by the owner: claude.ai, Linear, Raycast. Texts are drafts, English only; only the
ground colour #1e1f22 is approved, everything else is a proposal until 2.5.
Open decisions: window chrome, column widths, accent colour, limit warning threshold (2.5 or later).

## Direction contract

- THESIS: The usual, done well: a dark AI chat app whose right half is a big live 3D view, read like
  claude.ai and finished like Linear and Raycast. Chosen on purpose as the category standard; no
  invented metaphor, no quirks smuggled in.
- OWN-WORLD: Ground #1e1f22, raised surfaces #2b2d31 and #313338, hairlines #3a3c42, text #ececec and
  #9a9aa0, one indigo accent #7c8cf8 for running, the active tab, the current feed row and Send; amber
  for waiting and the limit warning, soft red for stop, error and limit reached. Rounded cards (12 px),
  pill status, system SF faces, tabular figures for times and percentages.
- STORY: The owner sees at a glance what the agent is doing (strip), watches the model grow (scene),
  reads each step (feed) or the subagents (tab), answers a question in the chat, and stops the run
  from the composer at any time except when the limit has closed input.
- FIRST VIEWPORT: 232 px sidebar, 520 px chat, 760 px right panel. Panel top: a 48 px status card
  (pill, run time, limit track, reset time). Middle: the 3D view card fills the remaining height
  (~470 px). Bottom: a tabs card, Feed open with six 27 px rows; the current row is tinted indigo.
  Primary action: Stop (running, waiting) or Send (idle, done, stopped, error) bottom right of the composer.
- FORM: canon card "The usual" (canon, outside the ordered list), seed:53016dbf432ccfe7.
- FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
