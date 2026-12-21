# 5.6 Stop halts the agent and its subagents — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prove with tests on a real recording, an e2e and a live run that Stop halts the agent and its builder subagent and the window shows Stopped.

**Architecture:** No product change expected (spike: `interrupt()` already stops the subagent). A new recorded fixture feeds a runner test and a store test; an e2e drives the window with agent events like the other e2e files.

**Tech Stack:** Agent SDK 0.3.350, Vitest 5.1.2, Playwright 1.66.0.

**Spec:** `docs/superpowers/specs/2026-12-21-stop-subagents-design.md`

## Global Constraints
- Everything in the repo English; no Cyrillic outside `src/renderer/src/i18n/ru.json`.
- Existing fixtures (`scene-run`, `subagent-run`, `stopped-run`) are not re-recorded (owner: PR #89 history left as is).
- Recording runs outside the sandbox with the local Claude Code login; Electron e2e/live runs outside the sandbox, windows hidden (`THREERED_HIDE_WINDOW=1`).
- If a test fails because product code misbehaves, stop and ask the owner before changing product code.

## Review Focus
1. Stop while the subagent's tool call is already running: the call finishes, nothing after it runs — pinned by the fixture (interrupt on the builder's second call, its handler sleeps).
2. A subagent row still `running` when status `stopped` arrives without a task `stopped` event (SDK ends via `close()` after timeout): row must become `stopped` — store test in Task 2.
3. The "N running" counter must disappear after stop — e2e in Task 3.
4. A stopped run must not show an error line in the chat — runner test (Task 1) and store test (Task 2).
5. Interrupt hangs past 3 s: covered by existing runner tests (`closes the run when interrupt…`); no new test.

---

### Task 1: Record the stopped-subagent fixture and test the runner on it

**Files:**
- Modify: `scripts/record-agent-events.ts`
- Create: `src/main/agent/fixtures/stopped-subagent-run.jsonl` (generated)
- Test: `src/main/agent/run.test.ts`

**Interfaces:**
- Produces: fixture `src/main/agent/fixtures/stopped-subagent-run.jsonl` (one trimmed SDK message per line).

- [ ] **Step 1: Scenario selection.** Script records only the scenarios named on the command line (`node scripts/record-agent-events.ts stopped-subagent-run`); no names = all, as today.
- [ ] **Step 2: Scenario `stopped-subagent-run`.** Same options as `subagent-run` (Agent tool, builder with `mcp__scene__add_primitive`, `agentProgressSummaries: true`). Prompt: builder adds cubes Box1 to Box5, one call each. Stand-in `add_primitive` waits 1.5 s before answering. Interrupt when the second assistant message with `parent_tool_use_id` and a `tool_use` block arrives. `record` already tolerates the throw after interrupt only for `stopped-run`: extend that to this scenario.
- [ ] **Step 3: Record** (outside sandbox): `node scripts/record-agent-events.ts stopped-subagent-run`. Expected: `stopped-subagent-run: N messages`; the file has a `task_notification` with `"status":"stopped"` and a `result` with `error_during_execution`; `git diff --stat` shows only the new file among fixtures. Check no home path or private key in the file.
- [ ] **Step 4: Runner test** `ends a run stopped while the builder works as stopped, without an error line`: replay the fixture lines with `controlled`, pausing before the line after the second subagent tool_use until `interrupt` is called (same pattern as `interruptible()`). Assert: `query.interrupt` called once; events contain `{ type: 'task', status: 'stopped' }` (match on type+status); no `{ type: 'error' }`; last event `{ type: 'status', status: 'stopped' }`.
- [ ] **Step 5: Run** `npx vitest run src/main/agent/run.test.ts`. Expected: PASS (product code already correct; if FAIL, stop and ask).
- [ ] **Step 6: Commit** `test(agent): stop during a subagent run (5.6)` with the script, fixture, test.

### Task 2: Store test on the fixture

**Files:**
- Test: `src/renderer/src/agent/store.test.ts` (describe of 5.3 subagents)

**Interfaces:**
- Consumes: fixture from Task 1; `toEvents` as in the existing `subagent-run` store test.

- [ ] **Step 1: Test** `marks the subagent stopped when the run is stopped while it works`: `running` status, apply every fixture event through `toEvents`, then `{ type: 'status', status: 'stopped' }`. Assert: one row, `status: 'stopped'`, `endedAt` set; a `stopped` line in `lines`; no `error` line.
- [ ] **Step 2: Test** `stops a running subagent row when the run stops without a task event`: apply `started` (existing helper) then status `stopped`; row `status: 'stopped'`, `endedAt` set. Skip if an existing test already asserts exactly this.
- [ ] **Step 3: Run** `npx vitest run src/renderer/src/agent/store.test.ts`. Expected: PASS.
- [ ] **Step 4: Commit** `test(ui): subagent row stopped with the run (5.6)`.

### Task 3: e2e stop with a subagent

**Files:**
- Create: `e2e/stop.e2e.ts`

**Interfaces:**
- Consumes: `freshUserData`, `launchApp`, `removeUserData` from `e2e/app.ts`; send helper pattern of `e2e/feed-select.e2e.ts`.

- [ ] **Step 1: Test** `stop during a subagent shows Stopped in the status, the Subagents tab and the feed`: send status running, an Agent tool event and task started (shapes as in the 5.3 store tests), a subagent tool event; open the Subagents tab, expect the running counter (`subagents.running`, count 1) visible. Then send task stopped + status stopped. Expect: status card `[data-status="stopped"]`; subagent row pill `[data-status="stopped"]`; the counter gone; Feed tab has `data-row="stopped"`.
- [ ] **Step 2: Run** `npm run e2e -- e2e/stop.e2e.ts` outside sandbox. Expected: 1 passed.
- [ ] **Step 3: Commit** `test(e2e): stop during a subagent (5.6)`.

### Task 4: Check, live run, roadmap, PR

- [ ] **Step 1:** `npm run check` green.
- [ ] **Step 2: Live:** `npm run build`; outside sandbox `THREERED_HIDE_WINDOW=1 THREERED_USER_DATA=<tmp> ./node_modules/.bin/electron . --remote-debugging-port=9333`; over CDP send a prompt that hands a part to the builder, call `window.threeRed.stop()` once a subagent tool event arrives; record events for 15 s after. Expected: task stopped, status stopped, no scene event after the stop; screenshots of the status card and the Subagents tab. Stop the app by its pid.
- [ ] **Step 3:** `ROADMAP.md` 5.6 → `done (#<PR>)`; add row 5.7 "Chat limit line and closed composer per mockup `#limit`" (todo, owner agreed 2026-12-21); the next task (5.7 or 6.1) goes `in progress` after asking the owner; commit `docs: roadmap 5.6 done`.
- [ ] **Step 4:** PR, `byte-grill-review` until SATISFIED, merge.
