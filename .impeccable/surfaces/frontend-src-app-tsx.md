---
version: 1
slug: "frontend-src-app-tsx"
primary_target: "frontend/src/App.tsx"
related_targets: []
---

# Memory Observatory (frontend app)

Scope: the whole Memory Observatory web app (nine routes). Mode: Operate.
Audience: mentor in a live laptop/projector demo; long-term, agent developers inspecting memory. Task: understand and operate memory storage, retrieval, lifecycle. Constraints: demo data only, always labeled; no implied live connectivity.

## Direction contract

THESIS: AgentMemory is a network of lines that memories travel through, from proposal to retrieval to supersession. The app shows those paths as a transit diagram instead of an anonymous card grid of KPIs, which is the category default it refuses.

OWN-WORLD: Midnight enamel ground (#0B1230) with raised enamel panels and 1px seams. Porcelain text. Four line inks with fixed roles: cobalt is the Retrieval line, scarlet the Ingestion line, amber the Lifecycle line, green the Sharing line. Overpass (Highway Gothic lineage) for UI and Overpass Mono for data. Station dots and interchange rings, and line-coloured route chips on rows. Lines bend only at 45° and 90°.

STORY: The mentor sees the system map, follows a memory from the Coding Agent's proposal to the Frontend Agent's retrieval, then watches the architecture update strike the old memory onto the Superseded branch.

FIRST VIEWPORT: Sidebar plus top bar (breadcrumb, project selector, ⌘K search, notifications, profile, DEMO DATA badge). Overview opens with a full-width "Service map": the Ingestion and Retrieval lines meet at the Embed interchange and the pgvector store, the Lifecycle line branches off Active, and the stores are terminals with simulated status. Below it sit six KPI readouts in a single seam-divided strip, then the charts and activity.

FORM: Transit Diagram challenger (wayfinding-cartography-signage-midnight-transit-diagram), user-chosen over assigned candidate 7; seed:4a7f05ca412f2977. Signature interaction: selecting a line or station lights that line and dims the rest. During a search, a train dot runs the Retrieval line stage by stage.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
