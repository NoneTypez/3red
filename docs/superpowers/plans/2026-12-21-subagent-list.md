# Subagent list (5.3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the app agent one `builder` subagent and show its subagents in a Subagents tab.

**Architecture:** Main enables `Agent` for `builder` only and tags subagent tool events with their parent;
the renderer store keeps subagent rows from `task` events; the feed card gets two tabs.

**Tech Stack:** Agent SDK 0.3.350, zod, zustand, React + Tailwind tokens, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-21-subagent-list-design.md`

## Global Constraints
- No built-in tool but `Agent`; subagents only `builder` with scene tools (ADR-005).
- New UI texts and the system prompt line are shown to the owner before merge.
- Colours and sizes only from DESIGN.md tokens; layout per mockup B `.tabs` / `.subs`.

## Review Focus
- A subagent's text must not reach the chat or the conversation's messages (Task 1 test).
- `Agent` with a type other than `builder` is refused (Task 1 test).
- The action log still parses: no `parentToolUseId` in log entries (Task 1 test).
- A task id with no matching Agent line (ambient) adds no row (Task 2 test).
- A row still running when the run ends shows stopped, not running forever (Task 2 test).

---

### Task 1: Main — builder, permission, parent tag
**Files:** `src/main/agent/options.ts`, `permissions.ts`, `events.ts`, `system-prompt.ts`, `src/shared/ipc.ts`,
`src/main/conversations/controls.ts`; tests next to each.
**Produces:** tool event field `parentToolUseId?: string` (toolUseIdSchema); `BUILDER_AGENT = 'builder'`.
- [ ] Tests: options (`tools: ['Agent']`, `agents.builder.tools` = `SCENE_TOOL_NAMES`); permissions
  (Agent+builder allow, Agent+general-purpose deny, Agent without type deny); toEvents on the fixture
  (subagent add_primitive has `parentToolUseId` = the Agent call id; a parent-tagged text block gives no
  event); controls (a tool event with `parentToolUseId` is logged without it). Run -> FAIL.
- [ ] Implement; run -> PASS; commit `feat(agent): builder subagent for the app agent (5.3)`.

### Task 2: Renderer store — subagent rows
**Files:** `src/renderer/src/agent/store.ts`, `store.test.ts`.
**Produces:** `SubagentRow { taskId; toolUseId; name; status: 'running'|'done'|'error'|'stopped'; startedAt; endedAt?; stepLineId? }`, state `subagents: readonly SubagentRow[]`; `FeedLine.parentToolUseId?`.
- [ ] Tests per spec (add, ignore unknown, step, status map, clear on run / conversation, stop at run end).
- [ ] Implement; PASS; commit `feat(renderer): subagent rows in the agent store (5.3)`.

### Task 3: Panel — tabs and list; texts
**Files:** `src/renderer/src/panel/RightPanel.tsx`, `RightPanel.test.tsx`, `feed.ts` (agent row key),
`i18n/en.json`, `i18n/ru.json`, `design/ui-texts.md`.
- [ ] Tests: two tabs, badge count, Feed first; clicking Subagents shows rows (pill text, step words, time)
  and `subagents.running` count; empty text; Agent feed row uses `feed.tools.agent`.
- [ ] Implement; `npm run check`; commit `feat(panel): subagents tab (5.3)`.

### Task 4: Owner texts, live check, PR
- [ ] Show the owner the new texts (EN/RU) and the system prompt line; apply edits.
- [ ] Build; live run with a builder request over CDP; screenshot the tab next to mockup B.
- [ ] ROADMAP 5.3 -> done, 5.4 -> in progress; PR; `byte-grill-review`; merge.
