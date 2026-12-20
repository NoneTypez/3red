# 5.1 Event Model Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Map Agent SDK messages to one clear stream of app events (subagent tasks, limits, run usage, tool results), tested on freshly recorded SDK logs.

**Architecture:** A pure `toEvents(message)` moves from `run.ts` to `src/main/agent/events.ts` and learns four new event types (`session` dropped by the owner: the SDK sends it only behind an undocumented env var), declared in `agentEventSchema`. A standalone recording script writes trimmed SDK logs to `src/main/agent/fixtures/`; tests replay them line by line. The runner, the renderer and the action log keep their behaviour.

**Tech Stack:** TypeScript 7, zod 4.6.7, @anthropic-ai/claude-agent-sdk 0.3.350, Vitest 5.

**Spec:** `docs/superpowers/specs/2026-12-20-event-model-design.md`

## Global Constraints
- No UI change, no new UI texts; the renderer store and `controls.record` ignore the new types.
- The app's agent options (`src/main/agent/options.ts`) stay as they are: no subagent tool (ADR-005).
- Fixtures hold no private data: no `system/init`, no home-directory paths, no plugin lists, no `memory_paths`.
- Every event passes `agentEventSchema.parse` (`src/main/ipc.ts:93`); strings from the SDK are capped.
- Everything committed is English.

## Review Focus
1. A `user` message whose `content` is a plain string (e.g. `[Request interrupted by user]`) — no event, no throw.
2. A `tool_result` whose `content` is an array of blocks, not a string — the refusal text is the joined text blocks.
3. Long SDK strings (refusal text, task description, summary) — capped, so `agentEventSchema.parse` never throws in main.
4. `task_updated` with a patch that has neither a known status nor a description, and `paused` — no event.
5. A stopped run: its error `result` still yields `usage`, and the runner still hides the error line (existing stop tests stay green).

---

### Task 1: Recording script and fixtures

**Files:**
- Create: `scripts/record-agent-events.ts`
- Create: `scripts/record-agent-events.test.ts`
- Create: `src/main/agent/fixtures/scene-run.jsonl`, `subagent-run.jsonl`, `stopped-run.jsonl`

**Interfaces:**
- Produces: `trimForFixture(message: SDKMessage, home: string): SDKMessage | undefined` — `undefined` drops the message; fixture files with one JSON `SDKMessage` per line.

The script is self-contained like `scripts/spike-agent-sdk.ts` (plain `node`, so it cannot import app modules with extensionless paths). It builds its own in-process MCP server `scene` with two tools: `add_primitive` (returns a success text) and `remove_object` (always returns `isError: true`, "No object named X"). Options as in spike 1.1 plus `mcpServers`, `strictMcpConfig: true`, `settingSources: []`, `plugins: []`, `skills: []`, `persistSession: false`, `env` without `CLAUDE*`/`ANTHROPIC*`. Scenarios:
- `scene-run`: "Add a cube named Crate, then remove the object named Ghost." — `tools: []`.
- `subagent-run`: "Use a subagent to add a cube named Crate." — `tools: ['Agent']` (check the tool name in `sdk.d.ts`), `agentProgressSummaries: true` if the option exists, `canUseTool` allows `Agent` and `mcp__scene__*` only. Script only, never the app.
- `stopped-run`: streaming input, `interrupt()` on the first `assistant` message.

- [ ] **Step 1: Failing tests for `trimForFixture`**: `drops system init and stream events`; `replaces the home directory with ~ in every string` (e.g. a `task_notification` with `output_file: '/Users/x/.claude/...'` and home `/Users/x` gives `~/.claude/...`); `keeps assistant, user, result, rate_limit_event and task_* messages unchanged otherwise`.
- [ ] **Step 2:** `npx vitest run scripts/record-agent-events.test.ts` — FAIL (module missing).
- [ ] **Step 3:** Implement `trimForFixture` (string replace over `JSON.stringify`, then parse) and the scenarios; the script writes `<fixtures>/<scenario>.jsonl`.
- [ ] **Step 4:** Test passes.
- [ ] **Step 5:** Owner-visible step: run `node scripts/record-agent-events.ts` **outside the sandbox** (costs a little limit). Expected: three files, each with at least one `result`; `scene-run` has a `tool_result` with `is_error: true` and a `rate_limit_event`; `subagent-run` has `task_started` and `task_notification`. If `subagent-run` has no `task_*`, stop and report.
- [ ] **Step 6:** `grep -c "$HOME\|memory_paths\|\"subtype\":\"init\"" src/main/agent/fixtures/*.jsonl` (with the real home path typed literally) — 0 for every file.
- [ ] **Step 7:** Commit `test(agent): record SDK event fixtures (5.1)`.

