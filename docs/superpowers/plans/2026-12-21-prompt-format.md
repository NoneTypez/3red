# 6.1 Format a request with byte-prompt — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `formatPrompt(raw)` in main runs the owner's `byte-prompt` skill in a separate Agent SDK run (only the `Skill` tool) and returns the prompt cut out of its answer.

**Architecture:** New module `src/main/prompt/`: a pure parser (`extract.ts`), the run's system prompt (`system-prompt.ts`) and the run itself (`format.ts`, `query` injected). The skill reaches the run as a local plugin folder whose `skills/byte-prompt` is a symlink to the owner's skill. Not wired into the app yet (6.2–6.4).

**Tech Stack:** TypeScript 7, @anthropic-ai/claude-agent-sdk 0.3.350, Vitest 5.

**Spec:** `docs/superpowers/specs/2026-12-21-prompt-format-design.md`

## Global Constraints
- No change to `agentOptions()` or `toolPolicy` (ADR-005); no file, shell or network tool in the formatting run.
- `settingSources: []`; the owner's user settings are never loaded.
- Everything in the repo is English; Conventional Commits; tests in the same PR; `npm run check` green.
- Skill source: `~/.claude/skills/byte-prompt`; plugin folder name `prompt-plugin` → skill name `prompt-plugin:byte-prompt` (spike 1.2: a plugin skill is named `<folder>:<skill>`).

## Review Focus
- Answer whose prompt holds inner three-backtick code blocks: the whole four-backtick block must come back, not the first inner block (test in Task 1).
- Answer with no four-backtick block (the skill asked a question in text): `noPrompt` with the text, not an error (Task 1).
- Missing skill folder (byte-claude moved): clear `error`, no throw (Task 2).
- Plugin folder already there from an earlier run: reused, no `EEXIST` (Task 2).
- Run ends with an error result, throws, or ends without a result: `error`, never a throw (Task 2).

---

### Task 1: Parser

**Files:**
- Create: `src/main/prompt/extract.ts`, `src/main/prompt/extract.test.ts`

**Interfaces:**
- Produces: `type Formatted = { kind: 'prompt'; prompt: string; assumptions: string } | { kind: 'noPrompt'; text: string }` and `extractPrompt(text: string): Formatted`.

- [ ] **Step 1: Failing tests** in `extract.test.ts`:
  - `cuts the four-backtick block and keeps the text after it as assumptions`: input ``"````markdown\n## Goal\nAdd a tree\n````\nAssumptions: low-poly."`` → `{ kind: 'prompt', prompt: '## Goal\nAdd a tree', assumptions: 'Assumptions: low-poly.' }`.
  - `accepts a fence without a language tag`: ``"````\nX\n````"`` → `prompt: 'X'`, `assumptions: ''`.
  - `keeps inner three-backtick blocks`: block containing ```` ```ts\nconst a = 1\n``` ```` → the prompt contains both inner fences.
  - `returns noPrompt when there is no four-backtick block`: `'Which style do you want?'` → `{ kind: 'noPrompt', text: 'Which style do you want?' }`.
- [ ] **Step 2:** `npx vitest run src/main/prompt/extract.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement: first line starting with exactly four backticks (optional tag) opens, the next line that is exactly four backticks closes; trim the prompt and the rest.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(prompt): extract the formatted prompt from the byte-prompt answer (6.1)`.

### Task 2: The formatting run

**Files:**
- Create: `src/main/prompt/system-prompt.ts`, `src/main/prompt/format.ts`, `src/main/prompt/format.test.ts`

**Interfaces:**
- Consumes: `extractPrompt` (Task 1); `agentEnv` from `src/main/agent/options.ts`; `SCENE_TOOL_NAMES` from `src/main/agent/permissions.ts`.
- Produces:
  - `PROMPT_SKILL = 'prompt-plugin:byte-prompt'`
  - `promptSystemPrompt(template: string): string`
  - `ensurePlugin(root: string, skillDir: string): Promise<string>` — returns the plugin folder `<root>/prompt-plugin`, symlink `<root>/prompt-plugin/skills/byte-prompt` → `skillDir`; rejects with `Error('byte-prompt skill not found at <skillDir>')` when `<skillDir>/SKILL.md` is missing.
  - `promptOptions({ pluginDir, template, env }): Options`
  - `type FormatResult = Formatted | { kind: 'error'; message: string }`
  - `formatPrompt(raw: string, deps: { root: string; skillDir?: string; query?: typeof query; env?: Record<string, string> }): Promise<FormatResult>` — never rejects; `skillDir` defaults to `~/.claude/skills/byte-prompt`; reads `<skillDir>/references/prompt-template.md` (missing → `error`).

