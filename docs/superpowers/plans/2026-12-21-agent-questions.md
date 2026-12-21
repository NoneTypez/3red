# Agent Questions (5.4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The main agent asks the owner with the built-in `AskUserQuestion`; the window shows an option card, the answer goes back inside the same run, status `waiting` meanwhile.

**Architecture:** `canUseTool` gets the question, main's question broker (`questions.ts`, shaped like `view-requests.ts`) sends a `question` agent event and status `waiting`, then waits for `3red:agent:answer`; the policy returns `allow` with `updatedInput: { questions, answers }`. The renderer store holds the question; `ChatView` draws the card.

**Tech Stack:** Electron 45, @anthropic-ai/claude-agent-sdk 0.3.350, zod 4, React 19 + zustand 5, Tailwind 4, Vitest 5.

**Spec:** `docs/superpowers/specs/2026-12-21-agent-questions-design.md`

## Global Constraints
- Load `ponytail` and `karpathy-guidelines` before coding. Code, comments, commits in English.
- ADR-005: only `AskUserQuestion` is added to `tools`; every other built-in stays denied.
- No new UI texts. Use only `chat.waitingHint`, `chat.replyPlaceholder`, `status.waiting`, the feed ask text.
- Colours and sizes from DESIGN.md tokens (`src/renderer/src/styles/app.css`); card per `design/mockup-b.html:65-68,180-185`.
- SDK answer format: `answers: Record<questionText, string>`; several picks joined by `", "`.
- `npm run check` passes after every task.

## Review Focus
- Stop while waiting: the run must end `stopped`, not hang (Task 2 test `cancel rejects the pending ask`, Task 4 runner wiring).
- Window reload while waiting: card and `waiting` come back (Task 4 `syncWindow` re-sends `pending()`).
- Answer for a stale id (after stop or a new run): ignored, no status change (Task 2 test).
- Number keys while typing in the composer must type, not pick (Task 6 test).
- Bad `AskUserQuestion` input (0 or 5 questions, 1 option): denied with a message, no card (Task 3 test).

---

### Task 1: Shared contract — question event, answer channel, preload

**Files:**
- Modify: `src/shared/ipc.ts`, `src/preload/api.ts`
- Test: `src/main/ipc.test.ts` (schemas), `src/preload/api.test.ts`

**Interfaces:**
- Produces in `src/shared/ipc.ts`:
  - `questionsSchema`: array 1–4 of `{ question: string(1..SDK_TEXT_LENGTH), header: string, options: array 2–4 of { label: string(1..), description: string }, multiSelect?: boolean }`; plain `z.object` (not strict) for SDK input so `preview` is accepted and dropped by the parse.
  - `type AgentQuestion = z.infer<typeof questionsSchema>[number]`
  - agent event `{ type: 'question', id: string(uuid), questions: AgentQuestion[] }` in `agentEventSchema`.
  - `IPC.answer = '3red:agent:answer'`; `answerSchema = z.strictObject({ id: z.string().uuid(), answers: z.array(z.string().trim().min(1).max(SDK_TEXT_LENGTH)).min(1).max(4) })`.
  - `ThreeRedApi.answer(id: string, answers: string[]): Promise<void>`.

- [ ] Step 1: tests — `questionsSchema` accepts one question with 2 options and drops `preview`; rejects 0 and 5 questions, 1 and 5 options. `agentEventSchema` accepts a `question` event. `answerSchema` rejects an empty answer and a non-uuid id. Preload `answer` invokes `IPC.answer` with the parsed payload and throws on an empty answer.
- [ ] Step 2: run `npx vitest run src/main/ipc.test.ts src/preload/api.test.ts` → FAIL.
- [ ] Step 3: implement the schemas, channel and `answer` in `createThreeRedApi`.
- [ ] Step 4: same run → PASS; `npm run typecheck` (store `apply` switch may need a `case 'question': return` placeholder until Task 5).
- [ ] Step 5: commit `feat(ipc): question event and answer channel (5.4)`.

### Task 2: Main question broker

**Files:**
- Create: `src/main/agent/questions.ts`, `src/main/agent/questions.test.ts`

**Interfaces:**
- Consumes: Task 1 schemas.
- Produces:
  ```ts
  export function createQuestions(deps: { emit(event: AgentEvent): void; newId?: () => string }): {
    /** Shows the questions and waits; resolves one answer per question; rejects when signal aborts or cancel() runs. */
    ask(questions: AgentQuestion[], signal: AbortSignal): Promise<string[]>
    /** Window's answer (unknown payload); malformed, unknown, stale ids or wrong answer count ignored. */
    answer(payload: unknown): void
    /** The question event to re-send to a reloaded window, or null. */
    pending(): Extract<AgentEvent, { type: 'question' }> | null
    /** Rejects the pending ask (stop). */
    cancel(): void
  }
  ```
