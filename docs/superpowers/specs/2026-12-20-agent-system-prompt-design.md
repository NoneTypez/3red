# Agent system prompt (task 4.10) — design

## Intent

Without a system prompt the Agent SDK sends Claude Code's default prompt, which talks about files, a shell
and git: tools the 3red agent does not have (ADR-005). The agent then guesses how to behave. A short
prompt of our own makes it predictable: build low-poly game assets with the scene tools only, and check
the result with `render_view`. ROADMAP 4.10 verify: "a chest is built without tool errors".

## Goals

- The agent knows its role, its tools and that each run starts without memory (`list_objects` first).
- Low-poly game style, unique readable names, one group per asset, the model rests on the grid (y = 0).
- Self-check: `render_view` when the model is built and again after fixes (owner, 2026-12-20).
- Short reply in the language of the request.

## Non-goals

- New tools, tool changes, UI texts.
- Polygon budgets in numbers (none agreed; the tools' default segment count stays).
- Comparing with a reference picture (8.2).

## Approaches

- **A (picked by the owner):** the prompt is a constant in `src/main/agent/system-prompt.ts`; `agentOptions()`
  passes it as `systemPrompt` (a string = a custom prompt, so the Claude Code preset is gone).
- B: build the prompt from the tool list at run time. More code; the text is still written by hand.
- C: `{ type: 'custom', prompt, snapshot: true }`. Pointless: `persistSession: false`, every run is new.
- Preset `claude_code` + `append` was rejected by the owner: a long prompt about tools the agent lacks.

## Design

- `SCENE_SYSTEM_PROMPT` (English), text approved by the owner 2026-12-20; small wording changes after the
  live run are allowed and reported.
- Tests (`options.test.ts`): `systemPrompt` is that string; every tool name the prompt mentions is in
  `SCENE_TOOL_NAMES`, and every scene tool is mentioned (guards renames); it names `list_objects` and
  `render_view`.
- Live acceptance: prompt "Build a low-poly treasure chest" in the app; no refused tool call, at least one
  `render_view`.

## Left to the builder

Exact test wording; where in `options.ts` the field sits.
