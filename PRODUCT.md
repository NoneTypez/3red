# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

The UI is a web renderer inside an Electron desktop window on macOS (see `README.md` for the stack).

## Users

One user: the owner, on their own Mac (built-in Retina display, 1512x868 CSS px visible area). They type a
request ("make a low-poly wooden chest"), confirm the formatted prompt, then watch an AI agent build the asset
step by step, answer the agent's questions, keep an eye on the subscription limit and stop the run when needed.

## Product Purpose

AI tools for 3D are a black box: you cannot see what the AI does to the model, how much it spends or where it
got stuck. 3red makes every step visible and controllable. Success: a game-ready low-poly asset in one
conversation, every agent step visible, the file exported to a game engine (GLB).

## Positioning

The agent builds the model live in a three.js scene that the owner watches: every tool call is a visible
change in the 3D view and a line in the action feed, next to the agent's and subagents' status and the
limit usage.

## Operating Context

- A long-running, observed task: the owner reads the chat, watches the 3D view and the feed, and steps in
  only to answer, stop or start the next request.
- Layout like claude.ai: conversations sidebar on the left, chat in the centre, right panel with the 3D
  view, the action feed and the status area. claude.ai is the only layout reference.
- Agent states the UI must show: idle, running, waiting for the owner's answer, done, stopped, error, and the
  subscription limit (warning and reached).

## Capabilities and Constraints

- The agent only has scene tools, Skill and subagents; it never gets shell, file or network tools.
- Agent questions appear as an option card in the chat; the right panel shows "waiting". Stop stays
  available while waiting.
- Stop keeps the scene as it is (no rollback).
- Limit reached: usage meter and reset time are shown, input is closed until the reset. Which limit fields
  the SDK provides is checked in task 5.1; show only what it provides. Run cost is always marked as an
  estimate.
- UI languages: Russian and English via i18n dictionaries; the language follows the system until
  the owner picks one with the EN / RU switch in the sidebar, which applies at once and is remembered.
- Undecided: window chrome (standard or hidden title bar), column widths, limit warning threshold.

## Brand Commitments

- Approved: dark background `#1e1f22`; muted palette. Everything else visual is decided in the mockup stage
  (ROADMAP stage 2) and recorded in `DESIGN.md`.
- Use the claude.ai layout, not its brand: no Anthropic or claude.ai logos or brand graphics.
- UI texts are agreed with the owner; drafts are marked as drafts.

## Evidence on Hand

- MVP scenario: "make a low-poly wooden chest" -> prompt card -> confirm -> parts appear step by step, a feed
  line per action, agent status and limit visible, Stop works -> GLB opens in Blender.
- No real limit data, costs or conversation history yet; mockups use labelled sample data.

## Product Principles

- Visible over clever: every agent action shows in the scene and the feed.
- The owner stays in control: Stop, answers and limits are always reachable.
- Familiar over novel: the tool disappears into the task.

## Accessibility & Inclusion

Text contrast at least WCAG AA; respect the macOS "reduce motion" setting.
