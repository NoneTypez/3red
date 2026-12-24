# 3red

**Watch an AI agent build low-poly 3D game assets, step by step, in a live scene.**

3red is a macOS desktop app. You describe a game asset in plain words ("a low-poly wooden chest"), and a
Claude agent builds it in front of you in a three.js scene. Every step shows up as a change in the 3D view and
as a line in the action feed. You can stop the agent, answer its questions, undo a step, and export the result
to GLB, OBJ or STL for your game engine.

![3red: a conversation on the left, the 3D scene with a finished wooden chest and the action feed on the right](docs/images/screenshot.png)

## Why

Most AI 3D tools are a black box: you wait, and a model appears. You cannot see what the AI did, how much it
spent or where it got stuck. 3red shows all of it:

- **Every action is visible.** Each tool call changes the scene with a short animation and adds a row to the
  feed. Click a row to highlight its object.
- **You stay in control.** Stop a run at any moment, answer the agent's questions in the chat, or undo the scene
  back to an earlier step.
- **You see the cost.** The status card shows the run time, an estimated cost and your Claude subscription
  limit, with a warning before you hit it.

## Features

- **Prompt check before a run.** Your request is first turned into a clear, structured prompt. You confirm it,
  edit it or cancel it before the agent starts. This step needs the optional byte-prompt skill (see
  Requirements).
- **Scene tools.** The agent works only through scene tools: primitives (box, sphere, cylinder, cone, torus,
  plane), move / rotate / scale, materials, groups and parenting, boolean operations (union, subtract,
  intersect), and procedural textures (wood, planks, stone, brick, noise).
- **The agent checks its own work.** It renders the scene from different angles and looks at the images before it
  reports back.
- **Reference images.** Drop or paste a picture into the chat; the agent builds from it and reports whether its
  model matches.
- **Subagents.** The agent can hand part of the work to a builder subagent; you see its status in a separate tab.
- **Export.** GLB (checked with the Khronos glTF validator after saving, textures embedded), OBJ and STL.
- **Conversations.** Every chat keeps its scene and its action log, and survives a restart.
- **Notifications.** If the agent waits for you while the window is in the background, macOS tells you.
- **English and Russian** interface.

## Safety

The agent never gets shell, file or network access. It can only call the scene tools, ask you a question and
start its builder subagent. Files are written by the app itself, never by the agent.

## Requirements

- A Mac with Apple Silicon (the app is built for arm64).
- [Node.js](https://nodejs.org/) 26, to build from source.
- A Claude subscription, logged in through [Claude Code](https://code.claude.com/) on the same Mac. 3red uses
  that login; it does not ask for an API key. Runs count against your subscription limit.
- Optional: the **byte-prompt** Claude Code skill in `~/.claude/skills/byte-prompt` (with `SKILL.md` and
  `references/prompt-template.md`) turns on the prompt check. It is not bundled with 3red and not public yet.
  Without it, the agent runs your request exactly as you typed it.

## Install

There are no prebuilt downloads yet. Build the app from source:

```sh
git clone https://github.com/NoneTypez/3red.git
cd 3red
npm install
npm run package
```

Then copy `dist/mac-arm64/3red.app` to `/Applications`. The app is signed ad-hoc and not notarised by Apple,
so do not pass the built `.app` to other people as is.

## Use

1. Click **New chat** and describe an asset, for example `make a low-poly wooden chest`.
2. With the byte-prompt skill installed, read the formatted prompt, then confirm it or edit it.
3. Watch the scene and the feed. Answer the agent if it asks you something. Press **Stop** to end a run.
4. To undo, hover a feed step that changed the scene and click its undo button (not available during a run).
5. Click **Export** in the 3D card and pick GLB, OBJ or STL.

Your conversations live in `~/Library/Application Support/3red`.

## Development

```sh
npm run dev        # the app with hot reload
npm run check      # lint, type check and unit tests
npm run e2e        # Electron end-to-end tests on a fresh build
npm run package    # dist/mac-arm64/3red.app
```

Built with Electron, React, Tailwind CSS, three.js, three-bvh-csg and the Claude Agent SDK. The plan and its
history are in [ROADMAP.md](ROADMAP.md); the visual design is in [DESIGN.md](DESIGN.md).

## Licence

3red is released under the [MIT licence](LICENSE). It depends on the Claude Agent SDK, which is proprietary
Anthropic software under its own terms; see [docs/licences.md](docs/licences.md) for every package in the app.
