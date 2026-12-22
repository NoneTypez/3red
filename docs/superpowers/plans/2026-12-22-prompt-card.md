# Prompt Card Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every chat request goes through byte-prompt; the owner confirms or edits the prompt on a card before the agent run starts.

**Architecture:** A prompt gate in main (`src/main/prompt/gate.ts`), shaped like the 5.4 question broker, sits between `controls.sendPrompt` and `runner.run`. It emits a `prompt` event and two new statuses through `runner.emit`; the window shows `PromptCard` and confirms over a new IPC channel.

**Tech Stack:** Electron 45, TypeScript 7, zod 4, zustand 5, React 19, Tailwind 4, Vitest 5, Playwright 1.66.

**Spec:** `docs/superpowers/specs/2026-12-22-prompt-card-design.md`

## Global Constraints

- The raw text never reaches the agent run (ADR-007); formatting errors end in an error line.
- The scene agent's tools stay as they are (ADR-005).
- UI texts exactly as the spec's table; RU as approved by the owner 2026-12-22 (only `ru.json` holds Cyrillic).
- Look per mockup B states `#formatting`, `#prompt`, `#prompt-edit`; tokens from `app.css` only.
- `inRun` keeps its meaning (running or waiting); New chat, switching and Send use `busy`.
- Confirmed text: 1 to 20 000 characters (`PROMPT_LENGTH` in `src/shared/ipc.ts`, as a prompt).

## Review Focus

1. A `conversation` event arriving while `formatting` / `confirm` (main broadcasts one on `addMessage`) must not reset the status to idle → store test in Task 5.
2. Stop while formatting: the late formatting result must not show a card or start a run → gate test in Task 3.
3. Double Confirm (double click) starts one run only → gate test "second confirm ignored" in Task 3.
4. Window reload while the card waits shows the card again with status `confirm` → gate `pending()` test (Task 3) and sync wiring (Task 4).
5. Edited text emptied → Run with changes disabled; never sends an empty prompt → component test in Task 6.

---

### Task 1: Shared contract

**Files:** Modify `src/shared/ipc.ts`; Test `src/shared/ipc.test.ts`

**Produces:**
- `agentStatusSchema` gains `'formatting'` and `'confirm'`.
- `busy(status: AgentStatus): boolean` = `inRun(status) || status === 'formatting' || status === 'confirm'`.
- Event `{ type: 'prompt', id: uuid, prompt: string (1..PROMPT_LENGTH), assumptions: string }`.
- `IPC.confirmPrompt = '3red:prompt:confirm'`; `confirmPromptSchema = z.strictObject({ id: z.uuid(), text: z.string().trim().min(1).max(PROMPT_LENGTH) })` (reuse the existing prompt length constant).
- Preload API type gains `confirmPrompt(id: string, text: string): Promise<void>`.

- [ ] Tests: `busy` true for running/waiting/formatting/confirm, false for idle/done/stopped/error/limit; `inRun('formatting')` false; `agentEventSchema` parses a prompt event; `confirmPromptSchema` rejects empty and over-long text.
- [ ] Run `npx vitest run src/shared` → FAIL, implement, → PASS. Commit `feat(prompt): shared prompt card contract (6.2)`.

### Task 2: Abortable formatting

**Files:** Modify `src/main/prompt/format.ts`; Test `src/main/prompt/format.test.ts`

- `formatPrompt(raw, deps & { signal?: AbortSignal })`: passes `abortController` in the options (a new `AbortController` aborted by `signal`); an already aborted or aborted-mid-run call returns `{ kind: 'error', message: 'The formatting was cancelled.' }` without calling `query` when aborted before start.
- [ ] Tests: aborted before start → query never called, cancelled error; abort during the stream → cancelled error. Commit `feat(prompt): cancel the formatting run (6.2)`.

### Task 3: Prompt gate

**Files:** Create `src/main/prompt/gate.ts`; Test `src/main/prompt/gate.test.ts`

**Produces:** `createPromptGate({ format, run, emit, newId? })` where `format(raw, signal) => Promise<FormatResult>`, `run(text) => void`, `emit(event: AgentEvent) => void`; returns `{ submit(raw): void, confirm(payload: unknown): void, cancel(): boolean, pending(): PromptEvent | null }`.

Behaviour:
- `submit`: emits status `formatting`, calls `format`. On `prompt`: keeps the event, emits it, then status `confirm`. On `noPrompt`: emits `text` then status `idle`. On `error`: emits `error` then status `idle`. A result after `cancel()` (or a later submit) is dropped.
- `confirm`: parses `confirmPromptSchema`; ignores a bad payload, no pending card or a wrong id; clears the card, then calls `run(text)`.
- `cancel()`: aborts formatting or drops the card, emits status `idle`, returns true; returns false when idle (so Stop still goes to the runner).
- [ ] Tests for each line above, plus: second confirm with the same id runs once; `pending()` returns the event while waiting and null after confirm/cancel. Commit `feat(prompt): prompt gate between the chat and the agent (6.2)`.

