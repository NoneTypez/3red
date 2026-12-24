---
name: 3red
description: A dark AI chat app whose right half is a big live 3D view.
colors:
  ground: "#1e1f22"
  surface: "#2b2d31"
  surface-raised: "#313338"
  hairline: "#3a3c42"
  viewport: "#17181a"
  text: "#ececec"
  text-muted: "#9a9aa0"
  indigo: "#7c8cf8"
  indigo-hover: "#909efa"
  indigo-ink: "#14162b"
  indigo-text: "#a3adfa"
  amber: "#d9a54a"
  amber-text: "#e6bd6e"
  amber-card: "#33302a"
  red: "#e07a76"
  red-text: "#f09c97"
  red-card: "#352c2d"
typography:
  empty-title: { fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", system-ui, sans-serif", fontSize: "17px", fontWeight: 600 }
  brand: { fontFamily: "\"Avenir Next\", -apple-system, BlinkMacSystemFont, system-ui, sans-serif", fontSize: "18px", fontWeight: 900, letterSpacing: "-0.04em" }
  title: { fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", system-ui, sans-serif", fontSize: "15px", fontWeight: 600 }
  body: { fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", system-ui, sans-serif", fontSize: "14px", fontWeight: 400, lineHeight: 1.45 }
  body-small: { fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", system-ui, sans-serif", fontSize: "13px", fontWeight: 400 }
  label: { fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", system-ui, sans-serif", fontSize: "12px", fontWeight: 500 }
  micro: { fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", system-ui, sans-serif", fontSize: "11px", fontWeight: 500 }
  figures: { fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", system-ui, sans-serif", fontFeature: "\"tnum\"" }
rounded:
  r: "12px"
  composer: "16px"
  bubble: "14px"
  control: "10px"
  row: "8px"
  feed-row: "7px"
  tag: "6px"
  track: "3px"
spacing:
  xs: "4px"
  sm: "8px"
  row-gap: "10px"
  panel: "12px"
  md: "16px"
  lg: "20px"
  xl: "24px"
  chat: "32px"
motion:
  scene-enter: "250ms"
  scene-exit: "200ms"
  scene-move: "250ms"
  scene-glow: "150ms"
components:
  button-send: { backgroundColor: "{colors.indigo}", textColor: "{colors.indigo-ink}", rounded: "{rounded.control}", padding: "0 14px", height: "34px" }
  button-send-hover: { backgroundColor: "{colors.indigo-hover}" }
  button-send-disabled: { backgroundColor: "transparent", textColor: "{colors.text-muted}" }
  button-stop: { backgroundColor: "rgba(224,122,118,.12)", textColor: "{colors.red-text}", rounded: "{rounded.control}", padding: "0 14px", height: "34px" }
  button-stop-hover: { backgroundColor: "rgba(224,122,118,.2)" }
  card: { backgroundColor: "{colors.surface}", rounded: "{rounded.r}" }
  status-pill: { backgroundColor: "rgba(124,140,248,.14)", textColor: "{colors.indigo-text}", typography: "{typography.label}", rounded: "{rounded.r}", padding: "0 10px", height: "24px" }
  composer: { backgroundColor: "{colors.surface}", rounded: "{rounded.composer}", padding: "14px 14px 10px 16px" }
  feed-row: { textColor: "{colors.text-muted}", typography: "{typography.body-small}", rounded: "{rounded.feed-row}", padding: "0 8px", height: "27px" }
  feed-row-current: { backgroundColor: "rgba(124,140,248,.12)", textColor: "{colors.text}" }
  tab: { textColor: "{colors.text-muted}", typography: "{typography.body-small}", height: "40px" }
  tab-active: { textColor: "{colors.text}" }
---

# Design System: 3red

## Overview
**Creative North Star: "The usual"**

The usual, done well: a dark AI chat app whose right half is a big live 3D view, read like claude.ai and finished like Linear and Raycast. It is the category standard chosen on purpose, with no invented metaphor and no quirks. The scene is the hero; everything around it is quiet, tonal and grey, so colour always means state.

Source of truth is `design/mockup-b.html` (mockup B, chosen by the owner on 2026-12-18). Its texts are drafts agreed separately (ROADMAP 2.5b); this file locks no copy, only the visual system.