- [ ] **Step 1: Failing tests** in `format.test.ts` (temp dirs via `mkdtemp`, removed in `afterEach`):
  - `promptOptions allows only the byte-prompt skill`: `tools` `['Skill']`, `skills` `[PROMPT_SKILL]`, `plugins` `[{ type: 'local', path: pluginDir, skipMcpDiscovery: true }]`, `settingSources` `[]`, `strictMcpConfig` true, `mcpServers` `{}`, `persistSession` false, `permissionMode` `'default'`, `systemPrompt` contains the template text.
  - `canUseTool denies every tool`: `await options.canUseTool('Read', {}, ctx)` → `behavior: 'deny'`.
  - `system prompt names the scene tools and no repository work`: contains every `SCENE_TOOL_NAMES` entry and `byte-prompt`.
  - `ensurePlugin links the skill and can run twice`: two calls; `realpath(<root>/prompt-plugin/skills/byte-prompt)` = `realpath(skillDir)`.
  - `ensurePlugin rejects a missing skill`: message contains `byte-prompt skill not found`.
  - `formatPrompt returns the prompt from a success result`: fake `query` yields `{ type: 'result', subtype: 'success', result: '````\nX\n````' }` → `{ kind: 'prompt', prompt: 'X', assumptions: '' }`; the fake receives `prompt === raw`.
  - `formatPrompt reports an error result`: `{ type: 'result', subtype: 'error_during_execution', errors: ['boom'] }` → `{ kind: 'error', message: 'boom' }`.
  - `formatPrompt reports a run without a result` and `a query that throws` → `kind: 'error'`.
  - `formatPrompt reports a missing skill` → `kind: 'error'`, no throw.
- [ ] **Step 2:** `npx vitest run src/main/prompt/format.test.ts` → FAIL.
- [ ] **Step 3:** Implement. System prompt (English): turn the owner's raw request into a prompt with the `byte-prompt` skill in prompt mode; executor = the 3red scene agent with only these tools (list), no files, repository or shell, so no rules block, branches or PRs; you have no file access, the skill's template follows; then the template verbatim. `query` called with the raw text as a plain string prompt (no stop in 6.1).
- [ ] **Step 4:** Same command → PASS; `npm run check` → exit 0.
- [ ] **Step 5:** Commit `feat(prompt): run byte-prompt in a separate SDK run (6.1)`.

### Task 3: Live check and recorded answer

**Files:**
- Create: `src/main/prompt/format.live.test.ts`, `src/main/prompt/fixtures/clear-request.txt`
- Modify: `src/main/prompt/extract.test.ts`, `ROADMAP.md`

- [ ] **Step 1:** `format.live.test.ts`: `describe.skipIf(!process.env.THREERED_LIVE)`; one test runs the real `formatPrompt('add a low-poly pine tree and a couple of rocks next to it', { root: <temp> })` (timeout 120 s), expects `kind: 'prompt'`, writes the raw `result` text to `fixtures/clear-request.txt` (home path replaced by `~`). To get the raw text, the test wraps the real `query` and keeps the result message.
- [ ] **Step 2:** Run outside the sandbox: `THREERED_LIVE=1 npx vitest run src/main/prompt/format.live.test.ts` → PASS, fixture written; show the formatted prompt to the owner.
- [ ] **Step 3:** Test `parses the recorded byte-prompt answer` in `extract.test.ts`: reads the fixture, expects `kind: 'prompt'`, non-empty prompt, no four-backtick line inside it.
- [ ] **Step 4:** `npm run check` → exit 0 (live test skipped).
- [ ] **Step 5:** ROADMAP 6.1 → `done (#PR)` after the PR exists, next task → `in progress` (owner picks). Commit `test(prompt): live byte-prompt run and recorded answer (6.1)`.
