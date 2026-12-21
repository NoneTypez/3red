# 5.6 Stop halts the agent and its subagents — design

## Intent
When the owner presses Stop, the agent and every running subagent (the `builder`, started through the Agent
tool) stop changing the scene, and the window shows it: status pill and subagent rows go to Stopped, as in
mockup B (`#stopped`, `#subagents`).

## Finding (spike, 2026-12-21)
A scratch script ran the real Agent SDK 0.3.350 with a `builder` subagent adding ten cubes through a stand-in
scene tool (1.5 s per call) and called `interrupt()` on the subagent's second tool call. The SDK at once sent
`task_updated`, `task_notification` with status `stopped` and an `error_during_execution` result; the second
call's handler never ran, and no tool call came in the 15 s after the stop. So `interrupt()` already halts a
foreground subagent; the 3 s timeout + `close()` (1.8a) covers an interrupt that hangs.

The window already handles it: the runner ends the run as `stopped` (`src/main/agent/run.ts`), the store maps
`task_notification stopped` and any still-running row to `stopped` at run end
(`src/renderer/src/agent/store.ts`, 5.3), the Subagents tab shows the Stopped pill, and the chat and feed show
the stopped lines (1.8b, 3.6, 3.7).

## Goals
- Prove the full stop path with tests built on a real recording: a run stopped while the builder works.
- e2e: after a stop during a subagent, the status pill, the subagent row pill and the feed show stopped, and
  the "N running" counter is gone.
- Live check in the app with a real builder run and Stop.

## Non-goals
- A guard that refuses scene tools after Stop (rejected below).
- Marking in the feed a tool call that was requested but never ran because of the stop (existing since 1.8;
  belongs to the deferred "refused-call mark" task).
- The chat limit line and closed composer of `#limit` (separate task).

## Approaches (owner picked 1)
1. **Tests and verification only.** Record a stopped-subagent fixture, test main and the store on it, add an
   e2e, run it live. Product code changes only if a test finds a gap.
2. Also refuse scene tools in `canUseTool` once Stop is pressed. Extra code for a case the spike did not show;
   the timeout + `close()` already ends a run that does not stop.

## Design
- `scripts/record-agent-events.ts`: new scenario `stopped-subagent-run`: the builder adds several cubes, the
  script interrupts on the builder's second tool call; written to
  `src/main/agent/fixtures/stopped-subagent-run.jsonl` with the existing trimming.
- `src/main/agent/run.test.ts`: replaying that fixture with a stop at the same point ends with a `task` event
  of status `stopped` and status `stopped`, with no error line.
- `src/renderer/src/agent/store.test.ts`: the fixture's events (through `toEvents`) leave the subagent row
  `stopped` with an end time, and a stopped line in the chat.
- e2e (`e2e/stop.e2e.ts`): events sent to the window like the other e2e tests (running, Agent call,
  task started, a subagent tool call, task stopped, status stopped); checks the pills, the feed row
  `stopped`, and that the running counter is gone.
- Live: `npm run build`, the app outside the sandbox over CDP, a prompt that hands a part to the builder,
  Stop while the builder works; screenshot of the status card and the Subagents tab; no scene change after.

## Left to the builder
- Exact prompt for the recording and for the live run; how many cubes.