- One pending question at a time; a second `ask` while one is pending rejects at once.

- [ ] Step 1: tests — `ask` emits `question` then `status: waiting`; `answer({id, answers:['Padlock']})` resolves `['Padlock']` and emits `status: running`, `pending()` becomes null; wrong id / wrong count / malformed → nothing happens, still pending; `signal.abort()` rejects and clears pending, no status emitted; `cancel()` same; answer after cancel ignored.
- [ ] Step 2: `npx vitest run src/main/agent/questions.test.ts` → FAIL.
- [ ] Step 3: implement.
- [ ] Step 4: PASS.
- [ ] Step 5: commit `feat(agent): question broker in main (5.4)`.

### Task 3: Tool policy and options

**Files:**
- Modify: `src/main/agent/permissions.ts`, `src/main/agent/options.ts`
- Test: `src/main/agent/permissions.test.ts`, `src/main/agent/options.test.ts`

**Interfaces:**
- Consumes: `ask` from Task 2, `questionsSchema` from Task 1.
- Produces: `export function toolPolicy(deps: { ask(questions: AgentQuestion[], signal: AbortSignal): Promise<string[]> }): CanUseTool` (replaces `sceneToolsOnly`; scene tools and Agent unchanged). `AgentOptionsDeps` gains `ask` (same type); `agentOptions` sets `tools: ['Agent', 'AskUserQuestion']`, `canUseTool: toolPolicy({ ask })`.
- `AskUserQuestion`: parse `input.questions`; fail → `deny` with message `AskUserQuestion needs 1-4 questions with 2-4 options each.`; ask → `allow` with `updatedInput: { questions: parsed, answers: Object.fromEntries(questions[i].question → answers[i]) }`; ask rejects → `deny`, message `The owner stopped the run.`, `interrupt: true`.

- [ ] Step 1: tests — existing `sceneToolsOnly` tests moved to `toolPolicy({ ask })`; AskUserQuestion allowed with `answers` keyed by question text; bad input denied and `ask` not called; rejected ask → deny with `interrupt: true`; `Bash` still denied; options test expects `tools` to equal `['Agent', 'AskUserQuestion']`.
- [ ] Step 2: `npx vitest run src/main/agent/permissions.test.ts src/main/agent/options.test.ts` → FAIL.
- [ ] Step 3: implement; keep the comment on why canUseTool alone is not enough.
- [ ] Step 4: PASS.
- [ ] Step 5: commit `feat(agent): AskUserQuestion goes through the tool policy (5.4)`.

### Task 4: Wiring in main

**Files:**
- Modify: `src/main/agent/run.ts`, `src/main/ipc.ts`, `src/main/index.ts`
- Test: `src/main/agent/run.test.ts`, `src/main/ipc.test.ts`

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces: `createAgentRunner` returns also `emit(event: AgentEvent): void` (its wrapped emit, so `waiting`/`running` from the broker update `runner.status()`). `registerAgentIpc` handles `IPC.answer` with the sender check and calls a new `AgentControls.answer(payload: unknown)`.
- `index.ts`: `const questions = createQuestions({ emit: (e) => runner.emit(e) })`; `agentOptions({ sceneServer, ask: questions.ask })`; `stop: () => { questions.cancel(); return runner.stop() }`; `answer: questions.answer`; `syncWindow` sends `questions.pending()` after the status when not null. `controls.record` already ignores unknown event types (check `src/main/conversations/controls.ts:31`).

- [ ] Step 1: tests — runner: an event passed to `runner.emit({type:'status',status:'waiting'})` makes `status()` return `waiting`; ipc: `IPC.answer` from a foreign frame throws, from the app frame calls `answer(payload)`.
- [ ] Step 2: `npx vitest run src/main/agent/run.test.ts src/main/ipc.test.ts` → FAIL.
- [ ] Step 3: implement.
- [ ] Step 4: PASS; `npm run typecheck`.
- [ ] Step 5: commit `feat(agent): wire agent questions in main (5.4)`.

### Task 5: Renderer store

**Files:**
- Modify: `src/renderer/src/agent/store.ts`
- Test: `src/renderer/src/agent/store.test.ts`

**Interfaces:**
- Consumes: `question` event (Task 1), `window.threeRed.answer`.
- Produces on `AgentState`:
  ```ts
  question: {
    id: string; questions: readonly AgentQuestion[]
    index: number                  // current question
    picks: readonly number[]       // option indexes picked for the current question (multiSelect)
    answers: readonly string[]     // answers so far
    chosen: readonly (readonly number[])[]  // picked options per answered question, for the dimmed card
    answered: boolean
  } | null
  pick(option: number, send: (id: string, answers: string[]) => Promise<void>): void
  answerText(text: string, send: ...same): void
  submitPicks(send: ...same): void   // multiSelect: joins picked labels with ', '
  ```
