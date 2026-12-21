# 5.3 Subagent list — design

## Intent
The owner sees the main agent's subagents: who started, what each is doing now, how each ended
(done / failed / stopped). Until now the app agent had no subagents at all (`tools: []`).

## Goals
- The app agent gets one subagent, `builder`, with every scene tool and nothing else.
- A Subagents tab in the feed card (mockup B): name, status pill, current step, time; a running count.
- Tests on the recorded `subagent-run.jsonl`; a live run where the agent calls the builder.

## Non-goals
- Stopping subagents (5.6), agent questions (5.4), limits (5.5).
- Saving the list with the conversation (owner, 2026-12-21: lives until the next run or chat switch).
- A queue: the SDK reports none, so `Queued` / `Starts after` are not shown (owner).

## Approaches (current step)
1. **Tool calls carry their parent (picked).** The SDK marks a subagent's messages with
   `parent_tool_use_id` = the `Agent` call that started it. The `tool` event carries it as
   `parentToolUseId`; a subagent's step is its last tool line, with its target ("add box Strap R").
2. SDK `task_progress`: no event change, but only the tool name, no target, and less often.

## Design
- **Main.**
  - `agentOptions`: `tools: ['Agent']` (the only built-in tool) and `agents.builder` with
    `tools: SCENE_TOOL_NAMES`, so it cannot start subagents of its own.
  - `sceneToolsOnly` also allows `Agent` when `input.subagent_type === 'builder'`. This refuses built-in
    agent types (general-purpose and others), so subagents are exactly the ones decided here.
  - `toEvents`: a message with `parent_tool_use_id` gives `tool` events with `parentToolUseId`. Its text
    blocks give nothing: a subagent's words are not the agent's reply in the chat.
  - The action log stores tool calls without `parentToolUseId` (its schema is unchanged).
  - The system prompt gets one rule for when to hand work to the builder (text shown to the owner first:
    the prompt is owner-approved).
- **Renderer store.**
  - `subagents`: rows `{ taskId, toolUseId, name, status, startedAt, endedAt?, stepLineId? }`.
  - A row is added on a `task` event whose `toolUseId` is an `Agent` tool line of the running run; other
    unknown task ids are ignored (ambient tasks, 5.1). `name` = the task description.
  - Later `task` events update the status (`completed` -> done, `failed` -> error, `stopped`).
  - A tool line whose `parentToolUseId` is a row's `toolUseId` becomes that row's step.
  - Cleared when a run starts and on a conversation event. At the run's end a row still running
    becomes stopped (no more events will come for it).
- **Panel.**
  - Feed card header: two tabs, Feed and Subagents with a count badge (mockup B `.tabs`). Feed is shown
    first; the owner switches.
  - Subagents tab: right of the tabs the running count. Rows: name, pill (status texts that exist), step
    (same words as the feed row), time (ticking while running).
- **New texts (owner approves before merge):** `subagents.running_*` ("{{count}} running"), `subagents.empty`
  for an empty tab, `feed.tools.agent` for the main agent's `Agent` row (now it shows a raw "Agent").

## Tests
- `toEvents` on `subagent-run.jsonl`: subagent tool event carries `parentToolUseId`; subagent text dropped.
- `sceneToolsOnly`: `Agent` with builder allowed, with general-purpose / missing type denied.
- `agentOptions`: `tools: ['Agent']`, builder has only scene tools.
- Store: add on a matching Agent line, ignore unknown ids, step from the child tool, status mapping,
  cleared on new run / conversation, running -> stopped at run end.
- Panel: tabs, badge, count, rows.
- Live: a prompt that makes the agent use the builder; the tab shows it Running, then Done.

## Left to the builder
Tab keyboard handling details (a plain `role="tablist"` with two buttons is enough).
