# 5.2 Main agent status — design

## Intent
The main agent's status is always visible and covers every state of mockup B: Ready, Running, Waiting for
your answer, Done, Stopped, Error, Limit reached. 3.7 already shows five of them; this task adds the last two.

## Goals
- `waiting`: the state and its look now; nothing sends it until 5.4 (agent questions via `canUseTool`).
- `limit`: sent now, when a run ends after a `limit` event with status `rejected`.
- Reducer test and a live check during a run.

## Non-goals
- The limit bar, warning threshold and reset time (5.5); the chat system line `chat.limitReached` (5.5).
- Subagents (5.3); the question card (5.4).
- New UI texts: `status.waiting` and `status.limitReached` are already approved (2.5b).

## Approaches
1. **Main decides (picked).** The runner remembers a `rejected` limit event in the run and ends it with
   status `limit` unless the owner stopped it. The status survives a window reload because main re-sends
   the last status, and 5.4 will send `waiting` from main the same way.
2. Renderer store derives `limit` from the `limit` event. Main unchanged, but a reload shows Error instead of
   Limit reached, and status logic lives in two places.

Owner picked 1 (2026-12-21).

## Design
- `agentStatusSchema` gets `waiting` and `limit` (7 values).
- One helper `inRun(status)` (`running` or `waiting`) replaces the five `status === 'running'` checks:
  the chat switch lock in `main.tsx`, the Stop button in `ChatPanel`, the store's conversation event,
  `isRunning` in `src/main/index.ts` and the action log in `controls.ts` (which also logs `limit` as failed). While waiting the run timer keeps going and Stop works.
- Runner: a `limit` event with `status: 'rejected'` during a run sets a flag; at the end the status is
  `stopped` if stopping, else `limit` if the flag is set and the run failed, else `done` / `error`. A run
  that succeeds stays `done`: with extra usage on, the SDK can report `rejected` and still answer (review r1).
- Store: `waiting` does not end the run; `limit` ends it like `error` (a `failed` feed line with the SDK's
  reason, if any).
- Status card per mockup B: `waiting` = amber pill (`.pill.amb`) on the amber card (`.wait`); `limit` = red
  pill on the red card (`.bad`), as for `error`. Colours from `DESIGN.md` tokens only.

## Tests
- Runner: rejected then failed result -> `limit`, rejected then success -> `done`; rejected then stop -> `stopped`; `allowed_warning` -> unchanged.
- Store: `waiting` keeps the run open (timer, first line id); `limit` closes it with a `failed` line.
- Panel: pill text, `data-status` and card style for both.
- Live: a normal run still goes Running -> Done in the built app (`limit` and `waiting` cannot be triggered live).

## Left to the builder
Exact Tailwind classes for the amber card, taken from the mockup and the tokens.