**Key Characteristics:**
- Dark tonal layering, no shadows.
- One indigo accent for what is live or current (and the brand "3"); amber and red only for status.
- Rounded cards (12px), pill status, system SF faces (Avenir Next for the brand), tabular figures for times and percentages.
- A fixed desktop window, not a responsive page.

## Colors
A muted graphite palette with one cool accent and two warm status hues.

### Primary
- **Indigo** (#7c8cf8): the live signal. Its text variant **Indigo Text** (#a3adfa) is for indigo words on dark; **Indigo Ink** (#14162b) is the label on a filled Send; **Indigo Hover** (#909efa) is Send on hover.

### Status
- **Amber** (#d9a54a, text #e6bd6e): the agent waits for the owner's answer, or the limit is near. Status card tint #33302a.
- **Red** (#e07a76, text #f09c97): error, limit reached, and the Stop action. Status card tint #352c2d.

### Neutral
- **Ground** (#1e1f22): window background (approved first, the anchor of the palette).
- **Surface** (#2b2d31) and **Surface Raised** (#313338): cards, composer, bubbles; raised for inner chips, badges, tracks, the avatar.
- **Hairline** (#3a3c42): every border and divider, 1px.
- **Viewport** (#17181a): the 3D view only, a step darker than the ground so the model reads as a stage.
- **Text** (#ececec) and **Text Muted** (#9a9aa0): primary content and everything secondary.

### Named Rules
**The Live Indigo Rule.** Indigo marks only what is live or chosen now: the running state (pill, typing dot, limit track fill below warning), the current feed row and its "now" mark, the selected object's outline and the glow on shapes the current step changed in the 3D view, the active tab underline, the focus ring, and Send. Never use it for decoration, headings or idle chrome; the one exception is the "3" of the sidebar brand (owner, 2026-12-24).

**The Status Colour Rule.** Amber means waiting or near limit; red means error, limit reached or stop. Tints are the hue at low alpha (pill .16, feed row .10, Stop fill .12) with a .45 to .55 alpha border; coloured text on dark always uses the text variant (#a3adfa, #e6bd6e, #f09c97), never the base hue.

## Typography
**Font:** the system SF stack (`-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif`) for everything but the sidebar brand (Avenir Next, a macOS system face), antialiased. A native face, as in claude.ai, Linear and Raycast; no other display face, no mono.

### Hierarchy
- **Empty title** (600, 17px): the empty-chat headline only.
- **Brand** (Avenir Next Heavy 900, 18px, -0.04em): the app name in the sidebar, its "3" in Indigo (owner, 2026-12-24).
- **Title** (600, 15px): the conversation title in the chat header.
- **Body** (400, 14px, line-height 1.45): chat messages, buttons, sidebar items.
- **Body small** (400, 13px): status card, feed, tabs, plan steps, system lines.
- **Label** (500, 12px): pills, hints, captions, counts.
- **Micro** (500, 11px): object tags in the 3D view, tab badges, the feed "now" mark.

Weights stop at 400, 500 and 600; the brand alone is 900. Times, durations, counts and percentages use tabular figures (`font-variant-numeric: tabular-nums`).

## Layout
A fixed macOS window: 1512x868 CSS px visible, no mobile or tablet breakpoints. Three columns: sidebar 232px, chat 520px, right panel 760px, divided by 1px hairlines.

- Sidebar: padding 16px 12px, 16px between groups; items 34px high.
- Chat: header 52px; messages padded 28px 32px with 20px gaps; composer inset 32px with 24px below.
- Right panel: 12px padding and 12px gaps between three cards: status card 48px, 3D view card filling the rest, tabs card 226px (tab bar 40px, feed rows 27px).
- Rhythm: 4/8/12/16/24/32px steps, with 10px for inline icon-to-text gaps and 20px between tabs and messages.

## Elevation & Depth
Flat. There is no `box-shadow` anywhere; depth comes from tone (viewport #17181a below ground #1e1f22 below surface #2b2d31 below surface raised #313338) and 1px hairlines. The only translucency is the object tag in the 3D view (rgba(43,45,49,.92)) and the low-alpha status tints.

**The Tone Not Shadow Rule.** Lift a layer by one tonal step and a hairline, never by a shadow or glow.

## Shapes
Soft, consistent rounding scaled to the element: cards and the agent-question card 12px; composer 16px; user bubble 14px; buttons, option rows and the New chat button 10px; sidebar rows and the avatar 8px; feed rows 7px; tags 6px; pills fully round (24px high, 12px radius); limit track 3px. Borders are 1px solid hairline; dashed only for the closed composer.

## Components
**Send button.** Filled indigo, ink label, 34px high, 10px radius, padding 0 14px, weight 500; hover #909efa. Disabled: transparent with hairline border, muted text, weight 400. Shown when the agent is idle, done, stopped or in error.

**Stop button.** Replaces Send while running or waiting. Red tint fill and border, red text, a 10px red square (2px radius) before the label; hover raises the tint to .2.

**Status pill.** 24px, padding 0 10px, label type, 6px dot in currentColor. Variants: running (indigo tint, indigo text), idle and stopped (surface raised, muted), done (surface raised, text, check icon), waiting (amber), error and limit (red).

**Card.** Surface, 1px hairline, 12px radius. The status card tints to amber (#33302a) or red (#352c2d) with a coloured border when the agent waits or fails.

**Limit meter.** A 160x6px track (surface raised, 3px radius) with an indigo fill; amber near the limit, red at the limit.

**Feed row.** 27px, padding 0 8px, 7px radius, 10px gaps, muted text with the object name in Text at 500. Current row: indigo tint .12, text colour, indigo icon and an indigo-text "now" mark. Waiting row amber .10, error row red .10, boundary marker rows surface raised. Selected row (its object outlined in 3D): surface raised, text colour; the current row's indigo tint wins, and the last-step highlight is off on every other row while a row is selected. The outline in 3D is 3 px indigo edges. A comparison row (compare_reference) grows to fit the agent's notes: a second muted line, at most two lines, indented under the action, with 4px padding top and bottom. A step that changed the scene ends with a 20px undo button (muted icon, 4px radius, surface raised and text colour on hover), visible only on row hover or keyboard focus and absent while the agent runs; a rollback row is muted with the undo icon and the step's own text.

**Tab.** 40px, muted body-small, 2px transparent underline; active tab is Text, weight 600, indigo underline. A count badge sits beside the label (11px, surface raised, 9px radius).

**Composer.** Surface, 1px hairline, 16px radius, padding 14px 14px 10px 16px; a hint line left and the action button right. Closed (limit reached): transparent, dashed border, disabled Send.

**Agent question card.** Amber .07 fill, amber .55 border, 12px radius, 14px padding; options are 36px surface rows with a hairline border that turns amber on hover, and a muted key number.

**Icons.** Inline 16px stroke SVG (1.6 stroke, round caps), currentColor. Focus: 2px indigo outline, 2px offset. Motion: colour, background and border transitions of 150ms ease-out, only when reduced motion is not requested.

**3D motion.** Scene changes made during a run animate with ease-out: added shapes fade in over scene-enter, removed ones fade out over scene-exit, and transforms, material values and camera framing glide over scene-move. The shapes the current step changed glow indigo (the live mark, not chrome) and the glow fades over scene-glow. With reduced motion everything applies at once.

## Do's and Don'ts
### Do:
- **Do** keep the window at 1512x868 with the 232 / 520 / 760px columns.
- **Do** layer with tone and hairlines (#17181a, #1e1f22, #2b2d31, #313338, #3a3c42).
- **Do** use the text variants (#a3adfa, #e6bd6e, #f09c97) for coloured words on dark.
- **Do** set times, counts and percentages in tabular figures.
- **Do** keep Stop reachable from the composer while running or waiting.

### Don't:
- **Don't** use indigo outside the live roles named in The Live Indigo Rule (and the brand "3").
- **Don't** use amber or red for anything but status and Stop.
- **Don't** add shadows, glows or gradients to the interface chrome.
- **Don't** add breakpoints or a mobile layout.
- **Don't** treat the mockup's texts as final; copy comes from the i18n dictionaries agreed in 2.5b.
- **Don't** carry over the mockup's dashed state switcher in the sidebar; it is review scaffolding, not UI.
