# UI texts (2.5b)

Every text of the window in mockup B (`design/mockup-b.html`), approved by the owner on 2026-12-19.
The texts themselves live only in the dictionaries: `src/renderer/src/i18n/en.json` and `ru.json`.
This table says where each key is shown and in which states. "Line" points into `design/mockup-b.html`.

Plural keys use i18next suffixes (`_one`, `_few`, `_many`, `_other`): EN has `one` and `other`,
RU has `one`, `few`, `many` and `other` (`other` covers fractions). Placeholders are `{{name}}`.

Not in the dictionaries, because they are data: chat titles under "Recent", user and agent messages,
the agent's answer options, object and subagent names, step details (", wood brown"), the app name
"3red", and the mockup's state switcher with its "Sample data" note (review scaffolding, `DESIGN.md`).

| Key | Shown | States | Line |
|---|---|---|---|
| `sidebar.hide` | Label and tooltip of the sidebar button in the chat header (not in mockup B; owner-approved 2026-12-19) | sidebar shown | — |
| `sidebar.show` | Same button while the sidebar is hidden | sidebar hidden | — |
| `sidebar.newChat` | Sidebar button; chat header before the first message | all; header in idle | 153, 165 |
| `sidebar.recent` | Heading of the chat list | all | 154 |
| `sidebar.delete` | Tooltip and label of a chat row's trash button, on row hover or focus (12.1, owner-approved 2026-12-23) | no run | — |
| `sidebar.deleteConfirm` | The same button after the first click; a second click deletes the chat (12.1, owner-approved 2026-12-23) | no run | — |
| `notify.ask` | Title of the macOS notification when the agent asks and the window has no focus; the body is the agent's first question (12.2, owner-approved 2026-12-23) | waiting | — |
| `notify.prompt` | Title of the macOS notification when a prompt card waits and the window has no focus (12.2, owner-approved 2026-12-23) | confirm | — |
| `notify.promptBody` | Body of that notification (12.2, owner-approved 2026-12-23) | confirm | — |
| `language.label` | Accessible name of the EN / RU switch at the bottom of the sidebar (not in mockup B; owner-approved 2026-12-19) | all | — |
| `language.name` | Tooltip of the switch option, each language in its own words (English, the Russian endonym); options show the codes EN / RU | all | — |
| `chat.empty.title` | Centre of the empty chat | idle | 167 |
| `chat.empty.hint` | Under the empty-chat title | idle | 168 |
| `chat.working` | Typing indicator under the agent's message | running, warning, subagents | 179 |
| `chat.stoppedAt` | System line in the chat, `{{time}}` = run time | stopped | 189 |
| `chat.failedAt` | System line, `{{reason}}` from `chat.errors.*` | error | 190 |
| `chat.errors.sceneTool` | Reason for `chat.failedAt` | error | 190 |
| `chat.limitReached` | System line, `{{time}}` = limit reset | limit | 191 |
| `chat.placeholder` | Composer placeholder | idle, done, stopped, error | 194 |
| `chat.enterHint` | Hint under the composer | idle, done, stopped, error | 195 |
| `chat.send` | Send button | idle, done, stopped, error, limit (disabled) | 195, 205 |
| `chat.removeImage` | Remove button on the attached image in the composer (8.1) | idle, done, stopped, error | — |
| `chat.imageAlt` | Alt text of a reference image in the composer and the owner's bubble (8.1) | any | — |
| `chat.imageRefused` | Error line when a dropped or pasted file cannot be attached (8.1) | any | — |
| `chat.imageMissing` | In the owner's bubble when a stored image cannot be loaded (8.1) | any | — |
| `chat.replyPlaceholder` | Composer placeholder while a run is on | running, waiting, warning, subagents | 198 |
| `chat.runningHint` | Hint under the composer | running, warning, subagents | 199 |
| `chat.waitingHint` | Hint under the composer | waiting | 200 |
| `chat.stop` | Stop button, replaces Send | running, waiting, warning, subagents | 201 |
| `chat.closedPlaceholder` | Closed composer | limit | 204 |
| `chat.opensAt` | Hint of the closed composer | limit | 205 |
| `status.ready` | Status pill | idle | 211 |
| `status.running` | Status pill; a running subagent | running, warning, subagents | 212, 291 |
| `status.done` | Status pill | done | 213 |
| `status.stopped` | Status pill | stopped | 214 |
| `status.waiting` | Status pill | waiting | 223 |
| `status.error` | Status pill | error | 228 |
| `status.limitReached` | Status pill | limit | 228 |
| `status.noRun` | In place of the run time | idle | 216 |
| `status.runTime` | Label of the run timer | all but idle | 216, 224, 230 |
| `status.limit` | Label of the limit bar | all | 217, 225, 231 |
| `status.used` | Limit value | all but warning | 218, 232, 233 |
| `status.nearLimit` | Limit value near the limit | warning | 219 |
| `status.resets` | Limit reset time | all | 220, 225, 234 |
| `status.week` | Tooltip of the limit row: the weekly window (5.5) | all with weekly data | — |
| `status.cost` | Run cost estimate after the run time (5.5) | after a run | — |
| `scene.label` | Accessible name of the 3D view canvas (owner-approved 2026-12-19) | all | — |
| `scene.title_*` | 3D view header, `{{count}}` objects | all | 257 |
| `scene.empty` | Centre of the empty 3D view | idle | 258 |
| `scene.export` | 3D view header button, right, opening the format menu GLB / OBJ / STL (format names not translated); also the menu's accessible name; disabled while the scene has no shapes (all three texts owner-approved 2026-12-22; "Export" without GLB owner-approved 2026-12-23, 9.1) | all | — |
| `scene.exported` | Note left of the export button for 3 s, `{{name}}` = saved file name | after export | — |
| `scene.exportFailed` | Same place, red, when the file could not be saved | after export | — |
| `feed.tab` | Feed tab | all | 270 |
| `feed.subagentsTab` | Subagents tab, followed by a count | all | 271 |
| `feed.steps_*` | Step count above the feed | running, waiting, done, stopped, error, warning, limit | 272 |
| `feed.empty` | Empty feed | idle | 274 |
| `feed.now` | Mark on the current feed row | running, warning | 281 |
| `feed.tools.add.box` | Action in a feed row (`add_primitive`, box); current step of a subagent | all but idle | 276-284, 291 |
| `feed.tools.add.sphere`, `.cylinder`, `.cone`, `.torus`, `.plane` | Action in a feed row (`add_primitive` with that shape; approved in 4.1) | all but idle | — |
| `feed.tools.add.extrude` | Action in a feed row (`add_primitive` with an extruded outline; 13.3) | all but idle | — |
| `feed.tools.add.lathe` | Action in a feed row (`add_primitive` with a profile turned about Y; 13.4) | all but idle | — |
| `feed.tools.setMaterial` | Action in a feed row | all but idle | 277, 285 |
| `feed.tools.transform` | Action in a feed row (`transform_object` since 4.2) | all but idle | 279 |
| `feed.tools.remove` | Action in a feed row (`remove_object`; approved in 4.2, no mockup icon) | all but idle | — |
| `feed.tools.rename` | Action in a feed row (`rename_object`; target = the new name; approved in 13.1, no mockup icon) | all but idle | — |
| `feed.tools.duplicate_*` | Action in a feed row (`duplicate`, plural by the copy count; target = the copied object; 13.2, no mockup icon) | all but idle | — |
| `feed.tools.list` | Action in a feed row (`list_objects`; approved in 4.2, no mockup icon) | all but idle | — |
| `feed.tools.group` | Action in a feed row (`group`; approved in 4.4, no mockup icon) | all but idle | — |
| `feed.tools.ungroup` | Action in a feed row (`ungroup`; approved in 4.4, no mockup icon) | all but idle | — |
| `feed.tools.setParent` | Action in a feed row (`set_parent`; approved in 4.4, no mockup icon) | all but idle | — |
| `feed.tools.boolean.union` | Action in a feed row (`boolean`, union; approved in 4.5, no mockup icon) | all but idle | — |
| `feed.tools.boolean.subtract` | Action in a feed row (`boolean`, subtract; approved in 4.5, no mockup icon) | all but idle | — |
| `feed.tools.boolean.intersect` | Action in a feed row (`boolean`, intersect; approved in 4.5, no mockup icon) | all but idle | — |
| `feed.tools.view` | Action in a feed row (`render_view`; approved in 4.6, no mockup icon) | all but idle | — |
| `feed.tools.agent` | Action in a feed row (the agent hands a part to the builder subagent; the task bold after it; 5.3) | all but idle | — |
| `feed.angles.*` | The snapshot angle shown bold after `feed.tools.view` (three-quarter, front, back, left, right, top, bottom; 4.6) | all but idle | — |
| `feed.tools.compare` | Action in a feed row (`compare_reference`; approved in 8.2, no icon) | all but idle | — |
| `feed.verdicts.*` | The verdict shown bold after `feed.tools.compare` (matches, differs; 8.2); the agent's notes go on a second line | all but idle | — |
| `feed.select` | Accessible name and tooltip of a feed row whose object is in the scene (button; click outlines it in 3D; approved in 4.8) | row names an object, not selected | — |
| `feed.deselect` | Same button while its object is selected; click clears the outline (approved in 4.8) | row selected | — |
| `feed.snapshot.show` | Accessible name of a feed row that has a snapshot (button, 4.6) | all but idle | — |
| `feed.snapshot.close` | Accessible name of the close button of the large snapshot (4.6) | snapshot open | — |
| `feed.snapshot.alt` | Alt text of the large snapshot, `{{angle}}` = `feed.angles.*` (4.6) | snapshot open | — |
| `feed.tools.ask` | Feed row: the agent asked in the chat (`AskUserQuestion`; key moved under `feed.tools` in 5.4) | waiting | 283 |
| `feed.stopped` | Feed row: the owner stopped the run | stopped | 286 |
| `feed.error` | Feed row: a scene tool failed (not used until tool failures are reported) | error | 287 |
| `feed.runFailed` | Feed row: the run failed, for any reason (owner-approved 2026-12-19) | error | — |
| `feed.limit` | Feed row: the limit was reached | limit | 288 |
| `feed.rollback.action` | Title and accessible name of the undo button at the end of a feed step that changed the scene; shown on row hover or focus, hidden while the agent runs or a prompt card waits; one click, no confirmation (owner-approved 2026-12-23) | feed step | — |
| `feed.rollback.line` | Feed row after a rollback (no step, not counted), followed by the rolled-back step's own text (action + bold target); undo icon, muted | after rollback | — |
| `feed.export.line` | Feed row after a saved export (no step, not counted): `{{name}}` = file name, `{{result}}` = the check below; check icon, red with an alert icon when errors > 0 (all export row texts owner-approved 2026-12-23) | after export | — |
| `feed.export.plain` | Feed row after a saved OBJ or STL export, which nothing checks: `{{name}}` = file name; download icon (owner-approved 2026-12-23, 9.1) | after export | — |
| `feed.export.valid` | `{{result}}` with no errors, then `, ` + `feed.export.warnings_*` when there are warnings | after export | — |
| `feed.export.errors_*` | `{{result}}` when gltf-validator found errors, then `, ` + `feed.export.warnings_*` when there are warnings | after export | — |
| `feed.export.warnings_*` | Warning count after `valid` or the error count | after export | — |
| `feed.export.notChecked` | `{{result}}` when gltf-validator could not run | after export | — |
| `subagents.running_*` | Count right of the tabs on the Subagents tab, `{{count}}` running (5.3; no queue is shown) | subagents | — |
| `subagents.empty` | Subagents tab when the run has none (5.3) | subagents | — |
| `subagents.summary_*` | Count above the subagent list, `{{count}}` running and `{{queued}}` queued | subagents | 272 |
| `subagents.queued` | Status of a queued subagent | subagents | 292 |
| `subagents.startsAfter` | Step column of a queued subagent | subagents | 292 |
| `chat.preparing` | Typing line beside the agent's avatar while byte-prompt formats the request (6.2) | formatting | 209 |
| `chat.preparingHint` | Hint under the composer (6.2) | formatting | 254 |
| `chat.confirmHint` | Hint under the composer (6.2) | prompt, prompt-edit | 255 |
| `status.preparing` | Status pill (6.2) | formatting | 277 |
| `status.confirm` | Status pill, amber card (6.2) | prompt, prompt-edit | 281 |
| `prompt.title` | Header of the prompt card (6.2) | prompt, prompt-edit | 211 |
| `prompt.subtitle` | Right of the card header (6.2) | prompt, prompt-edit | 211 |
| `prompt.confirm` | Card button: run the prompt as shown (6.2) | prompt | 233 |
| `prompt.edit` | Card button: edit the prompt text (6.2) | prompt | 234 |
| `prompt.runEdited` | Card button: run the edited text (6.2) | prompt-edit | 235 |
| `prompt.cancelEdit` | Card button: leave the editor (6.2) | prompt-edit | 236 |
| `prompt.enterHint` | Card hint (6.2) | prompt | 237 |
| `prompt.cmdEnterHint` | Card hint in the editor (6.2) | prompt-edit | 237 |

New scene tools get a `feed.tools.*` key with the owner's approval when they are added (stage 4).
