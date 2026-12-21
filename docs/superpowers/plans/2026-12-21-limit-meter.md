# Limit Meter (5.5) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The status card shows five-hour limit usage, reset time, a warning and the run cost estimate, live and across restarts.

**Architecture:** Main persists the last `limit` agent event in `<userData>/limit.json` and sends it to every loaded window. The renderer store keeps the last limit event and the last run's cost; a pure `limitMeter` turns the event into what the status card draws.

**Tech Stack:** Electron main (node:fs/promises), zod 4, React 19 + Tailwind 4 tokens, i18next, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-21-limit-meter-design.md`

## Global Constraints

- Agent event schema of 5.1 and the `limit` status of 5.2 stay unchanged.
- UI texts only from `en.json` / `ru.json`; new keys exactly `status.week` = `Week: {{percent}}% used, resets {{time}}`, `status.cost` = `≈ ${{cost}} est.`; the owner-approved RU versions are given to the implementer in the task prompt (they live in the local vault). Cyrillic only in `ru.json`.
- Colours only via DESIGN.md token classes (`amber`, `red`, existing track colours); mockup B lines 217–234 are the reference.
- Warning threshold: `allowed_warning` or percent >= 80.
- No Bash/file/network tools for the agent; no new dependencies.

## Review Focus

- Saved limit whose five-hour reset time already passed at app start: no limit row (Task 1 test `hides an expired window`).
- The reset time passes while the window is open and idle: the row disappears without a new event (Task 4 hook re-renders at `resetsAt`; Task 4 test via `limitMeter` with a later clock).
- Damaged or foreign `limit.json` (bad JSON, wrong shape): treated as no data, app starts (Task 2 test `returns null for a damaged file`).
- Utilization above 1 or rounding (0.795 -> 80, 1.3 -> 100): clamp and threshold on the rounded percent (Task 1 tests).
- Chat switch keeps the limit (account-wide) but drops the cost of the other chat's run (Task 3 test).

---

### Task 1: `limitMeter` pure function

**Files:**
- Create: `src/renderer/src/panel/limit.ts`
- Test: `src/renderer/src/panel/limit.test.ts`

**Interfaces:**
- Consumes: `AgentEvent` from `src/shared/ipc.ts` (the `limit` variant: `status`, `resetsAt?`, `fiveHour?`, `sevenDay?`; `utilization` share, `resetsAt` unix seconds).
- Produces:
  ```ts
  // in src/shared/ipc.ts (Task 1 adds it, Tasks 2-3 import it):
  export type LimitEvent = Extract<AgentEvent, { type: 'limit' }>
  // in src/renderer/src/panel/limit.ts:
  export type LimitTone = 'normal' | 'warning' | 'full'
  export interface LimitMeter { percent: number; tone: LimitTone; resetsAt?: number; week?: { percent: number; resetsAt?: number } }
  export function limitMeter(event: LimitEvent | null, nowMs: number): LimitMeter | null
  export const WARNING_PERCENT = 80
  ```

- [ ] **Step 1: Write failing tests** in `limit.test.ts`:
  - `returns null without an event or a five-hour window` — `limitMeter(null, 0)` and an event with only `sevenDay` -> `null`.
  - `hides an expired window` — `fiveHour.resetsAt: 1000`, `nowMs: 1_000_000` -> `null`; `nowMs: 999_999` -> not null.
  - `rounds and clamps the percent` — utilization 0.42 -> 42, 1.3 -> 100, 0 -> 0.
  - `warns at 80 percent or on allowed_warning` — 0.79 allowed -> `normal`; 0.795 -> percent 80, `warning`; 0.1 with `allowed_warning` -> `warning`.
  - `is full when rejected` — 0.4 `rejected` -> `{ percent: 40, tone: 'full' }`.
  - `takes the reset time from the window, else the event` — window resetsAt wins; without it the event's `resetsAt`.
  - `adds the weekly window` — `sevenDay { utilization: 0.41, resetsAt: 5 }` -> `week: { percent: 41, resetsAt: 5 }`.
- [ ] **Step 2:** `npx vitest run src/renderer/src/panel/limit.test.ts` -> FAIL (module missing).
- [ ] **Step 3:** Implement in `limit.ts`. Expired = window reset known and `resetsAt * 1000 <= nowMs`.
- [ ] **Step 4:** Same command -> PASS.
- [ ] **Step 5: Commit** `feat(ui): limit meter values (5.5)`.

### Task 2: Persist the last limit event in main

**Files:**
- Create: `src/main/limit.ts`, `src/main/limit.test.ts`
- Modify: `src/main/index.ts`

**Interfaces:**
- Produces: `export function createLimitStore(userDataDir: string): { load(): Promise<LimitEvent | null>; save(event: LimitEvent): Promise<void> }`, `LimitEvent` from `src/shared/ipc.ts` (Task 1).

- [ ] **Step 1: Write failing tests** (temp dir via `mkdtemp`, removed in `afterEach`):
  - `returns null when nothing was saved`.
  - `saves and loads the last event` — save two events, load returns the second.
  - `returns null for a damaged file` — write `{bad` and `{"type":"text","text":"x"}` to `limit.json` -> `null` both times.
- [ ] **Step 2:** `npx vitest run src/main/limit.test.ts` -> FAIL.
- [ ] **Step 3:** Implement: file `<userDataDir>/limit.json`; `load` parses JSON and validates with `agentEventSchema`, returns it only when `type === 'limit'`, any error -> `null`; `save` writes temp + `sync()` + `rename` like `src/main/conversations/store.ts:62-80`.
- [ ] **Step 4:** Same command -> PASS.
- [ ] **Step 5:** Wire in `src/main/index.ts`: `const limits = createLimitStore(app.getPath('userData'))`; `let lastLimit = await limits.load()` after `session.start()`; in the runner's `emit` (and the scene-tools emit is not needed: limit events come from the runner only) — on `event.type === 'limit'` set `lastLimit = event` and `void limits.save(event).catch((error) => console.error('3red: could not save the limit', error))`; in `syncWindow` send `lastLimit` with `broadcastAgentEvent([window], appUrl, lastLimit)` when not null.
- [ ] **Step 6:** `npm run typecheck` -> no errors. **Commit** `feat(main): keep the last limit across restarts (5.5)`.

### Task 3: Store keeps the limit and the run cost

**Files:**
- Modify: `src/renderer/src/agent/store.ts`
- Test: `src/renderer/src/agent/store.test.ts`

**Interfaces:**
- Produces on `AgentState`: `limit: LimitEvent | null` (doc: account-wide, kept across chats) and `runCostUsd: number | null` (doc: the last finished run's cost estimate; null before one, during a run and after a chat switch).

- [ ] **Step 1: Write failing tests:**
  - `keeps the last limit event across chat switches` — apply two `limit` events, then a `conversation` event for another id -> `limit` equals the second.
  - `shows the cost of the last run until the next one starts` — status running, `usage { costUsd: 0.4213, durationMs: 1 }`, status done -> `runCostUsd` 0.4213; status running -> null.
  - `drops the cost on a chat switch` — after the above, `conversation` with another id -> null.
  - `reads limit and usage from the recorded run` — feed `src/main/agent/fixtures/scene-run.jsonl` through `toEvents` like the existing fixture test at `store.test.ts:536` -> `limit.fiveHour.utilization` 0.42 and `runCostUsd` > 0.
- [ ] **Step 2:** `npx vitest run src/renderer/src/agent/store.test.ts` -> new tests FAIL.
- [ ] **Step 3:** Implement: `case 'limit': set({ limit: event })`; `case 'usage': set({ runCostUsd: event.costUsd })`; set `runCostUsd: null` where a run starts (`runStartedAt: now()`) and where `lastRunMs: null` is set on a chat switch. If `usage` arrives after the final status, it still sets the cost (the run's own value).
- [ ] **Step 4:** Same command -> PASS. **Commit** `feat(ui): store the limit and run cost (5.5)`.

### Task 4: Status card limit row and cost

**Files:**
- Modify: `src/renderer/src/panel/RightPanel.tsx`, `src/renderer/src/i18n/en.json`, `src/renderer/src/i18n/ru.json`, `design/ui-texts.md`
- Test: `src/renderer/src/panel/RightPanel.test.tsx`

**Interfaces:**
- Consumes: `limitMeter`, `LimitMeter` (Task 1); store `limit`, `runCostUsd` (Task 3).
- Produces: `PanelViewProps.meter?: LimitMeter | null`, `PanelViewProps.costUsd?: number | null`; `StatusCard` gets both.

- [ ] **Step 1: Write failing tests** (`panel({ meter, costUsd })`, `card(html, 'status')`):
  - `shows no limit row without a meter` — no `en.status.limit` text.
  - `shows the five-hour usage and reset` — `{ percent: 38, tone: 'normal', resetsAt }` -> contains `38% used` and `resets ` + local HH:mm of `resetsAt`, track width `38%`.
  - `warns near the limit` — tone `warning`, 86 -> `86% used, close to the limit`, amber classes.
  - `is red when the limit is reached` — tone `full`, 100 -> `100% used`, red classes.
  - `puts the weekly window in the tooltip` — week `{ percent: 41, resetsAt }` -> `title` = `Week: 41% used, resets <weekday HH:mm>`.
  - `marks the run cost as an estimate` — `costUsd: 0.4213` -> `≈ $0.42 est.`; `costUsd: null` -> no `$`.
- [ ] **Step 2:** `npx vitest run src/renderer/src/panel/RightPanel.test.tsx` -> FAIL.
- [ ] **Step 3:** Add keys to `en.json` / `ru.json` (Global Constraints) and rows to `design/ui-texts.md`. Implement the row per mockup B lines 217–220 / 231–234: `ml-auto flex items-center gap-2.5`, muted `status.limit` label, track (`role="meter"` with `aria-valuenow`, `aria-valuemin=0`, `aria-valuemax=100`, `title` = weekly text when `week`), value text (`status.used` / `status.nearLimit` for `warning`), muted `status.resets`. Track/fill sizes and colours read from mockup B CSS (`.track`) and mapped to existing tokens; amber fill + amber text for `warning`, red for `full`. Times: `Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit' })`, weekly adds `weekday: 'short'`. Cost after the run time: `t('status.cost', { cost: costUsd.toFixed(2) })` in muted text.
- [ ] **Step 4:** In `RightPanel`: read `limit` and `runCostUsd`; `useLimitMeter(limit)` computes `limitMeter(limit, Date.now())` and sets one `setTimeout` to re-render at the five-hour `resetsAt` (cleared on change/unmount). Pass `meter` and `costUsd`.
- [ ] **Step 5:** Same test command -> PASS; `npm run check` -> green (includes `tokens.test.ts`).
- [ ] **Step 6: Commit** `feat(ui): limit meter and run cost in the status card (5.5)`.

### Task 5: Live check and roadmap

- [ ] **Step 1:** `npm run build`; outside the sandbox `THREERED_HIDE_WINDOW=1 THREERED_USER_DATA=<tmp> ./node_modules/.bin/electron . --remote-debugging-port=9333`; over CDP send a short prompt, wait for `done`, screenshot the status card: limit row with a percent and reset, cost after the run time. Restart the app on the same userData: the row is there before any run. Compare with `design/mockup-b.html#idle`.
- [ ] **Step 2:** `ROADMAP.md` 5.5 -> `done (#<PR>)`, next task `in progress`. **Commit** `docs: roadmap 5.5 done`.
