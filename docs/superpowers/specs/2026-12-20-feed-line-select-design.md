# 4.8 Feed line selects its object in 3D — design

## Intent
The owner wants to see what exactly the agent did: every agent action is already a feed row with its
action (RU / EN) and the object name; clicking the row now selects that object in the 3D view.

## Goals
- A feed row whose tool names an object (`target`) is clickable (the whole row except the snapshot thumbnail).
- Click selects the object with that name in the current scene (names compared case-insensitively, outer
  spaces ignored — the same rule the scene tools use). No such object: nothing is selected.
- Clicking the selected row again clears the selection; Esc clears it when no large snapshot is open
  (Esc closes the snapshot first).
- The selected object gets an indigo outline drawn along its edges (`EdgesGeometry` edges as 3 px `LineSegments2` lines). A selected group
  outlines every shape inside it.
- The outline follows the object: transforms, material changes and boolean results rebuild it.
- The selection is cleared when its object is gone (removed) and on a conversation switch.
- `render_view` snapshots never show the outline.
- The selected row has the surface-raised background; while a row is selected the last-step highlight is off on every other row, so only the selected row is raised. DESIGN.md gains a "selected" Feed row state.
- Texts (owner-approved 2026-12-20, RU wording in `ru.json` and the vault table): `feed.select`
  "Select in scene", `feed.deselect` "Clear selection"; used as the row button's accessible name and title.

## Non-goals
- Clicking an object in the 3D view (picking) — not in this task.
- Rows without an object (`list_objects`, `render_view`) stay plain.
- Names longer than 80 characters are cut in tool events and so select nothing (accepted).
- A refused-call mark in the feed, `rename_object`.

## Approaches
- **Outline:** edges as indigo lines (picked: simple, cheap, fits low-poly; lines are 3 px on screen: 1 px was nearly invisible in a live check), OutlinePass
  silhouette (prettier, but changes the whole render pipeline), BoxHelper box (simplest, not an outline of
  the shape).
- **Row → object:** match by name in the renderer at click time (picked: names are unique, no IPC change),
  versus carrying the object id in tool events (more robust for very long names, changes main and IPC).
- **Selected row look:** surface raised (picked: does not clash with the indigo current-step row), indigo
  border, no mark.

## Constraints
- Indigo only in the live roles of The Live Indigo Rule — the selected object's outline is one of them.
- Selection lives in the renderer only (not persisted, not sent to main).
- Tests: row formatter + name lookup unit tests, outline in the view tests, e2e "click a row → object outlined".

## Left to the builder
Where the selection state lives (RightPanel state passed to SceneView, like `liveStep`), how the view
draws and disposes the edge lines, and the exact line material.
