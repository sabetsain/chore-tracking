# Household Coordination App — Future Features & Product Roadmap

> **Document Version**: 1.3.0  
> **Status**: Non-Binding Exploratory Feature Catalog (Core Phases 0–1 Complete)  
> **Governing Intent**: [`INTENT.md`](./INTENT.md) (Canonical Product & Engineering North Star)  
> **Companion Documents**: [`DESIGN.md`](./DESIGN.md) (IBM Carbon Design System v11), [`docs/architecture-review-report.md`](./docs/architecture-review-report.md) (Completed Hardening Audit)  
> **Target Scope**: Exploratory future capabilities (Phases 2–4) for optional consideration now that core Chores + Appliances hardening, Carbon v11 overhaul, and Tailscale daemon hosting are complete  

> [!IMPORTANT]
> Per [`INTENT.md`](./INTENT.md), **Phases 2–5 below are non-binding future explorations**, not active commitments. Core domestic utility (Chores + Appliances), Phase 0 architectural hardening, containerized Tailscale daemon hosting, and the IBM Carbon v11 UI overhaul are complete. Any capability promoted from Phases 2–4 in the future must be designed for **IBM Carbon Design System v11** ([`DESIGN.md`](./DESIGN.md)) — using Carbon `g10`/`g100` surfaces, `<Tile>`/`<Layer>`, `<Tag>`, `<Button>`, and `<Modal>` primitives rather than retired stationery or skeuomorphic metaphors — and **Phase 5 (IoT / Ambient Hardware)** remains deferred indefinitely in favor of human-in-the-loop confirmation and run timers.

---

## 1. Executive Roadmap Vision & Philosophy

The **Household Coordination App** exists to make shared domestic living frictionless, equitable, and calm for trusted households. If and when the platform expands beyond its hardened core utility, exploratory ideas in this catalog are guided by four principles:

