# 5.4 Agent questions — design

## Intent
When a choice belongs to the owner (what kind of lock should the chest have?), the agent asks instead of
guessing and building the wrong thing. The question shows in the chat as an option card (mockup B,
`#waiting`); the owner's answer goes back to the agent, which goes on in the same run.

## Goals
- The main agent can call the built-in `AskUserQuestion`; the run waits; status `waiting` (amber pill,
  built in 5.2) until the owner answers.
- Card per mockup B: question, options as numbered buttons; a click or keys 1–4 pick; text typed in the
  composer + Enter is a free answer.
- Stop while waiting ends the run as `stopped`.
- Verify: `canUseTool` test, runner/store/view tests, live run in Electron.

## Non-goals
- Questions from the `builder` subagent (the SDK does not offer `AskUserQuestion` to subagents; its tools
  stay scene-only).
- Saving questions and answers in the conversation history (tool lines are not saved either); the action
  log gets the `ask` row as any other tool row.
- Option `preview` content (mockups, code): not shown.
- New UI texts: `chat.waitingHint`, `chat.replyPlaceholder`, `status.waiting`, `feed.ask` are approved (2.5b).

## Anti-goals
- Any other built-in tool reaching the agent (ADR-005): `AskUserQuestion` is added by name only.
- A run that hangs forever after a stop or a closed window.

## Approaches
1. **Answer inside `canUseTool` (picked).** The SDK routes `AskUserQuestion` through `canUseTool`; main
   holds the promise until the window answers, then returns `allow` with
   `updatedInput: { questions, answers }` (question text → answer; several picks joined by ", "). One run,
   the agent keeps its context.
2. Deny the tool, show the question, send the answer as the next prompt. No waiting in main, but each prompt
   is a new run without memory (4.2), so the agent would lose its plan.
3. A custom MCP `ask` tool. Same waiting as 1, but duplicates a built-in tool the model already knows.

Owner approved 1 with the design below (2026-12-21).

## Design
### Main
- `agentOptions`: `tools: ['Agent', 'AskUserQuestion']`.
- `permissions.ts`: the static `sceneToolsOnly` becomes `toolPolicy({ ask })`, `ask(questions, signal)`
  returning the answers. For `AskUserQuestion` the input is checked with zod (1–4 questions, 2–4 options,
  label/description strings, `multiSelect` optional); a bad input is denied with a message. An aborted
  signal (stop) → `deny` with `interrupt: true`. Everything else unchanged.
- One pending question at a time in main (`src/main/agent/questions.ts`): emits an agent event
  `question { id, questions }` and status `waiting`; an answer over a new IPC channel `3red:agent:answer`
  (sender check, zod: id + one answer string per question, max `SDK_TEXT_LENGTH`) resolves it and emits
  status `running`. A late or unknown id is ignored. The pending question is re-sent with the status when a
  window loads (as the status is today), so a reload keeps the card.
- Stop: the runner aborts the pending question first, then interrupts as today.

### Window
- Store: `question` (id, questions, current index, picks so far, `answered` flag); cleared on a new run
  and a chat switch. Answers are sent once every question has one.
- Card (`ChatView`, under the last assistant block): amber per mockup B; several questions shown one
  after another (the next appears when the current one is answered). Option = button with key number and
  label; the description as a muted second line (my call: the SDK requires it and it helps the choice).
  `multiSelect`: buttons toggle (`aria-pressed`), keys toggle, Enter with an empty composer sends the
  picks (my call: no new "Send" text needed).
- Composer while waiting: placeholder `chat.replyPlaceholder`, hint `chat.waitingHint`; Enter with text =
  free answer to the current question.
- After the answer the card stays, dimmed, the picked options marked; no new text.
- Feed: tool name `AskUserQuestion` → row `feed.ask`, amber while waiting.

### Agent prompt
- `SCENE_SYSTEM_PROMPT` gets a short "Ask" rule: ask only when the choice is the owner's, one question with
  one choice per call. The wording is shown to the owner in the PR (as the 4.10 prompt was).

## Left to the builder
- Exact zod shapes and file split; how the card reads keys (window keydown while waiting, ignored inside
  the composer).
