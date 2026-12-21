# 5.5 Limit meter — design

## Intent
The owner sees, in the right panel, how much of the subscription limit is used, when it resets and that it
is close to running out, so a build does not hit the limit mid-asset; and what a run cost, marked as an
estimate.

## Goals
- Status card limit row per mockup B (`design/mockup-b.html` lines 217–234): track bar, `status.used` /
  `status.nearLimit`, `status.resets`.
- The bar shows the five-hour window; the weekly window is in the bar's tooltip.
- Warning (amber + `status.nearLimit`) when the SDK says `allowed_warning` or utilization >= 80%.
- Red bar when the status is `rejected`, with the real five-hour percent.
- Run cost from `usage` next to the run time, marked as an estimate.
- The last known limit survives window reloads and app restarts.

## Non-goals
- Chat system line `chat.limitReached` and the closed composer of the `#limit` state (separate task).
- Any change to the 5.1 event schema or the 5.2 `limit` status.

## Approaches (owner picked 1)
1. **Persist the last limit event in main** (`<userData>/limit.json`), send it on every window load. The bar
   is visible from the start, as in the mockup. Costs a file and a few lines in main.
2. Keep it in main memory only: survives reloads, not restarts; needs a placeholder before the first run.
3. Renderer only: simplest, but the bar disappears after a reload until the next run.

## Design
- `src/main/limit.ts`: `createLimitStore(userDataDir)` with `load()` (missing or damaged file -> `null`,
  validated with the `limit` variant of `agentEventSchema`) and `save(event)` (temp + fsync + rename, like the
  conversation store). The runner's emit saves every `limit` event; `syncWindow` sends the saved one to a
  loaded window as an ordinary agent event.
- Renderer store: `limit` = last limit event (not cleared on chat switch: the limit is account-wide);
  `runCostUsd` from `usage`, cleared when a new run starts.
- Pure `limitMeter(event, nowMs)` -> `null` or `{ percent, tone, resetsAt, week }`:
  - `null` when there is no event, no `fiveHour` window, or its reset time has passed (a 0% would be a guess:
    the same account may be used elsewhere);
  - percent = round(`fiveHour.utilization` × 100), clamped 0–100;
  - tone `full` for `rejected`, `warning` for `allowed_warning` or percent >= 80, else `normal`;
  - reset time = `fiveHour.resetsAt`, else the event's `resetsAt`; shown as local `HH:mm`;
  - week = `sevenDay` percent and reset (weekday + `HH:mm`) only while its reset time is ahead.
- Cost: two decimals, shown after a run ends until the next run starts.

## Texts (owner-approved 2026-12-21; RU versions in `ru.json`)
| Key | EN |
|---|---|
| `status.week` | `Week: {{percent}}% used, resets {{time}}` |
| `status.cost` | `≈ ${{cost}} est.` |

## Calls made by Claude (owner may correct)
- No limit row when there is no data or the window has reset.
- `rejected` shows the real five-hour percent in red, even when the weekly window is the one exhausted.

## Tests
Unit: `limitMeter` (thresholds, reset passed, no data, missing windows), the limit store (round trip, damaged
file). Store fed from `src/main/agent/fixtures/scene-run.jsonl`. `PanelView` render for the three tones and the
cost. Live check over CDP with a screenshot.
