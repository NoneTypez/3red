# 5.7 Chat limit line and closed composer — design

## Intent
When a run ends because the subscription limit refused it, the chat says so with the reset time and the
composer stays closed until the limit resets, as in mockup B `#limit`. Today such a run looks like any
failure ("The run failed at ...") and the composer stays open.

## Goals
- Chat system line `chat.limitReached` (clock icon, red text variant), `{{time}}` = limit reset.
- Feed row `feed.limit` (red, clock icon) in place of `feed.runFailed`.
- Closed composer: placeholder `chat.closedPlaceholder`, hint `chat.opensAt` with the reset time, Send
  disabled; it opens by itself at the reset time.
- The limit line survives a chat switch and an app restart (owner: kept in the action log).

## Non-goals
- New texts (all keys exist and are owner-approved, `design/ui-texts.md`).
- Changes to the limit meter (5.5) or the event model (5.1, 5.2).
- Closing the composer at start from the saved limit: with extra usage on, runs succeed despite
  `rejected`, so only a run that ended as `limit` closes it.

## Approaches (owner picked 1)
1. **Keep the line in the action log**: a new log entry `limit` with the reset time; restored chats show the
   same line. Touches main and the log schema.
2. Window only: less code, but after a chat switch the line turns back into a failure line while the
   composer is closed.

## Design
- Reset time of a refused run = the last `limit` event's top-level `resetsAt` (unix seconds). Assumption:
  the SDK puts there the reset of the window that refused (`rateLimitType`); the five-hour window the meter
  shows may reset before a weekly refusal ends.
- Main (`src/main/conversations/controls.ts`): the log remembers the last `limit` event's `resetsAt`
  during a run. A run ending as `limit` with a known reset time logs `{ kind: 'limit', after, runMs,
  resetsAt }`; without one, `failed` as today. `logEntrySchema` gets the `limit` variant
  (`resetsAt` positive number); old logs read as before.
- Renderer store: `FeedLine` kind `limit` with `resetsAt`; `endRun('limit')` adds it when the store's
  last limit event has `resetsAt`, else the `failed` line as today; `feedOf` maps the log entry.
- Chat: `chatBlocks` gives a `limit` block; `Block` draws it like the failed line with a clock icon.
- Feed: `feedRows` gives a `limit` row, drawn red with `feed.limit`.
- Composer closed while the store's `closedUntil` (the reset time of the limit line the last run ended
  with) is ahead of now. Builder's call: a store field, not `status === 'limit'`, because a chat switch
  resets the status to idle while the limit is account-wide; a new run clears it, a restart forgets it.
  A timer re-renders at the reset time; the draft is kept. Time format as the meter: `clockOf`, with the
  weekday (`weekClockOf`) when the reset is not today.
- Visual details follow mockup B `.compose.closed` and `.sys.err` with DESIGN.md tokens; built with the
  taste skill (owner's pick).

## Verification
Unit tests for the log entry, store, chat blocks, feed rows and composer; e2e with limit events (line,
feed row, closed composer, Send disabled); screenshot against mockup B `#limit`. A real limit is not
triggered.
