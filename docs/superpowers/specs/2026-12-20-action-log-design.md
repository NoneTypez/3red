# 4.9 Action log saved with the conversation — design

## Intent
After a restart the open conversation looks as it did: the scene and the action feed are back.
The scene and the messages are already stored in `<id>.json` (3.4, 3.5). Tool rows and the
stopped / failed rows live only in the renderer store and are lost on restart.

## Goals
- Every tool call of a run and the end of a stopped or failed run are appended to
  `<userData>/conversations/<id>.jsonl` (JSON Lines, ADR-006).
- Opening a conversation (start, switch, window reload) rebuilds the feed from the messages and the log.

## Non-goals
- render_view snapshots are not stored (decided in 4.6): a restored view row shows its angle, no preview.
- Errors outside a run ("wait for the run to end") are not stored: they are momentary (owner, 2026-12-20).
- Run status and the "last step" highlight are not restored: an opened conversation is idle.
- No new UI texts; `<id>.json` stays `version: 1`.

## Approaches
- **A. Main writes the log (picked by the owner).** `recordAgentEvent` already sees every run
  event; main measures run time itself from the `running` status. One owner of the data, no new
  channel; a window reload mid-run also gets its feed back. Restored times may differ from the live
  ones by a few ms.
- B. The window sends finished rows to main over a new IPC channel. Rejected: a renderer-to-main
  write channel to validate and trust, duplicates or gaps with two windows or a reload.
- A `log` field inside `<id>.json`. Rejected: ADR-006 and the roadmap fix JSONL.

## Design
- `src/shared/conversation.ts`: `logEntrySchema`, a discriminated union on `kind`:
  - `tool`: `after` (number of messages when it happened), `runMs`, `name`, optional `target`,
    `shape`, `operation`, `angle` (same limits as the `tool` agent event);
  - `stopped`: `after`, `runMs`;
  - `failed`: `after`, `runMs`, `reason` (the run's last error message, may be empty).
- `store.ts`: `appendLog(id, entry)` appends one validated line to `<id>.jsonl`;
  `loadLog(id)` reads it, skips empty and damaged lines, returns `[]` when the file is missing.
- `session.ts`: keeps the open conversation's log in memory next to it; `addLog(entry)` appends in
  memory and queues the file append behind earlier saves (the `.json` exists first, because a run
  starts with a user message). `start` / `open` load the log with the conversation;
  `log()` returns it, already set when `onConversation(conversation)` fires.
- `controls.ts`: `record` turns events into entries for the run's conversation: `status running`
  starts the clock, `tool` → `tool` entry, run `error` messages are remembered, `status stopped` /
  `error` → `stopped` / `failed` entry with the last error as reason (as the renderer does).
- IPC: the `conversation` agent event gets `log`. The renderer store rebuilds `lines`: messages in
  order, each log entry placed after message number `after`, entries in file order.

## Calls made by Claude (correctable)
- Order by `after` (message count), not by time: messages and tool calls can share a millisecond.
- In-run errors other than the last one (shown live as error rows) are not stored.
- A damaged log line is skipped; the conversation still opens.

## Checks
- Unit: store append/load (missing file, damaged line), session addLog + open, controls event → entries,
  renderer rebuild order; `npm run check`; `npm run e2e`; live restart over CDP.
