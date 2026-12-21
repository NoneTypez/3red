# 6.1 Format a request with byte-prompt — design

## Intent
Every request to the scene agent first goes through the owner's `byte-prompt` skill (ADR-007), so the agent
works from a clear prompt instead of a hurried phrase. 6.1 builds only the mechanism in main: raw text in,
formatted prompt out. Spike 1.2 (`scripts/spike-byte-prompt.ts`, PR #25) proved the SDK side.

## Goals
- `formatPrompt(raw)` in main: one separate Agent SDK run in which the only tool is `Skill`, and the only
  skill is `byte-prompt`; returns the prompt cut out of the skill's answer.
- A pure parser for the answer, unit-tested on a real recorded answer.
- A live check on a real request.

## Non-goals
- UI: the prompt card is 6.2; the skill's questions through the 5.4 card are 6.3; starting the agent with the
  confirmed prompt and saving both texts is 6.4. Nothing in `src/main/index.ts` or the renderer calls it yet.
- Limit, usage and stop for the formatting run (picked up when 6.4 wires it into a run).
- A copy of the skill inside the app: the owner's own skill is used.

## Anti-goals
- Any change to the scene agent's isolation (`agentOptions()`, ADR-005).
- Loading the owner's user settings: they bring the owner's hooks and CLAUDE.md.
- File, shell or network tools in the formatting run.

## Approaches
1. **Local plugin + `Skill` only (picked).** As in spike 1.2: a plugin folder whose `skills/byte-prompt`
   links to `~/.claude/skills/byte-prompt`, `plugins: [{ type: 'local', path, skipMcpDiscovery: true }]`,
   `settingSources: []`, `tools: ['Skill']`, `skills: ['<plugin>:byte-prompt']`.
2. Skill text pasted into the system prompt, no `Skill` tool: simpler, but not the skill run that the
   roadmap and ADR-007 ask for, and it drifts from the skill as the skill changes.
3. `settingSources: ['user']` so the SDK finds the skill itself: loads the owner's hooks and settings. Out.

The skill's references (`references/prompt-template.md`) cannot be read without a file tool. Owner's pick:
the app reads `prompt-template.md` and puts it into the run's system prompt; no Read tool, ADR-005 intact.

## Design
- Module `src/main/prompt/`.
- `extract.ts` (pure): the final `result` text → `{ kind: 'prompt', prompt, assumptions }` when it holds a
  block fenced with four backticks (the prompt mode's hand-over shape; the language tag after the fence is
  optional), `assumptions` = the text after the block (may be empty); otherwise `{ kind: 'noPrompt', text }`
  (for example the skill asked a question in plain text, which 6.3 will route to the card).
- `format.ts`:
  - `promptOptions({ pluginDir, template, env })` → SDK `Options`: `systemPrompt` string (below),
    `tools: ['Skill']`, `skills: ['<plugin>:byte-prompt']`, `plugins` with the plugin folder,
    `settingSources: []`, `strictMcpConfig: true`, `mcpServers: {}`, `settings: { autoMemoryEnabled: false }`,
    `permissionMode: 'default'`, `canUseTool` denying every call (the SDK allows `Skill` itself, spike 1.2),
    `persistSession: false`, `env` = `agentEnv(process.env)`.
  - `formatPrompt(raw, deps)`: runs `query`, keeps the `result` message, returns the parser's result, or
    `{ kind: 'error', message }` when the run fails or ends without a result. `query` is injected so tests run
    without the SDK.
  - Plugin folder: `<userData>/prompt-plugin/skills/byte-prompt`, a symlink to `~/.claude/skills/byte-prompt`,
    created if missing; a missing skill gives `{ kind: 'error' }` with a clear message.
- System prompt (English, `src/main/prompt/system-prompt.ts`): you turn the owner's raw request into a prompt
  with the `byte-prompt` skill in prompt mode; the executor is the 3red scene agent, which has only the scene
  tools (named from `SCENE_TOOL_NAMES`) and no files, repository or shell, so no byte-standard block, branch
  or PR rules; you have no file access; then `prompt-template.md` verbatim. Exact wording is the builder's,
  shown to the owner in the PR.
- Live check: `src/main/prompt/format.live.test.ts`, skipped unless `THREERED_LIVE=1` (run outside the
  sandbox), runs the real `formatPrompt` on a clear request, checks the model called `Skill` once with the
  byte-prompt skill, and writes the raw answer to the fixture the parser test reads. A Vitest file, not a
  scenario in `scripts/record-agent-events.ts`: the scripts run with Node's type stripping and cannot import
  `src/main` modules, which use extensionless imports.

## Left to the builder
- Test names and the exact system prompt text.