- Single-select `pick` answers the current question; multiSelect `pick` toggles. After the last answer: `answered: true` and `send(id, answers)` once. `question` cleared by `send` of a new prompt and by a `conversation` event; kept (dimmed) after the run ends. A send failure goes to the store's error line as other IPC failures do.

- [ ] Step 1: tests — question event sets state; single pick on 1 of 1 sends `['Padlock']` once and sets `answered`; 2 questions: first pick moves `index` to 1, nothing sent yet; multiSelect toggle twice removes; `submitPicks` sends `'Hasp, Padlock'`; `answerText` answers current; actions after `answered` do nothing; new prompt clears.
- [ ] Step 2: `npx vitest run src/renderer/src/agent/store.test.ts` → FAIL.
- [ ] Step 3: implement.
- [ ] Step 4: PASS.
- [ ] Step 5: commit `feat(ui): question state in the store (5.4)`.

### Task 6: Question card, composer, feed row

**Ask the owner which design skill first (taste, then impeccable); load only the chosen one.**

**Files:**
- Create: `src/renderer/src/chat/QuestionCard.tsx`
- Modify: `src/renderer/src/chat/ChatPanel.tsx`, `src/renderer/src/panel/feed.ts`, `src/renderer/src/panel/RightPanel.tsx`, `src/renderer/src/i18n/en.json`, `ru.json`, `design/ui-texts.md`
- Test: `src/renderer/src/chat/ChatPanel.test.tsx`, `src/renderer/src/panel/feed.test.ts`, `src/renderer/src/panel/RightPanel.test.tsx`

**Interfaces:**
- Consumes: store `question`, `pick`, `answerText`, `submitPicks` (Task 5).
- `ChatView` gets props `question`, `onPick(option)`, `onAnswerText(text)`, `onSubmitPicks()`. While `status === 'waiting'` and the question is not answered: submit with text → `onAnswerText`; Enter with empty text on a multiSelect question → `onSubmitPicks`; hint `chat.waitingHint`. Keys `1`–`4` on `window` pick, unless the event target is the textarea or an input.
- Card: amber `.ask` box, question in 600 weight, option buttons 36 px tall with `<kbd>` number, description as a muted second line (button grows). Shows questions up to `index` (answered ones dimmed with picked options marked by `aria-pressed`); after `answered` the whole card is dimmed and buttons disabled. Rendered after the chat blocks.
- Feed: move dictionary key `feed.ask` to `feed.tools.ask` in both dictionaries and `design/ui-texts.md` (key move, text unchanged); `sceneTools.AskUserQuestion = { key: 'ask' }`; the current row while `waiting` gets the amber style per mockup B (`li.amb`).

- [ ] Step 1: tests — card renders the question and 3 options with numbers; click option 2 calls `onPick(1)`; key `2` on window calls `onPick(1)`, key `2` in the textarea does not; text + Enter while waiting calls `onAnswerText`; answered card buttons disabled; feed row for `AskUserQuestion` uses `feed.tools.ask`; waiting current row has the amber class.
- [ ] Step 2: `npx vitest run src/renderer/src/chat src/renderer/src/panel` → FAIL.
- [ ] Step 3: implement.
- [ ] Step 4: PASS; `npm run check`.
- [ ] Step 5: commit `feat(ui): question card in the chat (5.4)`.

### Task 7: Agent prompt, roadmap, live run

**Files:**
- Modify: `src/main/agent/system-prompt.ts`, `src/main/agent/system-prompt.test.ts` (if the tool-name test needs `AskUserQuestion` allowed), `ROADMAP.md`

- [ ] Step 1: add an "Ask:" section to `SCENE_SYSTEM_PROMPT` (draft: "Ask: only when a choice is the owner's and changes what you build, call AskUserQuestion with one question and one choice. Do not ask what you can decide yourself."). Show the wording to the owner before the PR is merged.
- [ ] Step 2: `npm run check` → PASS.
- [ ] Step 3: live run (outside the sandbox): `npm run build`, `THREERED_HIDE_WINDOW=1 THREERED_USER_DATA=<tmp> ./node_modules/.bin/electron . --remote-debugging-port=9333`; CDP: send "Make a low-poly chest. Ask me which lock it should have before building the lock."; expect a `question` event, status `waiting`, screenshot of the card; answer through the window (click an option); expect status `running`, then `done`, and the answer in the tool input. Second run: Stop while waiting → `stopped`. Screenshots to the scratchpad.
- [ ] Step 4: `ROADMAP.md` 5.4 → `done (#<PR>)`, 5.5 → `in progress`; commit `docs: roadmap 5.4 done`.
