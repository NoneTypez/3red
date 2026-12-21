# Main agent status (5.2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the `waiting` and `limit` statuses so the status card covers all seven states of mockup B.

**Architecture:** Main's runner decides `limit`; the shared status enum grows to seven values; one shared
`inRun` helper replaces the `=== 'running'` checks; the renderer store and status card handle both.

**Tech Stack:** TypeScript, zod, zustand, React + Tailwind tokens, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-21-agent-status-design.md`

## Global Constraints
- UI texts only from existing keys `status.waiting` / `status.limitReached`; no new texts.
- Colours only from DESIGN.md tokens (`amber`, `amber-text`, `amber-card`, `red*`).
- Everything on GitHub in English.

## Review Focus
- A stop during a run that also got a `rejected` limit ends as `stopped`, not `limit` (Task 1 test).
- `allowed_warning` never changes the status (Task 1 test).
- A conversation event while `waiting` keeps the status and the run, as for `running` (Task 2 test).
- Stop button and chat switch lock behave the same while `waiting` as while `running` (Task 2, via `inRun`).
- After `limit` the next run starts clean (runner flag reset per run; Task 1 test).

---

### Task 1: Shared enum, `inRun`, runner `limit`

**Files:** Modify `src/shared/ipc.ts`, `src/main/agent/run.ts`, `src/main/index.ts`; Test `src/main/agent/run.test.ts`, `src/shared/ipc.test.ts`

**Interfaces:**
- Produces: `agentStatusSchema = z.enum(['idle','running','waiting','done','stopped','error','limit'])`;
  `export function inRun(status: AgentStatus): boolean` in `src/shared/ipc.ts` (`running` or `waiting`).

- [ ] Tests in `run.test.ts`: `'ends a run as limit after a rejected limit event'` (rate_limit_event rejected, then a result → last status `limit`); `'ends a stopped run as stopped even after a rejected limit'`; `'keeps done after allowed_warning'`; `'starts the next run without the limit mark'`. `ipc.test.ts`: `inRun` true for running/waiting only.
- [ ] Run `npx vitest run src/main/agent/run.test.ts src/shared/ipc.test.ts` → FAIL.
- [ ] Implement: enum + `inRun`; in `run()` a `let limited = false` per run, set when an emitted event is `{type:'limit', status:'rejected'}`; final status `stopping ? 'stopped' : limited ? 'limit' : status`. `index.ts:126` uses `inRun(runner.status())`.
- [ ] Re-run → PASS. Commit `feat(agent): limit and waiting statuses in main (5.2)`.

### Task 2: Renderer store, chat, sidebar lock

**Files:** Modify `src/renderer/src/agent/store.ts`, `src/renderer/src/chat/ChatPanel.tsx`, `src/renderer/src/main.tsx`; Test `src/renderer/src/agent/store.test.ts`

- [ ] Tests: `'keeps the run open while waiting'` (running → waiting: `runStartedAt` and `runFirstLineId` unchanged, no closing line); `'closes a run that hit the limit with a failed line'` (running, error event "x", limit → `failed` line text "x", `lastRunMs` set); `'keeps a waiting run on a conversation event'`.
- [ ] Run → FAIL.
- [ ] Implement: store `status` case ends the run only when `!inRun(event.status)`; `endRun` treats `limit` like `error`; conversation case uses `inRun(state.status)`; `ChatPanel:85` and `main.tsx:47` use `inRun`.
- [ ] Run → PASS. Commit `feat(renderer): waiting and limit in the agent store (5.2)`.

### Task 3: Status card

**Files:** Modify `src/renderer/src/panel/RightPanel.tsx`; Test `src/renderer/src/panel/RightPanel.test.tsx`

- [ ] Tests: `waiting` → pill text `status.waiting`, `data-status="waiting"`, card amber; `limit` → `status.limitReached`, card red like `error`.
- [ ] Implement: `pillStyles.waiting = 'bg-amber/16 text-amber-text'`, `pillStyles.limit` = error's; `pillTexts` keys; card: `limit` red like error, `waiting` `border-amber/55 bg-amber-card` (mockup B `.status.wait`).
- [ ] `npm run check` → green. Commit `feat(panel): waiting and limit status pills (5.2)`.

### Task 4: Live check, ROADMAP
- [ ] `npm run build`; run the app outside the sandbox; a prompt goes Running → Done in the pill (CDP screenshot).
- [ ] Waiting/limit look: render `PanelView` states via the test or a temporary CDP-injected status event; screenshot next to mockup B.
- [ ] ROADMAP 5.2 → `done (#PR)`, 5.3 → `in progress`; PR; `byte-grill-review`; merge.