1. **Zero-Friction Domestic Physics**: Minimizing clicks, avoiding unnecessary manual state tagging, and letting the application adapt to how real households operate.
2. **Deep Customizability with High-Craft Defaults**: Empowering households with custom appliances and flexible duty schedules without forcing complexity on simple setups.
3. **Local-First & Self-Hosted Simplicity**: Staying single-node friendly and self-hosted without cloud lock-in or heavy operational overhead.
4. **Communal Warmth Without Clutter**: Treating domestic software not as a sterile, corporate task tracker, but as a calm, legible shared space—expressed through **IBM Carbon Design System v11** ([`DESIGN.md`](./DESIGN.md)).

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           DOMESTIC ROADMAP MATRIX                           │
├───────────────────────────────┬─────────────────────────────────────────────┤
│  1. Custom Appliance Engine   │  2. Advanced Chore Economics & Proof        │
│     • Custom Cycle Graph      │     • Karma / Effort Bidding Engine         │
│     • Multi-Stage Timers      │     • Ink-Stamp Photo Proof Ledger          │
│     • Sensor Power Profiles   │     • Vacation Auto-Rebalancing             │
├───────────────────────────────┼─────────────────────────────────────────────┤
│  3. Ambient Hardware & IoT    │  4. Culinary & Smart Pantry Engine          │
│     • Home Assistant / MQTT   │     • Dinner Duty Recipe Suggester          │
│     • 7-inch E-Ink Magnet     │     • Local Store Price Cost Estimator      │
│     • Smart Plug Profiling    │     • 1-Tap "Running Low" Pantry Ledger     │
├───────────────────────────────┼─────────────────────────────────────────────┤
│  5. The Digital Kitchen Bench │  6. Household Lore & Micro-Gestures         │
│     • Ambient Co-Presence     │     • Shared Milestone Tally String         │
│     • Fridge Magnet Graffito  │     • "Kettle's Boiling" Household Bell     │
│     • Collaborative Canvas    │     • Gratitude Wax Seals & Daily Prompts   │
└───────────────────────────────┴─────────────────────────────────────────────┘
```

---

## 2. Feature Specification: Fully Customizable Appliance Engine *(Phase 1 — Core Shipped)*

> [!NOTE]
> **Implemented Scope (`custom-appliance-engine` & `carbon-design-system-overhaul`, archived)**: Deterministic 2–5 step linear cycles from canonical states (`empty`, `dirty`, `running`, `needs_attention`, `clean`), Carbon `<Tag>` status indicators, run timer duration picker with mandatory human confirmation, cycle abort/reset, appliance deletion, and UTC-accurate elapsed time. Arbitrary branching state graphs, timer auto-advancement, and smart-plug power profiling below were intentionally deferred per [`INTENT.md`](./INTENT.md).

### 2.1 Overview & Motivation
Standard appliances (Dishwasher, Washing Machine, Dryer) follow predictable state transitions. However, modern households frequently manage non-standard domestic machinery:
- **Robotic Vacuums & Mops** (Docked / Charging -> Cleaning -> Dustbin Needs Emptying -> Water Tank Refill)
- **Espresso Machines** (Cold -> Heating -> Ready -> Descaling Required)
- **Air Purifiers & Dehumidifiers** (Running -> Tank Full / Filter Service)
- **Sourdough Proofing & Fermentation Chambers** (Heating -> Proofing -> Ready)
- **3D Printers & Workshop Tools** (Preheating -> Printing -> Cool Down -> Finished / Bed Clearing)

The **Custom Appliance Engine** enables households to create arbitrary machinery with completely customizable state graphs, visual badges, and sensor integration rules.

### 2.2 Functional Architecture & State Graph Builder

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                        CUSTOM STATE GRAPH BUILDER                           │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│   [ State A: DOCKED ] ──( Start )──▶ [ State B: VACUUMING ]                 │
│          ▲                                   │                              │
│          │                               ( Finish )                         │
│          │                                   ▼                              │
│   ( Bin Emptied )                   [ State C: DUSTBIN FULL ]               │
│          │                                   │                              │
│          └───────────────────────────────────┘                              │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

#### Key Capabilities:
1. **Interactive State & Transition Builder**:
   - Define custom state keys (e.g. `docked`, `cleaning`, `bin_full`, `water_empty`).
   - Define directed transitions with custom button labels, icons (`@carbon/icons-react`), and Carbon semantic colors.
   - Configure terminal states and automatic cyclic loops.
2. **Dynamic State Tag Theming**:
   - Custom state labels mapped to Carbon `<Tag>` semantic colors (`cool-gray`, `warm-gray`, `blue`, `teal`, `green`, `magenta`) per `DESIGN.md`.
3. **Timed Duration & Auto-Advancement**:
   - Estimated cycle duration (e.g., "Normal Wash: 45 min", "Quick Dry: 30 min").
   - Optional automatic state transition or prompt dispatch upon timer completion.
4. **Smart Plug Power Profile Profiling**:
   - Record active power thresholds (e.g., `> 15W` indicates Active, `< 2W` indicates Idle).
   - Noise filtering to handle pause/soak cycles without premature "Clean/Finished" triggers.

---

## 3. Feature Specification: Advanced Chore Economics & Ledger

### 3.1 Effort Weight Karma & Bidding Market
- **Effort Karma Balance**: Each member maintains a running score of completed effort points.
- **Up-For-Grabs Bidding / Trade Bounties**: Members who are busy can attach "Karma Bounties" to chores they wish to offload to roommates.
- **Fairness Index**: A household analytics ledger showing historical distribution of effort points over 4, 12, and 52 weeks.

### 3.2 Chore Check-Off with Optional Photo Proof & Sub-tasks
- **Optional Photo Proof**: Roommates can optionally attach a quick completion photo inside a Carbon `<Tile>` / `<Modal>` attachment preview when finishing deep cleaning tasks.
- **Sub-task Checklist**: Breaking large chores (e.g. "Clean Bathroom") into checkable Carbon `<Checkbox>` mini-steps (Mirror, Toilet, Shower, Floor).

### 3.3 Grace Periods & Adaptive Away Rotations
- **Travel Mode**: Automatically redistribute chores during multi-week absences and smoothly re-enter the rotation without a backlog penalty.

---

## 4. Feature Specification: Ambient Hardware & Local IoT Bridge

### 4.1 Home Assistant & MQTT Webhook Ingestion
- **Local MQTT Broker Sync**: Native listener for Zigbee / Z-Wave / Matter smart plugs running on local networks.
- **Power Signature ML / Heuristics**: Auto-detect appliance cycle phases based on power draw curves.

### 4.2 Fridge Magnet E-Ink Dashboard (Hardware Client)
- **Ultra-low-power E-Ink Screen**: 7.5" waveshare e-paper display running on an ESP32 micro-controller.
- **Deep Sleep Sync**: Refreshes on appliance state change via lightweight HTTP/WebSocket endpoints with high-contrast paper textures optimized for 4-level grayscale e-paper.

```
+-------------------------------------------------------------+
|  [===] KITCHEN LOGBOOK E-INK MAGNET DISPLAY (7.5" 800x480)  |
|                                                             |
|   DISHWASHER           WASHING MACHINE      DRYER           |
|   [ DIRTY / LOAD ]     [ READY TO RUN ]     [ RUNNING ]     |
|   1h 20m ago           3h ago               42m remaining   |
|                                                             |
|  ---------------------------------------------------------  |
|   THIS WEEK'S DUTIES:                                       |
|   [X] Alice: Kitchen Floor      [ ] Bob: Trash & Recycling  |
|   [ ] Charlie: Bathroom         [ ] Dana: Living Room       |
+-------------------------------------------------------------+
```

---

## 5. Feature Specification: Culinary Coordination, Smart Pantry & Recipe Cost Engine

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                 CULINARY COORDINATION & PANTRY ARCHITECTURE                 │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│   [ Weekly "Cook Dinner" Duty ] ──▶ [ Pantry-First Recipe Suggestions ]     │
│                 │                                  │                        │
│                 ▼                                  ▼                        │
│   [ Household Dietary Filters ]         [ In-Stock Inventory Check ]        │
│   (Vegetarian, Allergies, Quick)                   │                        │
│                                                    ▼                        │
│                                    [ Missing Ingredient Calculation ]       │
│                                                    │                        │
│                                                    ▼                        │
│                                    [ Local Supermarket Price Scraper ]      │
│                                                    │                        │
│                                                    ▼                        │
│                                    ┌───────────────────────────────┐        │
│                                    │ ESTIMATED MEAL COST: $8.40    │        │
│                                    │ ($2.10 / serving for 4 ppl)   │        │
│                                    └───────────────────────────────┘        │
│                                                    │                        │
│                                                    ▼                        │
│   [ Auto-Add Missing to Shop List ] ◀── [ 1-Tap "Running Low" Tags ]        │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 5.1 Dinner Duty Assistant & Smart Recipe Suggester
For roommates assigned the recurring "Cook Dinner" or "Meal Prep" chore, decision paralysis is often the hardest part of the duty. The Culinary Assistant acts as an inspiring, low-stress sous-chef:
- **Pantry-First Cooking**: Suggests dinner ideas ranked by the percentage of required ingredients already sitting in the household fridge, freezer, and dry pantry, minimizing food waste.
- **Household Palate Profile**: Automatically accommodates all roommates' recorded dietary restrictions, food allergies, and preferences (e.g., "Alice is vegetarian, Bob is lactose-intolerant, Dana dislikes cilantro").
- **Prep Time & Effort Modes**: Filters by weeknight reality:
  - *Quick Rush* (15–20 minutes, 1-pot meals).
  - *Balanced Comfort* (30–45 minutes).
  - *Sunday Feast / Communal Meal* (60+ minutes, batch cooking).
- **Inspirational Recipe Index**: Built-in library of comforting, roommate-tested recipes presented as clean Carbon `<Tile>` recipe cards, plus support for importing custom web recipes or family favorites.

### 5.2 Household Pantry Inventory & "Running Low" Ledger
A lightweight, non-tedious inventory system built with Carbon `<Tile>` and `<Tag>` primitives:
- **Pantry Storage Zones**: Organized by physical location (`Fridge`, `Freezer`, `Dry Pantry`, `Spice Rack`, `Household Cleaning Supplies`).
- **1-Tap "Running Low" & "Out of Stock" Statuses**:
  - Roommates don't need to count grams or scan barcodes. When an item is nearly finished (e.g. olive oil, eggs, oat milk), a single tap sets its Carbon `<Tag>` status to `Running low` (warm/amber) or `Out of stock` (red/magenta).
  - Items marked `Running low` or `Out of stock` automatically flow straight into the household's active **Shared Shopping List**.
- **Freshness & Leftover Tracker**:
  - When dinner is completed, the cook can log a "Leftover Container" entry with an `"Eat by: [Date]"` Carbon `<Tag>`, visible to all roommates on the kitchen dashboard.

### 5.3 Dynamic Recipe Cost Engine & Local Store API Pricing
The price estimation engine shows the real, immediate cost required to make a dinner recipe—calculated as **the cost of groceries needed minus what is already in stock at home**, fetched in real-time via the local grocery store API:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                       RECIPE PRICE ESTIMATION FORMULA                       │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│   [ Total Recipe Ingredients ]  -  [ In-Stock Household Groceries ]        │
│                                 ▼                                           │
│                     [ Missing Groceries Needed ]                            │
│                                 ▼ (Store API Query)                         │
│             [ Real-Time Local Grocery Store Price Call ]                    │
│                                 ▼                                           │
│                 ┌────────────────────────────────┐                          │
│                 │   ESTIMATED RECIPE COST: $6.20 │                          │
│                 │   ($0.00 if all in stock!)     │                          │
│                 └────────────────────────────────┘                          │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

- **Missing Groceries Net Cost Calculation**:
  - The system checks the recipe's ingredient list against the household's current pantry/fridge inventory.
  - Ingredients already at home contribute $\$0.00$ to the estimated recipe cost.
  - For each missing grocery item, the backend queries the configured local grocery store API (e.g., Kroger API, local supermarket price search, or open grocery index) to retrieve the current shelf price.
  - The displayed recipe estimate is strictly the sum of the missing groceries needed:
    $$\text{Estimated Dinner Cost} = \sum_{i \in (\text{Recipe Ingredients} \setminus \text{In-Stock Pantry})} \text{Store API Price}(i)$$
  - If 100% of the recipe's ingredients are on hand, the recipe prominently displays: `Est. Cost: $0.00 (All ingredients at home!)`.
- **Local Grocery Store API Integration**:
  - Configurable local grocery store per household (or nearest chain store by postal/zip code, e.g., Kroger, Trader Joe's, Aldi, Woolworths, Albert Heijn).
  - Queries store item search / product price endpoints with ingredient name and standard packaged quantity.
- **Cost-Per-Serving & Household Split**:
  - Shows both the total estimated grocery purchase cost and the per-roommate share (e.g. *"Total needed: \$6.20 — \$1.55 / person"*).
- **1-Tap "Add Missing to Shopping List"**:
  - With a single click on the recipe card, all missing grocery items are added directly into the household's **Shared Shopping List**.

---

## 6. Feature Specification: The Digital Kitchen Bench (Multi-Presence & Collective Tactile UI)

```
+-------------------------------------------------------------------------------+
|  THE KITCHEN BENCH (A Digital Third Place for the Household)                  |
|                                                                               |
|   "The internet is a bench: an unhurried, collective structure where people   |
|    sit side-by-side, carve initials into wood, leave a book for the next      |
|    visitor, and quietly share space without transactional pressure."          |
|                                                                               |
|   +------------------------------------+  +--------------------------------+  |
|   |  FRIDGE MAGNET GRAFFITO CANVAS     |  |  COMMUNAL HEARTH & PRESENCE    |  |
|   |                                    |  |                                |  |
|   |   [ Vintage Tomato Magnet ]        |  |   Sitting on the bench:        |  |
|   |   "Don't forget movie night!"      |  |   ☕ Alice (steaming mug)       |  |
|   |   ~ quick kitchen note / sketch    |  |   ✏️ Jordan (writing note)      |  |
|   |   [ Photo: Clean Kitchen ✨ ]      |  |                                |  |
|   |                                    |  |   [🔔 RING KETTLE'S BOILING]   |  |
|   |                                    |  |   (Plays warm acoustic chime)  |  |
|   +------------------------------------+  +--------------------------------+  |
+-------------------------------------------------------------------------------+
```

### 6.1 Design Philosophy: "The Internet as a Bench"
Mainstream productivity software views domestic life through an extractive, transactional lens of tickets, deadlines, and notifications. Drawing inspiration from Chia Amisola's *The Internet is a Bench* and the ambient, cozy web movement, the **Kitchen Bench** re-imagines the household app as a communal physical object—like a weathered wooden bench in a shared courtyard or a cluttered family refrigerator door:
- **Unhurried & Non-Demanding**: It doesn't nag or demand engagement. It exists as an ambient fixture that feels alive when people are around.
- **Traces of Presence Over Activity Streams**: Rather than an audit log of "User X modified record Y at 14:02", the interface captures human presence—a warm pencil doodle, a magnet shifted slightly to the left, a steaming coffee cup icon, or an affectionate gratitude seal.

### 6.2 Ambient Multiplayer Co-Presence (No Surveillance)
- **"Sitting on the Bench" Presence Avatars**:
  - When roommates open the app, their avatar appears on the top bench rail as a cozy tactile illustration (e.g. a steaming ceramic mug, a resting cat, an open book, or a wooden pencil) drawn in their personal accent color.
  - No invasive typing indicators or "last seen 3 minutes ago" timestamps; simply a warm, living sense of shared co-presence.
- **Ambient Micro-Soundscapes & Spatial Rustle**:
  - Optional, ultra-subtle procedural audio cues when roommates interact simultaneously: the faint sound of paper rustling, soft graphite scribbling, or a gentle wooden tap when a roommate stamps a chore.

### 6.3 Communal Household Board & Quick Notes
An open, shared interactive board adapted to Carbon's neutral layered surfaces (`DESIGN.md`):
- **Pinned Household Notes & Tags**:
  - Household members can pin short notes, reminders, and category tags onto a shared Carbon `<Tile>` board without cluttering chore or appliance views.
- **Lightweight Sketches & Margin Notes**:
  - Optional simple shared canvas or quick-note composer for jokes, reminders, or celebratory messages that persist on the household board.
- **Shared Quotes & Photo Snaps**:
  - Pin funny quotes overheard in the kitchen or spontaneous household photos in a clean, minimal gallery tile.

### 6.4 Collective Hearth Artifacts & Micro-Gestures
- **The "Kettle's Boiling / Coffee's Brewed" Bell**:
  - A subtle bell action in the header or bench bar. When someone puts the kettle on or brews a fresh French press in the kitchen, tapping the bell plays a gentle, resonant Web Audio chime on active household devices and drops a temporary status `<Tag>` ("Fresh coffee in the kitchen!").
- **Gratitude Badges & Recognition**:
  - Roommates can attach lightweight gratitude `<Tag>` reactions (`Thank you`, `Chef's kiss`, `Hero`) onto someone's completed dinner or deep cleaning card.
- **Communal Habit & Milestone Counter**:
  - A clean collective milestone tracker counting shared household streaks without punitive pressure (e.g. "30 Days of Zero Food Waste", "100 Home-Cooked Meals Shared", "50 Dishwasher Cycles Emptied on Time").
- **The Daily Kitchen Table Prompt**:
  - A single-line strip with a low-friction, playful daily prompt (e.g. "Song of the morning?", "What's the best thing you ate this week?", "One-sentence house haiku").

---

## 7. Implementation Prioritization & Roadmap Phasing

| Feature Phase | Name | Target Capabilities | Status |
| :--- | :--- | :--- | :--- |
| **Phase 0** | **Architectural Hardening, Daemon Hosting & Carbon v11 Overhaul** | Data-integrity cascades, last-admin guard, unique cycle steps, `GET /members` & `duty_instances_count`, `sw.js` push + server-side timer sweeper, `UnitOfWork`, WS ticket auth, unified audio, non-root Podman/Docker + Tailscale daemon stack, IBM Carbon v11 (`g10`/`g100`) overhaul, and test architecture. | **Completed (Iterations 1–9 + `container-daemon-tailscale-hosting` + `carbon-design-system-overhaul`, archived)** |
| **Phase 1** | **Custom Appliance Engine** | Linear cycle step builder (2–5 slots), canonical state tags, timer duration picker with mandatory human confirmation, cycle abort, edit safeguards, and appliance deletion. | **Completed (`custom-appliance-engine` + `carbon-design-system-overhaul`, archived)** |
| **Phase 2** | **Culinary & Smart Pantry Engine** | Pantry inventory, 1-tap `Running low` / `Out of stock` tags, dinner duty recipe suggestions, local store API price estimation. | **Deferred Exploration (Spec in Section 5; must follow Carbon v11 in `DESIGN.md`)** |
| **Phase 3** | **The Digital Kitchen Bench** | Ambient multiplayer co-presence, communal notes/gestures, kettle bell, gratitude badges, milestone tracker. | **Deferred Exploration (Spec in Section 6; must follow Carbon v11 in `DESIGN.md`)** |
| **Phase 4** | **Chore Bounties & Proof** | Subtasks, optional photo proof, karma ledger, adaptive travel rebalancing. | **Deferred Exploration (Spec in Section 3; must follow Carbon v11 in `DESIGN.md`)** |
| **Phase 5** | **Ambient Hardware & E-Ink IoT** | Home Assistant MQTT bridge, ESP32 e-ink fridge display firmware, smart plug auto-sensing. | **Explicitly Deferred Indefinitely (Out of current scope per `INTENT.md`)** |

---
