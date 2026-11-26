---
name: Memory Observatory
description: AgentMemory's web dashboard, drawn as a midnight transit diagram that memories travel through.
colors:
  enamel-950: "#070D22"
  enamel-900: "#0B1230"
  enamel-850: "#0E1736"
  enamel-800: "#121D42"
  enamel-750: "#16234D"
  enamel-700: "#1B2A58"
  enamel-600: "#26386A"
  enamel-500: "#33477E"
  porcelain: "#F2EFE6"
  ink-2: "#B9C1D9"
  ink-3: "#8C98BA"
  ingestion-scarlet: "#E0463C"
  retrieval-cobalt: "#3B7FF0"
  retrieval-cobalt-deep: "#2F6FDF"
  lifecycle-amber: "#C98500"
  sharing-green: "#199E70"
  signal-blue: "#8DB3FA"
  cat-violet: "#9085E9"
  cat-orange: "#C9702A"
  cat-teal: "#2A9FB0"
  cat-magenta: "#D55181"
  cat-olive: "#7A9530"
  cat-plum: "#A070C8"
  status-ok: "#3CCB86"
  status-warn: "#F0B43C"
  status-crit: "#F2645B"
  demo-amber-text: "#F5CD72"
  error-text: "#FF8A80"
  deleted-slate: "#5A678F"
typography:
  display:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 700
    lineHeight: "32px"
    letterSpacing: "-0.01em"
  readout:
    fontFamily: "Overpass Mono, ui-monospace, monospace"
    fontSize: "26px"
    fontWeight: 600
    lineHeight: "32px"
    fontFeature: "tnum"
  headline:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: "23px"
  title:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 700
    lineHeight: "19px"
  body:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "21px"
  body-sm:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "19px"
  data:
    fontFamily: "Overpass Mono, ui-monospace, monospace"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: "16px"
    fontFeature: "tnum"
  station-name:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: "16px"
    letterSpacing: "0.06em"
  label:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: "15px"
    letterSpacing: "0.08em"
  route-chip:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "10.5px"
    fontWeight: 700
    lineHeight: "20px"
    letterSpacing: "0.07em"
rounded:
  chip: "3px"
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  full: "9999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "6": "24px"
  "8": "32px"
components:
  button-primary:
    backgroundColor: "{colors.retrieval-cobalt}"
    textColor: "#FFFFFF"
    typography: "{typography.body-sm}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.retrieval-cobalt-deep}"
  button-secondary:
    backgroundColor: "{colors.enamel-750}"
    textColor: "{colors.porcelain}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "36px"
  button-secondary-hover:
    backgroundColor: "{colors.enamel-700}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.md}"
    padding: "0 10px"
    height: "32px"
  button-ghost-hover:
    backgroundColor: "{colors.enamel-750}"
    textColor: "{colors.porcelain}"
  input:
    backgroundColor: "{colors.enamel-850}"
    textColor: "{colors.porcelain}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "36px"
  panel:
    backgroundColor: "{colors.enamel-800}"
    rounded: "{rounded.lg}"
    padding: "16px"
  nav-item:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "0 12px 0 28px"
  nav-item-active:
    backgroundColor: "{colors.enamel-700}"
    textColor: "{colors.porcelain}"
  route-chip-ingestion:
    backgroundColor: "{colors.ingestion-scarlet}"
    textColor: "#FFFFFF"
    typography: "{typography.route-chip}"
    rounded: "{rounded.chip}"
    padding: "0 6px"
    height: "20px"
  route-chip-retrieval:
    backgroundColor: "{colors.retrieval-cobalt}"
    textColor: "#FFFFFF"
    typography: "{typography.route-chip}"
    rounded: "{rounded.chip}"
    padding: "0 6px"
    height: "20px"
  route-chip-lifecycle:
    backgroundColor: "{colors.lifecycle-amber}"
    textColor: "{colors.enamel-900}"
    typography: "{typography.route-chip}"
    rounded: "{rounded.chip}"
    padding: "0 6px"
    height: "20px"
  route-chip-sharing:
    backgroundColor: "{colors.sharing-green}"
    textColor: "#FFFFFF"
    typography: "{typography.route-chip}"
    rounded: "{rounded.chip}"
    padding: "0 6px"
    height: "20px"
  demo-badge:
    backgroundColor: "transparent"
    textColor: "{colors.demo-amber-text}"
    typography: "{typography.route-chip}"
    rounded: "{rounded.chip}"
    padding: "2px 8px"
