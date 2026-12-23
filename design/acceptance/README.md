# MVP acceptance (7.5)

Run on 2026-12-23 in the packaged `/Applications/3red.app` (build of PR #102), checked against the MVP
criterion in `ROADMAP.md` section 2.

| Criterion | Evidence |
|---|---|
| The owner types "make a low-poly wooden chest", sees the formatted prompt and confirms it | `1-prompt-card.png` |
| The chest's parts appear and change step by step; every action is a feed line | `2-running.png` (0:30, 15 steps, current step marked), `3-done.png` (35 steps) |
| Agent status and limit usage are visible | Status pill, run time and limit bar in `2-running.png`; cost estimate after the run in `3-done.png` |
| Stop halts the work | `4-stopped.png`: a second chat ("make a low-poly wooden barrel") stopped after 4 tool calls; no step after "stopped by you"; log entry `{"kind":"stopped","runMs":31680}` |
| The saved GLB opens in Blender without errors | `5-exported.png`: feed line "valid" (gltf-validator 0 errors, 0 warnings); `6-blender-import.txt`: Blender 5.3.1 headless import `FINISHED`, hierarchy `wooden_chest` > body, bands, lock, `chest_lid_hinge` > lid and lid bands; `6-blender.png`: Workbench render of the imported file (back three-quarter view) |

The prompt was typed and confirmed over the Chrome DevTools Protocol; the owner exported the GLB through the
native save dialog by hand.