### Task 4: Main wiring

**Files:** Modify `src/main/conversations/controls.ts`, `src/main/index.ts`, `src/main/ipc.ts`, `src/preload/api.ts`; Tests `controls.test.ts`, `src/main/ipc.test.ts`, `src/preload/api.test.ts`

- `controls` deps: `run` renamed `submit` (raw text to the gate); `sendPrompt` refuses while `isRunning()` with `'Wait for the agent run to end before sending a new request.'` (thrown, as switching errors are), else adds the user message and calls `submit`.
- `index.ts`: gate with `format: (raw, signal) => formatPrompt(raw, { root: app.getPath('userData'), signal })`, `run: (text) => void runner.run(text)`, `emit: runner.emit` (then `controls.record` + `broadcast` happen in runner's emit). `isRunning: () => busy(runner.status())`. Stop: `questions.cancel(); if (!gate.cancel()) return runner.stop()`. `syncWindow` resends `gate.pending()`.
- `ipc.ts`: `ipcMain.handle(IPC.confirmPrompt, …)` with the sender check, calling `agent.confirmPrompt(payload)`.
- Preload `confirmPrompt(id, text)` parses `confirmPromptSchema` before invoking.
- [ ] Tests: controls refuses a send while busy and does not add a message; ipc handler refuses a foreign sender; preload sends `{ id, text }` and rejects empty text. Commit `feat(prompt): route chat requests through the prompt gate (6.2)`.

### Task 5: Renderer store

**Files:** Modify `src/renderer/src/agent/store.ts`, `src/renderer/src/main.tsx`; Test `store.test.ts`

**Produces:** state `promptCard: { id, prompt, assumptions, afterLineId: number | null, confirmed: boolean } | null`; action `confirmPrompt(text, send: (id, text) => Promise<void>)` marks confirmed, on a send error unmarks it and adds an error line.
- `prompt` event sets the card (after the last line). A new `formatting` status clears the old card; a `conversation` event clears it unless `busy(status)`, and keeps the status when `busy` (replace `inRun` there). `main.tsx` New chat disabled on `busy`.
- [ ] Tests: Review Focus 1; card set and confirmed; failed send unconfirms; chat switch clears a confirmed card. Commit `feat(prompt): prompt card state in the store (6.2)`.

### Task 6: Card, chat and status UI

**Files:** Create `src/renderer/src/chat/PromptCard.tsx` (+ test); Modify `ChatPanel.tsx`, `src/renderer/src/panel/RightPanel.tsx` / `PanelView`, `i18n/en.json`, `i18n/ru.json`, `design/ui-texts.md`

- `PromptCard` props: `{ prompt, assumptions, confirmed, onConfirm(text) }`. View: header (title, subtitle), prompt through the chat's `Markdown`, assumptions line, Confirm / Edit. Edit: textarea with the raw prompt, Run with changes (disabled when trimmed empty) / Cancel, Cmd+Enter runs, Esc cancels. Enter confirms when focus is not in a field. Confirmed: dimmed, buttons gone.
- `ChatPanel`: `running = busy(status)` for the Stop composer; `formatting` shows the typing line `chat.preparing` and hint `chat.preparingHint`; `confirm` hint `chat.confirmHint`; the card after `afterLineId`.
- Status card: `formatting` → accent pill `status.preparing`, `confirm` → amber card + pill `status.confirm`; both with `status.noRun`.
- Keys and texts exactly as the spec; RU from the approved list.
- [ ] Component tests: renders markdown and assumptions; Confirm sends the prompt as is; Edit → change → Run with changes sends the edited text; empty edit disables it; Esc leaves edit mode; confirmed hides buttons. Panel test: pills for both statuses. Commit `feat(prompt): prompt card in the chat (6.2)`.

### Task 7: e2e, roadmap, live check

**Files:** Create `e2e/prompt-card.e2e.ts`; Modify `ROADMAP.md`

- [ ] e2e: send status `confirm` + `prompt` → card visible with the prompt and both buttons; Edit → textarea; Cancel → back; status pill text `status.confirm`.
- [ ] `npm run check` and `npm run e2e` (outside the sandbox) green.
- [ ] Live: real request in the app → formatting line → card → Edit → Run with changes → agent run; CDP screenshot.
- [ ] ROADMAP 6.2 → `done (#PR)`, next task as the owner picks. Commit `docs: roadmap 6.2 done (6.2)`.
