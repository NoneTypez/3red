# Action log saved with the conversation (4.9) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tool rows and stopped / failed rows of the feed survive a restart, stored as `<id>.jsonl` next to `<id>.json`.

**Architecture:** Main writes the log: `createConversationControls.record` turns run events into log entries, the session keeps them in memory and appends them to the file after earlier saves; the `conversation` agent event carries the log and the renderer store rebuilds its lines from messages + log.

**Tech Stack:** TypeScript, zod 4, node:fs/promises, zustand, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-20-action-log-design.md`

## Global Constraints
- File: `<userData>/conversations/<id>.jsonl`, one JSON object per line, `\n` after each.
- `<id>.json` stays `version: 1`; no new UI texts; no new IPC channel.
- Snapshots (`png`, `toolUseId`) are never written to the log.
- Errors outside a run are not logged; inside a run only the last error is kept, as the `failed` reason.
- Code, comments, commits in English.

## Review Focus
- A log line that is not JSON or fails the schema (crash while appending): skipped, other lines and the conversation load. Test in Task 1.
- Old conversations without a `.jsonl`: open with an empty log. Test in Task 1 (`loadLog` → `[]`) and Task 2.
- Stopped run with no tool call: one `stopped` row after the user message. Test in Task 3.
- A new chat after a conversation with a log starts with an empty log (no leak between chats). Test in Task 2.
- Log entries whose `after` is larger than the message count (messages file older than the log): placed at the end, not dropped. Test in Task 4.

---

### Task 1: Log entry schema and store append / load

**Files:**
- Modify: `src/shared/conversation.ts`, `src/main/conversations/store.ts`
- Test: `src/shared/conversation.test.ts`, `src/main/conversations/store.test.ts`

**Interfaces:**
- Produces: `logEntrySchema`, `type LogEntry` in `src/shared/conversation.ts`:
  - `{ kind: 'tool', after: int >= 0, runMs: int >= 0, name: string min 1, target?: string 1..TARGET_LENGTH, shape?: PrimitiveKind, operation?: BooleanOperation, angle?: ViewAngle }`
  - `{ kind: 'stopped', after, runMs }`
  - `{ kind: 'failed', after, runMs, reason: string }`
  (strict objects; reuse `primitiveKinds`, `booleanOperations`, `viewAngles`, `TARGET_LENGTH` from where the `tool` agent event takes them — move `TARGET_LENGTH` to `conversation.ts` if importing ipc.ts would be circular, and re-export it from ipc.ts.)
- Produces: on `ConversationStore`: `appendLog(id: string, entry: LogEntry): Promise<void>`, `loadLog(id: string): Promise<LogEntry[]>`.

- [ ] Step 1: tests — schema accepts each kind, rejects `png` / unknown keys and negative `runMs`. Store: `appendLog` twice then `loadLog` returns both in order; `loadLog` of an id without a file returns `[]`; a file with a garbage line and an empty line between two valid lines returns the two valid ones; `list()` still ignores `.jsonl` files; invalid id throws in both.
- [ ] Step 2: run `npx vitest run src/shared/conversation.test.ts src/main/conversations/store.test.ts` → FAIL.
- [ ] Step 3: implement. `appendLog`: validate, `mkdir` dir, `appendFile(<id>.jsonl, JSON.stringify(entry) + '\n')`. `loadLog`: ENOENT → `[]`, split on `\n`, `safeParse(JSON.parse)` per line inside try, keep the valid ones.
- [ ] Step 4: same command → PASS.
- [ ] Step 5: commit `feat(conversations): action log entries stored as JSON Lines (4.9)`.

### Task 2: Session keeps and loads the log

**Files:**
- Modify: `src/main/conversations/session.ts`
- Test: `src/main/conversations/session.test.ts`

**Interfaces:**
- Consumes: `appendLog`, `loadLog`, `LogEntry` (Task 1).
- Produces: on `ConversationSession`: `log(): readonly LogEntry[]` (the open conversation's log), `addLog(entry: Omit<LogEntry, 'after'>)` — the session fills `after` with `current().messages.length`. `onConversation` signature unchanged; the log is set before `onConversation` fires.

- [ ] Step 1: tests — `addLog` after a message, then `idle()`, then a fresh session `start()` → `log()` equals the entry with `after: 1`; `newChat()` → `log()` is `[]`; `open(id)` loads that conversation's log; `log()` is already the loaded one inside the `onConversation` callback; an `appendLog` failure goes to `onSaveError` and the next save still runs.
- [ ] Step 2: run `npx vitest run src/main/conversations/session.test.ts` → FAIL.
- [ ] Step 3: implement: a `log` array next to `current`; `addLog` pushes and chains `store.appendLog` on the `saving` promise (same `.catch(deps.onSaveError)`); `start`/`open` load conversation and log together before `show`; `fresh()` paths reset the log.
- [ ] Step 4: same command → PASS.
- [ ] Step 5: commit `feat(conversations): session keeps the open conversation's action log (4.9)`.