---

# Design System: Memory Observatory

## Overview

**Creative North Star: "The Midnight Transit Diagram"**

AgentMemory is a network of lines that memories travel through, and the Observatory draws it that way. Processes are routes, steps are stations, stores are terminals, and a memory's history is a journey that can end on the Superseded branch. The ground is midnight enamel with raised enamel panels separated by 1px seams; text is warm porcelain. Four line inks carry four jobs and nothing else, so a colour on any screen says which line you are on.

The density is operational: a dashboard for inspecting and operating memory, read on a laptop or a projector. Overpass, from the Highway Gothic signage lineage, sets the interface; Overpass Mono sets every number. Labels behave like station signage: short, uppercase, tracked out. Lines bend only at 45° and 90°.

The system refuses the category default of an anonymous KPI card grid. Figures sit in a single seam-divided strip, and the map leads. It is also honest about state: demo data is always labelled, simulated stores say "simulated", and nothing implies a live connection.

**Key Characteristics:**
- Midnight enamel ground, tonal panels, 1px seams; shadow only on floating layers.
- Four fixed line inks (scarlet Ingestion, cobalt Retrieval, amber Lifecycle, green Sharing).
- A separate six-hue categorical palette for memory types and score factors.
- Processes drawn as transit lines with station dots and interchange rings.
- Overpass for signage and UI, Overpass Mono with tabular numerals for data.
- Demo honesty as a visible, dashed-amber layer.

## Colors

A dark, cool enamel field lit by four saturated transit inks, with a quieter categorical set for data that is not a line.

