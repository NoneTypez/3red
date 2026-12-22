# 6.2 Prompt card — design

## Intent

ADR-007: every request goes through byte-prompt. 6.1 built `formatPrompt` in main; 6.2 wires it into
the chat. The owner sees the prompt the agent will get, and confirms or edits it before the run.
Success: no agent run starts from a raw request; the owner can read and change the prompt first.

Non-goals (later tasks): byte-prompt's clarifying questions (6.3); saving the raw and the formatted
text with the conversation (6.4). Anti-goal: the raw text reaching the agent when formatting fails.

## Approaches

- **A. Main owns the pending prompt (picked by the owner).** Like the 5.4 question broker: main
  formats, keeps the card, resends it on reload, starts the run on confirm. One source of truth;
  Stop and chat switching already live in main.
- B. The renderer formats over a new invoke and keeps the card itself, then sends the confirmed
  text as today. Less main code, but a reload loses the card and main cannot refuse a raw prompt.
- C. Format inside the agent run (byte-prompt as a skill of the scene agent). Mixes the two runs
  6.1 kept apart (the formatting run has only `Skill`, ADR-005), and the card would stop a live run.

## Flow

1. The owner sends a request. Main adds it to the chat as the user message (as now) and starts
   `formatPrompt(raw, { root: userData, signal })`. Status `formatting`.
2. Result:
   - `prompt`: main keeps `{ id, prompt, assumptions }`, emits a `prompt` event and status `confirm`.
   - `noPrompt`: its text goes into the chat as an assistant message; status `idle`; no run.
   - `error`: an error line in the chat; status `idle`; the raw text is never sent (ADR-007).
3. The window shows the card under the user message. Confirm sends `{ id, text }` over IPC
   `3red:prompt:confirm`, with the text as shown or as edited (same 20 000 limit as a prompt).
   Main checks the id, drops the card and starts the agent run with that text.
4. Stop while formatting aborts the formatting run; Stop while the card waits drops the card.
   Both end in status `idle`; the user message stays.
5. A reloaded window gets the pending card again. New chat and switching are refused while
   formatting or waiting for a confirm, like during a run.

## Parts

- `src/shared/ipc.ts`: statuses `formatting` and `confirm`; `busy(status)` = `inRun` or one of
  them; event `prompt { id, prompt, assumptions }`; channel `confirmPrompt`, schema `{ id, text }`.
  `inRun` stays as it is: run time, the feed and the action log start with the agent run only.
- `src/main/prompt/gate.ts`: `createPromptGate({ format, run, emit, newId })` with `submit(raw)`,
  `confirm({ id, text })`, `cancel()`, `pending()`. It emits through `runner.emit`, so
  `runner.status()` knows the new statuses (as questions do).
- `formatPrompt` takes an optional `signal`; an abort ends the SDK run (`abortController`).
- `controls.sendPrompt` hands the raw text to the gate instead of the runner; `isRunning` and the
  renderer checks that block New chat, switching and Send use `busy`.
- Renderer: store `promptCard` (id, prompt, assumptions, the line it follows, confirmed);
  `PromptCard` in the chat per mockup B states `#formatting`, `#prompt`, `#prompt-edit`. The prompt
  shows as markdown (the chat's `Markdown`), Edit turns it into a textarea with the raw markdown.
  After a confirm the card stays dimmed until the next request or a chat switch (like a question);
  it is not saved (6.4).
- Keys: Enter confirms when focus is not in a field; Cmd+Enter runs the edited text; Esc in edit
  mode cancels the edit.

## Texts (EN owner-approved 2026-12-22)

| Key | EN |
|---|---|
| `prompt.title` | Prompt for the agent |
| `prompt.subtitle` | Check it before the run |
| `prompt.confirm` | Confirm |
| `prompt.edit` | Edit |
| `prompt.runEdited` | Run with changes |
| `prompt.cancelEdit` | Cancel |
| `prompt.enterHint` | Enter confirms |
| `prompt.cmdEnterHint` | Cmd+Enter runs |
| `chat.preparing` | Preparing the prompt |
| `chat.preparingHint` | Preparing the prompt. Stop cancels it. |
| `chat.confirmHint` | The agent starts after you confirm the prompt. |
| `status.preparing` | Preparing prompt |
| `status.confirm` | Waiting for your confirmation |

The assumptions line is byte-prompt's own text after the prompt block (it starts with
`Assumptions:` or its Russian form), shown as is: no key. RU texts go to `ru.json`
after the owner approves them in the vault table.

## Tests

- Gate unit tests: prompt / noPrompt / error paths; confirm with a stale id is ignored; a second
  submit while busy is refused; cancel aborts formatting and drops the card; pending after reload.
- `formatPrompt`: an abort ends the run and returns an error result without starting a new query.
- Store and `PromptCard` component tests: card shows, Edit, Confirm sends the edited text, dimmed
  after confirm, a `conversation` event during `formatting` / `confirm` keeps the status.
- e2e: events sent into the window (as the other e2e tests do): status `confirm` + `prompt` →
  the card, Edit, Confirm; the gate in main is covered by its unit tests.
- Live check in the app: a real request, the card, an edit, the run.

## Left to the builder

Class names; the exact dim style of a confirmed card (as `QuestionCard`).
