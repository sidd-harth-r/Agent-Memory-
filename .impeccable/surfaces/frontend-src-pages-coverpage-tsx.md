---
version: 1
slug: "frontend-src-pages-coverpage-tsx"
primary_target: "frontend/src/pages/CoverPage.tsx"
related_targets: []
---

# Cover page (front page of Memory Observatory)

Scope: the full-screen cover route `/`, outside the app shell. Mode: Persuade. World: inherited Transit Diagram (DESIGN.md).
Audience: the project mentor opening the demo. Job: grasp the title and what AgentMemory does, then enter the dashboard. Constraints: no credits, demo data labelled, no invented claims.

## Direction contract

THESIS: The cover is the printed timetable of one memory's life, so the mechanism is the hero. It refuses the category's centred headline over a row of feature cards.

OWN-WORLD: Inherited. Midnight enamel #0B1230 ground, a #070D22 timetable column with a 1px seam, porcelain type, Overpass 800 display and Overpass Mono times. Line inks keep their roles: scarlet for ingestion stops, amber for supersede, cobalt for retrieval and the action. Superseded entries are struck in scarlet.

STORY: The visitor reads "Memory that agents can trust.", sees M-0142 proposed, validated, scored, conflict-checked and persisted, sees it supersede M-0087, then sees the Frontend Agent retrieve it. The last stop, "Next: you", leads into the Observatory.

FIRST VIEWPORT: Two columns. Left: a small logo row, the 3-line display title (~104px), the tagline, the primary "Enter the Observatory" action, a secondary "Watch a retrieval" action and the DEMO DATA badge. Right: a full-height timetable column (~560px) for M-0142, with stops in mono times along a vertical route. Below the fold: four lines as drawn routes, adaptive ranking vs vector baseline from live demo data, terminals (planned stack), and a closing line of the nine pages as stations.

FORM: Timetable, dealt structure position 7 on the ordered list, user-locked; seed:53945a455b9b7063. Signature motion: the timetable inks in stop by stop (dot fills, time types, route segment grows), M-0087's strike draws across, and "Next: you" pulses as the arriving stop. The title lines rise through masks in step. Below the fold, routes draw in once on view. Replay control; reduced-motion uses opacity only.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