### Primary: the four line inks
- **Ingestion Scarlet** (ingestion-scarlet): the Ingestion line, from Propose to Active; its route chips, its travelled track, ingestion events, persisted volumes in charts. Also the red strike-through on a superseded memory (see the Struck Rule).
- **Retrieval Cobalt** (retrieval-cobalt): the Retrieval line, from Query to Agent; retrieval volumes and adaptive latency in charts. Cobalt is also the interface's action ink: the primary button, the navigation spine, input focus borders, the range-slider accent and text selection (45% alpha). Hover deepens it to retrieval-cobalt-deep.
- **Lifecycle Amber** (lifecycle-amber): the Lifecycle line (Update, Supersede, Consolidate, Decay) and the Consolidated status. Its chips take enamel-900 text, never white.
- **Sharing Green** (sharing-green): the Sharing line (Personal, Project, Team agents) and the Shared scope badge (green at 10% fill, 50% border, #7FD9B5 text).

### Secondary: the categorical palette
Validated on the enamel-800 panel surface and kept off the four line inks. One colour-vision-deficiency pair sits in the marginal band, so every categorical swatch is direct-labelled.
- **Ledger Violet** (cat-violet): Architecture type; Similarity factor; the Personal scope badge (10% fill, #C3BCF7 text).
- **Kiln Orange** (cat-orange): Importance, everywhere. Also the Decision type.
- **Signal Teal** (cat-teal): Procedure type; Recency factor.
- **Gauge Magenta** (cat-magenta): Confidence, everywhere. Also the Research type.
- **Moss Olive** (cat-olive): Bug & fix type; Access-frequency factor.
- **Dusk Plum** (cat-plum): Preference type.

### Tertiary: status and signal
- **Signal Blue** (signal-blue): links, the focus ring, the caret, the active nav icon. It is the readable text-weight form of cobalt on enamel.
- **Status OK / Warn / Crit** (status-ok, status-warn, status-crit): health and alert states only. Active status dots use status-ok.
- **Demo Amber** (status-warn as a dashed border at 45–70% alpha, demo-amber-text for the words): the demo-honesty layer.
- **Error Text** (error-text): inline validation and warning figures on enamel.

### Neutral
- **Midnight Enamel** (enamel-900): the page ground.
- **Deep Enamel** (enamel-950): the sidebar, one step below the ground.
- **Well Enamel** (enamel-850): inputs, segmented controls, drawers, unpassed station fill.
- **Panel Enamel** (enamel-800): raised panels, dialogs, popovers.
- **Hover Enamel** (enamel-750, enamel-700): row hover, secondary buttons, active nav row, skeletons.
- **Seam** (enamel-600): every 1px panel border, divider and table rule. enamel-500 is the hover seam and the border of floating layers.
- **Porcelain** (porcelain): primary text and passed-station fill.
- **Ink 2 / Ink 3** (ink-2, ink-3): secondary text; tertiary text, labels and axis ticks. deleted-slate marks only the Deleted status dot.

### Named Rules
**The Fixed Inks Rule.** Scarlet is Ingestion, cobalt is Retrieval, amber is Lifecycle, green is Sharing, on every screen. A line ink never stands in for a memory type, a score factor or decoration. Cobalt's second job as the action ink is the only standing exception.

**The Separate Palette Rule.** Memory types and score factors draw from the six categorical hues, never from a line ink. Importance is Kiln Orange and Confidence is Gauge Magenta wherever they appear: score bars, factor stacks, histograms.

**The Struck Rule.** A superseded memory keeps its title, set in ink-3 with a 2px scarlet line-through, wherever it is listed. Candidates filtered out before ranking take the same strike.

## Typography

**Display Font:** Overpass (with system-ui, sans-serif)
**Data Font:** Overpass Mono (with ui-monospace, monospace)

**Character:** Overpass descends from Highway Gothic, the lettering of road and transit signs, so the UI reads as wayfinding. Overpass Mono, always with tabular numerals, sets every count, score, time and ID so columns align.

### Hierarchy
- **Display** (700, 26px/32px, -0.01em): page titles only.
- **Readout** (Mono 600, 26px/32px, tabular): KPI figures in the key-figures strip.
- **Headline** (700, 16px/23px): dialog and drawer titles.
- **Title** (700, 13px/19px): panel titles.
- **Body** (400, 14px/21px): default text. Descriptions cap at 72ch, empty-state copy at 46–52ch.
- **Body small** (400, 13px/19px): table cells, inputs, buttons, panel prose.
- **Data** (Mono 400, 11–12px, tabular): station meta, timestamps, scores, pagination.
- **Station name** (600, 12px, 0.06em, uppercase): station labels on route lines and the service map.
- **Label** (600, 11px, 0.08em, uppercase, ink-3): table headers, key-value terms, in-panel section labels, KPI captions.
- **Route chip** (700, 10.5px, 0.07em, uppercase): line chips and the demo badge.

### Named Rules
**The Signage Rule.** Uppercase is reserved for signage roles: station names, route chips, labels and table headers. Titles and prose stay in sentence case.

**The Mono Numbers Rule.** Every number a user might compare is set in Overpass Mono with tabular numerals.

## Layout

An app shell: a 236px sidebar (64px collapsed; an overlay drawer of 260px below lg) beside a top bar and a main column capped at 1520px, with gutters of 16px, 24px from sm and 32px from lg, and 24px vertical padding. Spacing runs on a 4px base: 4, 8, 12, 16, 24, 32. Panels pad 16px; panel headers 12px by 16px over a seam; dialogs and drawers 16px by 20px.

The Overview leads with the full-width service map, then the key figures as one panel divided into cells by seams (2 columns, 3 from sm, 6 from xl), then charts and activity. Responsiveness changes the drawing, not only the reflow: below sm every route line turns vertical, running down the screen with a 5px track on its left edge, and the service map breaks into one vertical route per line with its terminals below.

## Elevation & Depth

Depth is tonal. Resting surfaces are flat and separated by enamel steps and 1px seams; the sidebar sits one step below the ground, panels one step above it. A single soft shadow is reserved for layers that float over content.

### Shadow Vocabulary
- **Pop** (`box-shadow: 0 12px 32px -8px rgba(3,6,20,.65), 0 2px 6px rgba(3,6,20,.4)`): dialogs, drawers, popover menus, the command palette, chart tooltips and toasts. Never on panels at rest.

Scrims are deep navy (#030614 at 55–70%). Station rings use a ground-coloured halo (`0 0 0 2–3px #0B1230`) to cut the track, as on a printed diagram.

### Named Rules
**The Flat-At-Rest Rule.** Panels never cast shadows. If it does not float over content, it gets a seam, not a shadow.

## Shapes

Corners are small and functional: 3px for route chips, the demo badge and categorical swatches (2px); 4px for small controls; 6px for buttons, inputs, nav rows and alerts; 8px for panels, popovers and toasts; 12px for dialogs and the command palette. Station dots and interchange rings are full circles; route tracks are fully rounded bars (6px horizontal, 5px vertical, 7px on the service map, 9px when highlighted). Borders are 1px seams. A dashed border on a box carries one meaning: simulated or demo. (Dashed chart series and the dashed selection ring on a map station are strokes, not box borders.) On the service map, line geometry bends only at 45° and 90°.

## Components

### Buttons
Compact and confident, 36px tall (32px small), 600 weight, 6px corners, 8px icon gap.
- **Primary:** retrieval cobalt with white text and a 1px #5A93F3 border at 40%; hover deepens to retrieval-cobalt-deep.
- **Secondary (default):** enamel-750 fill with an enamel-500 border; hover lifts to enamel-700.
- **Ghost:** transparent, ink-2 text; hover brings an enamel-750 fill and porcelain text.
- **Destructive:** outlined in red with error-text label, filling solid on hover.
- **Focus:** the global 2px signal-blue ring at 2px offset. Disabled drops to 50% opacity.

### Chips
- **Route chip:** a solid line-ink plate, 20px tall, uppercase route-chip type, like the line badge on a station sign.
- **Scope badge:** Personal (violet, lock icon) and Shared (green, users icon), each a 10% tint with a 50% border.
- **Status:** a 10px station dot (filled, or hollow with a 2px ring) beside the status label. Deleted is struck through in ink-3.
- **Type:** a 10px square swatch in the categorical hue beside the label.

### Cards / Containers
- **Corner Style:** 8px.
- **Background:** enamel-800 on the enamel-900 ground.
- **Shadow Strategy:** none at rest (see Flat-At-Rest).
- **Border:** 1px enamel-600 seam; headers and footers divide with the same seam.
- **Internal Padding:** 16px.

### Inputs / Fields
- **Style:** 36px, enamel-850 well, 1px enamel-600 border, 6px corners, 13px text, ink-3 placeholder, signal-blue caret.
- **Focus:** border turns retrieval cobalt; hover border enamel-500.
- **Error:** message in error-text beneath; hint text in ink-3. Field labels are 12px semibold ink-2.
- **Segmented control:** an enamel-850 well with a 2px inset; the selected option fills enamel-600.

### Navigation
- **Spine:** a thin 2px cobalt spine (35% alpha) runs down the left of the nav list, like a line on a route map.
- **Active item:** a station dot on the spine (porcelain fill, 3px cobalt ring), an enamel-700 row, porcelain text and a signal-blue icon. No side stripe.
- **Hover:** enamel-750 row; the dot slot shows a faint enamel-500 ring.
- **Collapsed:** icons only, no spine. Below lg the sidebar opens as an overlay drawer.
- **Top bar:** breadcrumb, project selector, ⌘K search, notifications, profile and the Demo Data badge.

### Route Line (signature)
A process drawn as a transit line. Horizontal from sm up: a 6px track in the line's ink at 25% alpha, with the travelled portion solid; 14px station dots (20px interchanges) with a 3px ink ring, porcelain once passed, enamel-850 before; skipped stations ring in enamel-500; an error station fills status-crit. Selection adds a ground-coloured halo and an outer ink ring. During a search a 26×10px train in the line ink, with a soft glow, runs station to station (500ms ease-out). Station names sit beneath in station-name type, meta in mono. Below sm the same line runs vertically. **RouteColumn** is the history variant: a 3px track at 45% alpha with 15px stops, where a struck stop takes the scarlet strike.

### Service Map (signature)
The Overview's full-width diagram. The Ingestion and Retrieval lines meet at the Embed interchange; Lifecycle branches from Active; Sharing branches from the Access interchange. Interchanges are larger porcelain rings with a ground-coloured stroke. Stores are terminals at the end of vertical spurs drawn in the feeding line's ink, each a dashed-amber box topped by a 5px bar in that ink and labelled "simulated". Selecting a line chip or a station lights that line and dims the rest (lines to 18%, stations to 30%, terminals to 25%, over 300ms). A station readout beneath names the station with its route chip, count and explanation.

### Demo Honesty Layer
- **Demo Data badge:** a dashed status-warn border at 70%, demo-amber-text, route-chip type, wherever demo figures appear.
- **Simulated terminals and Not-connected states:** stores read "simulated"; health shows "Not connected".
- **Agent activity:** a neutral dot reading "Active in demo", "Idle in demo" or "Offline". Never "connected", and never status-ok green.
- **Sidebar note:** a dashed-amber "Demonstration mode" box.

### Charts
Recharts on enamel: axis lines enamel-500, horizontal gridlines only in enamel-700, ticks in 11px Overpass Mono ink-3. Bars take 4px top corners and a 2px enamel-800 stroke between stacked segments. Superseded series and vector-only baselines are dashed. Tooltips are 6px enamel-750 popovers with the Pop shadow. Legends use a 10px swatch or a dashed stroke and always sit beside the chart.

## Do's and Don'ts

### Do:
- **Do** keep each line ink on its line: scarlet Ingestion, cobalt Retrieval, amber Lifecycle, green Sharing.
- **Do** colour memory types and score factors only from the six categorical hues. Importance is always Kiln Orange (#C9702A) and Confidence always Gauge Magenta (#D55181).
- **Do** draw processes as route lines with station dots, and turn them vertical below sm.
- **Do** put stores at the end of spurs in the feeding line's ink, dashed amber and labelled "simulated".
- **Do** strike a superseded memory's title in a 2px scarlet line-through over ink-3 text.
- **Do** label demo data wherever it appears: the dashed-amber Demo Data badge, "simulated", "Not connected", "Active in demo".
- **Do** set every comparable number in Overpass Mono with tabular numerals.
- **Do** separate resting surfaces with 1px enamel-600 seams and tonal steps; save the Pop shadow for floating layers.
- **Do** bend diagram lines only at 45° and 90°.

### Don't:
- **Don't** use a line ink for a memory type, a score factor, decoration or a notification count.
- **Don't** call demo agents or stores "connected", or show green health for anything simulated.
- **Don't** lay out key figures as a grid of separate KPI cards. They live in one seam-divided strip.
- **Don't** mark the active nav item with a side stripe. It is a station dot on the cobalt spine.
- **Don't** put shadows on panels at rest.
- **Don't** use dashed borders for anything but simulated or demo state.