### Task 2: Event schema and `events.ts`

**Files:**
- Create: `src/main/agent/events.ts`, `src/main/agent/events.test.ts`
- Modify: `src/main/agent/run.ts` (import `toEvents` and the input helpers from `./events`), `src/main/agent/run.test.ts` (helper imports only), `src/shared/ipc.ts`

**Interfaces:**
- Consumes: fixtures from Task 1.
- Produces: `toEvents(message: SDKMessage): { events: AgentEvent[]; failed: boolean }` in `events.ts`; `targetOf`, `shapeOf`, `operationOf`, `angleOf` move there unchanged. New `AgentEvent` members (in `ipc.ts`, `TEXT_LENGTH = 500` for capped strings):
  - `{ type: 'task', taskId, status: 'running' | 'completed' | 'failed' | 'stopped', description?, summary?, toolUseId?, error? }` — `task_started` and `task_progress` → `running` (progress carries `summary`); `task_updated` `patch.status` `pending`/`running` → `running`, `completed`, `failed`, `killed` → `stopped`, others → no event, a patch without status → no event; `task_notification` → its status, `summary` from it. `ambient: true` or `skip_transcript: true` → no event. `taskId`/`toolUseId` use the existing 200-char id schema.
  - `{ type: 'limit', status: 'allowed' | 'allowed_warning' | 'rejected', resetsAt?: number (unix seconds), fiveHour?: { utilization, resetsAt? }, sevenDay?: { utilization, resetsAt? } }` — status and `resetsAt` from typed `rate_limit_info`; the windows from its untyped `unifiedWindows` (the recorded logs carry utilization only there).
  - `{ type: 'usage', costUsd: number ≥ 0, durationMs: int ≥ 0 }` — from every `result` (success or error), emitted before the error event of a failed result.
  - `{ type: 'toolResult', toolUseId, isError: boolean, message? }` — one per `tool_result` block in a `user` message; `message` only when `isError`, text capped at 500.

- [ ] **Step 1: Failing tests in `events.test.ts`**, reading fixtures with `readFileSync` + split lines + `JSON.parse`, mapping all lines with `toEvents`, and asserting on the flattened events:
  - `scene-run gives tool, toolResult refusal for remove_object, limit and usage` (refusal `message` contains `Ghost`; `limit.status === 'allowed'`; `usage.costUsd > 0`);
  - `subagent-run gives a running task and an ended task with the same taskId`;
  - `stopped-run ends with usage and an error-flagged result`;
  - every produced event passes `agentEventSchema.parse` (one test over all three fixtures);
  - small hand-built cases for Review Focus 1–4 (string `user` content, array `tool_result` content, a 2 000-char refusal capped to 500, `task_updated` with `{ patch: { status: 'paused' } }` and `{ patch: {} }`, an `ambient` task).
- [ ] **Step 2:** `npx vitest run src/main/agent/events.test.ts` — FAIL.
- [ ] **Step 3:** Add the schemas, move `toEvents` and helpers, add the new branches.
- [ ] **Step 4:** `npx vitest run src/main/agent` — PASS, including every existing `run.test.ts` stop test (Review Focus 5).
- [ ] **Step 5:** Commit `feat(agent): event model for tasks, limits, usage and tool results (5.1)`.

### Task 3: Check and roadmap

**Files:** Modify `ROADMAP.md` (5.1 → `done (#<PR>)`, 5.2 → `in progress`).

- [ ] **Step 1:** `npm run check` — all green; `npm run typecheck` shows the renderer `switch` and `controls.ts` compile without changes.
- [ ] **Step 2:** Live check outside the sandbox: `npm run build`, run the app, send "add a cube", confirm the feed and chat look as before (no new rows, no errors in the main log).
- [ ] **Step 3:** Commit roadmap with the PR number after the PR exists; open the PR; `byte-grill-review` until `VERDICT: SATISFIED`; merge.
