# Agent system prompt Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** the agent runs with 3red's own system prompt instead of Claude Code's default one.

**Architecture:** a string constant in `src/main/agent/system-prompt.ts`, passed by `agentOptions()` as `systemPrompt`.

**Tech Stack:** @anthropic-ai/claude-agent-sdk 0.3.350 (`Options.systemPrompt: string`), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-20-agent-system-prompt-design.md`

## Global Constraints

- Prompt text as approved by the owner on 2026-12-20; English.
- No change to the tool whitelist or other options (ADR-005).

## Review Focus

- A scene tool renamed or added later without the prompt following: test that prompt names = `SCENE_TOOL_NAMES`.
- The preset sneaking back (an object instead of a string): test `typeof systemPrompt === 'string'`.

---

### Task 1: system prompt in agent options

**Files:** Create `src/main/agent/system-prompt.ts`; Modify `src/main/agent/options.ts`, `src/main/agent/options.test.ts`, `ROADMAP.md`.

- [ ] Step 1: tests in `options.test.ts`: `systemPrompt` is `SCENE_SYSTEM_PROMPT` (a string); the set of
  `snake_case` tool names in the prompt equals the short names of `SCENE_TOOL_NAMES`.
- [ ] Step 2: `npx vitest run src/main/agent/options.test.ts` fails.
- [ ] Step 3: add `export const SCENE_SYSTEM_PROMPT: string` and `systemPrompt: SCENE_SYSTEM_PROMPT`.
- [ ] Step 4: `npm run check` passes.
- [ ] Step 5: live run "Build a low-poly treasure chest" over CDP: no refused tool call, at least one `render_view`.
- [ ] Step 6: commit, PR, `byte-grill-review`, merge; ROADMAP 4.10 `done (#PR)`.