### Task 3: Controls turn run events into log entries; IPC carries the log

**Files:**
- Modify: `src/main/conversations/controls.ts`, `src/shared/ipc.ts`, `src/main/index.ts`
- Test: `src/main/conversations/controls.test.ts`, `src/shared/ipc.test.ts`

**Interfaces:**
- Consumes: `session.addLog`, `session.log()` (Task 2).
- Produces: `createConversationControls` gets dep `now: () => number` (ms). The `conversation` agent event gets `log: z.array(logEntrySchema).readonly()` (required). `index.ts` sends `log: session.log()` in both places it sends `conversation`, and passes `now: Date.now`.

Rules inside `record`, only for the run's own conversation (as today): `status running` → start = `now()`, errors = []; `tool` → `addLog({ kind: 'tool', runMs: now() - start, name, target?, shape?, operation?, angle? })` (no `toolUseId`); `error` during a run → remember; `status stopped` → `stopped` entry; `status error` → `failed` entry, `reason` = last remembered error or `''`; `status done` → no entry; any end clears start. Events before a `running` status give no log entry.

- [ ] Step 1: tests — run with two tool events (fake clock 0, 120, 450) then `done` → two `tool` entries with `runMs` 120 and 450 and no end entry; `running` then `stopped` at 900 → one `stopped` entry `runMs: 900`; two errors then `status error` → one `failed` entry with the second message; a tool event of a run started in another conversation is not logged; ipc schema accepts `conversation` with `log` and rejects one without it.
- [ ] Step 2: run `npx vitest run src/main/conversations/controls.test.ts src/shared/ipc.test.ts` → FAIL.
- [ ] Step 3: implement as above; update `index.ts`.
- [ ] Step 4: same command → PASS; `npm run typecheck` → exit 0.
- [ ] Step 5: commit `feat(conversations): record tool calls and run ends in the action log (4.9)`.

### Task 4: Renderer rebuilds the feed from messages and log

**Files:**
- Modify: `src/renderer/src/agent/store.ts`
- Test: `src/renderer/src/agent/store.test.ts`; fix every other `type: 'conversation'` fixture to carry `log: []`.

**Interfaces:**
- Consumes: `conversation` event `log` (Task 3).

`case 'conversation'`: lines = for each message index i (0..n): the log entries with `after === i` in file order, after message i-1; entries with `after > n` at the end. `tool` → `kind: 'tool'`, `text: name`, `runMs`, `target`, `shape`, `operation`, `angle`; `stopped` → `kind: 'stopped'`, `text: ''`, `runMs`; `failed` → `kind: 'failed'`, `text: reason`, `runMs`.

- [ ] Step 1: tests — messages [user, assistant] and log [tool after 1, tool after 1, stopped after 2] → kinds `user, tool, tool, text, stopped` with names and `runMs`; an entry with `after: 9` lands last; a render_view entry keeps `angle` and has no `snapshot`.
- [ ] Step 2: run `npx vitest run src/renderer/src/agent/store.test.ts` → FAIL.
- [ ] Step 3: implement.
- [ ] Step 4: `npm run check` → exit 0.
- [ ] Step 5: commit `feat(feed): rebuild the feed from the saved action log (4.9)`.

### Task 5: e2e restart and live check

**Files:**
- Create: `e2e/action-log.e2e.ts`

- [ ] Step 1: test — `freshUserData()`, write `conversations/<id>.json` (one user message, a box in the scene) and `<id>.jsonl` (one `add_primitive` tool entry, target `Crate`, shape `box`, then a `stopped` entry), `launchApp`, expect the feed to show the add row with `Crate` and the stopped row; close; launch again on the same dir and expect the same rows.
- [ ] Step 2: `npm run e2e` outside the sandbox → all pass.
- [ ] Step 3: live: `npm run build`, run the app with CDP, prompt the agent, quit, start again, screenshot the feed (RU and EN not needed: no new texts).
- [ ] Step 4: commit `test(e2e): feed rows survive a restart (4.9)`.
