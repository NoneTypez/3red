# 5.7 Chat limit line and closed composer — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A run refused by the subscription limit shows the limit line in chat and feed, kept in the action log, and closes the composer until the reset.

**Architecture:** Main logs a `limit` entry with the reset time; the renderer store has a `limit` line kind; chat, feed and composer read it and the store's last limit event.

**Tech Stack:** TypeScript, zod 4, zustand 5, React 19 + Tailwind 4, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-21-chat-limit-design.md`

## Global Constraints
- Texts only from existing keys: `chat.limitReached`, `chat.closedPlaceholder`, `chat.opensAt`, `chat.send`, `feed.limit`.
- Colours, type, spacing only DESIGN.md tokens; look per mockup B `#limit` (lines 191, 203-206, 288).
- GitHub text English; Electron tests hidden.

## Review Focus
1. Run ends as `limit` but no `resetsAt` -> failed line, composer open (store + controls tests).
2. Reset time passes while the window is open -> composer opens without a new event (composer test with fake timers).
3. Chat switch after the limit -> restored chat shows the limit line; composer stays closed (store test).
4. Old log files without `limit` still load (schema test).
5. Overage: `rejected` limit event but the run ends `done` -> composer open (composer test).

---

### Task 1: Action log `limit` entry (main + schema)
**Files:** `src/shared/conversation.ts`, `src/main/conversations/controls.ts`, their tests.
- [ ] Test: a run with a `limit` event (`resetsAt: 1797801000`) ending as `limit` logs `{ kind: 'limit', after, runMs, resetsAt: 1797801000 }`; without `resetsAt` logs `failed` as today; schema accepts `limit`, rejects a missing `resetsAt`.
- [ ] Implement: `logEntrySchema` variant `z.strictObject({ kind: z.literal('limit'), ...logPlace, resetsAt: z.number().positive() })`; controls remember `runResetsAt` from `limit` events, reset with the run.
- [ ] `npx vitest run src/main/conversations src/shared` passes; commit `feat(agent): log a limit-ended run with its reset time (5.7)`.

### Task 2: Store `limit` line
**Files:** `src/renderer/src/agent/store.ts`, `store.test.ts`.
- [ ] Test: `endRun('limit')` with a last limit event carrying `resetsAt` adds `{ kind: 'limit', runMs, resetsAt }` and no failed line; without it adds `failed`; `feedOf` maps a `limit` log entry.
- [ ] Implement: `FeedLine.kind` adds `'limit'`, field `resetsAt?: number` (unix seconds).
- [ ] Tests pass; commit `feat(ui): limit line in the store (5.7)`.

### Task 3: Chat line, feed row, closed composer (taste)
**Files:** `chat/blocks.ts`, `chat/ChatPanel.tsx`, `panel/feed.ts`, `panel/RightPanel.tsx`, `panel/limit.ts` (helper `limitResetOf(event, nowMs): number | null` = `resetsAt` of a `rejected` event still ahead, else null), tests.
- [ ] Tests: `chatBlocks` limit block; `Block` renders `chat.limitReached` with the time; feed row `data-row="limit"` with `feed.limit`; ChatView with `closedUntil` ahead renders the closed placeholder, `chat.opensAt`, disabled Send and a read-only textarea; reopens after the time passes.
- [ ] Implement per mockup B `.compose.closed`, `.sys.err`, feed `li.red`; ChatPanel computes `closedUntil` from status + store limit; reopen timer.
- [ ] Tests pass; commit `feat(ui): chat limit line and closed composer (5.7)`.

### Task 4: e2e, screenshots, roadmap, PR
- [ ] `e2e/limit.e2e.ts`: send running, a `rejected` limit event with `resetsAt` one hour ahead, status `limit`; expect the chat line, the feed row `limit`, Send disabled, textarea read-only.
- [ ] `npm run check` green; screenshot of the chat column against mockup B `#limit`.
- [ ] ROADMAP 5.7 -> `done (#PR)`, next task `in progress` after asking the owner; PR; `byte-grill-review`; merge.
