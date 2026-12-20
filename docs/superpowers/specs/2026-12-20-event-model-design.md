# 5.1 Event model — design

## Intent
Turn the Agent SDK message stream into one clear stream of app events, so that 5.2 (agent status),
5.3 (subagent list) and 5.5 (limit meter) build on events instead of raw SDK messages, and so that
refused tool calls stop being invisible (today `toEvents` drops every `user` message with a `tool_result`).

## Goals
- New `AgentEvent` types in `src/shared/ipc.ts` (zod), produced in main from SDK messages:
  - `task` — one type for `task_started`, `task_progress`, `task_updated`, `task_notification`:
    task id, phase, description, short progress summary, final status; `ambient` tasks are dropped where the SDK marks them
    (start and notification), so consumers ignore task ids they have not seen start;
  - `limit` — `rate_limit_event`: status, reset time, utilization of the five-hour and seven-day windows;
  - `usage` — from `result`: cost (an estimate) and duration;
  - `toolResult` — `toolUseId`, whether the call was refused (`is_error`), and the refusal text, capped.
  Exact fields are fixed against the recorded logs, not from memory.
- The mapping is a pure function in `src/main/agent/events.ts`; `run.ts` keeps running and stopping.
  Existing behaviour (text, tool, error events; stop handling) is unchanged.
- Unit tests feed recorded `.jsonl` logs line by line into the mapping and check the events.

## Non-goals
- No UI change: the renderer store ignores the new types until 5.2, 5.3 and 5.5 show them.
- The agent does not get the subagent tool; ADR-005 is untouched. Subagents in the app come with 5.3.
- No refused-call mark in the feed (a separate later task, owner's call in 4.6).
- The action log (`.jsonl`, 4.9) does not store the new events.
- No derived state in main (subagent list, current limit): that is 5.2/5.3/5.5.

## Anti-goals
- Committing the owner's private data: the recorded logs keep only the messages the tests need; paths,
  plugin lists, `memory_paths` and the `init` message are left out.

## Constraints
- Recording needs the owner's Claude Code login and runs outside the Bash sandbox; it costs some limit.
- To get real `task_*` messages, only the recording script enables the subagent tool; the app does not.
- Every event still passes `agentEventSchema.parse` in `src/main/ipc.ts` before it reaches the window.

## Approaches
1. **Separate pure module (picked by the owner).** `events.ts` maps one SDK message to events; tests run
   on logs directly. Slightly more code moved out of `run.ts`.
2. Extend `toEvents` in place: smaller diff, but `run.ts` grows and log tests need a fake runner.
3. Derived state in main right away: takes over 5.2/5.3/5.5 work, bigger PR.

## Decided by the owner
- Record logs anew with a script (spike 1.1's `spike.jsonl` is gone and had no tools or tasks).
- 5.1 is the event model only; subagents for the agent come later.
- Add the tool-result event, without a feed mark.
- Separate module.
- Drop the `session` event (2026-12-20, after recording): the SDK sends `session_state_changed` only
  with the undocumented env var `CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS=1`; the runner already knows
  running/done, and "waiting for an answer" comes with 5.4.

## Left to the builder
- Event field names and caps (refusal text length), checked against the recorded logs.
- Where fixtures live (`src/main/agent/fixtures/` is the default) and how the recording script trims them.
- Whether `task_updated` without a status change produces an event.
