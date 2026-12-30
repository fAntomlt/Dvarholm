# Dvarholm — Permanent Design Bible & Quality Standards

> **MANDATORY RULE:** Every feature, UI panel, entity, and phase MUST pass all 8 laws below before being considered complete. Never repeat past shortcuts.

---

## Law 1 — "We Have To See EVERYTHING" (Zero Menu-Only Structures)
* Every building, farm plot, orchard, livestock pen, cottage, workshop, and decoration MUST physically exist on the 2.5D isometric valley map.
* Never hide buildable things (like Chicken Coops, Apiaries, Sheep Pastures, Orchards, Vineyards) as menu-only rows inside another building's popup.
* Every placed structure must be **visible, animated, clickable in-world, and movable**.

## Law 2 — Proper City-Builder Build Menu (Whiteout Survival / Mano ūkis / Forge of Empires)
* The Estate HUD MUST have a clear, dedicated **Build Menu** (carved-oak/parchment catalog grouped by **Settlement**, **Farming & Plots**, **Orchards & Livestock**, **Workshops**) where the player browses structures, sees costs & yields, and places them directly onto open green tiles inside their unlocked territory.
* Keep upgrades expand unlocked placable land (`9x9 → 11x11 → 15x15 → 19x19 → 23x23`), and the player must always have meaningful structures to build on that newly expanded land.

## Law 3 — Authentic Medieval Game HUD (Zero Pills, Zero Game Name, Real Icons, Minimal Text)
* Never display the game title/logo ("Dvarholm") inside the in-game HUD.
* Never use SaaS rounded pills (`border-radius: 99px` badges everywhere) or stale gray UI. Use carved oak, hammered brass, and warm parchment frames.
* Use **real hand-painted game icons** (not emojis or raw text labels) for resources and navigation; keep HUD text minimal with hover tooltips and clickable material breakdowns.

## Law 4 — Grounded Physics, Clean Hitboxes & Move-Mode Drag-and-Drop
* Every building, plot, pen, orchard, and natural node uses a tight custom `Polygon` `hitArea` so objects in front NEVER block clicks on objects behind them.
* Selection borders live in `selectionLayer` **above** entities (never clipped behind sprites).
* Relocation flow: **Click object → Click Move → Drag-and-drop (or click green tile)** — works identically for buildings, farm plots, orchards, and livestock pens.
* Villagers respect solid collisions (BFS pathfinding around buildings, plots, pens, and nodes), update live isometric `zIndex` every frame (walking behind roofs and in front of doors), and step right up close to trees/rocks/crops when working.

## Law 5 — Real Animation & Living World Juice
* Villagers must have **actual moving limbs & working animations** (legs, arms, torso lean, tools swinging — never just a static image bouncing).
* Livestock pens & orchards must visibly animate (pecking chickens, grazing sheep, buzzing bees, swaying trees/vines).
* Every player action (harvest, collect, build, upgrade, level-up, speedup, stoke hearth, gather) triggers immediate world VFX + SFX + floating feedback.

## Law 6 — True Seasonal & Multi-Level Visual Progression
* Seasons last real days and change **both mechanics** (Hearth burn rate, crop growth speed, seasonal favorites) **and visuals** (map atmosphere, trees/rocks, roof snow, villager winter cloaks — with bespoke hand-painted seasonal maps & snowed buildings dropped in as art quota allows, never ugly purple recolors).
* Upgrading buildings visibly evolves them across levels (simple Lv.1 → grander higher tiers).
* Crops visually progress through 4 growth stages based on `% time remaining` + overgrown/weedy neglect state.

## Law 7 — Active "While You Wait" Loops Feed Passive Timers
* Active loops (Master's Forge, Royal Court & Tavern with *Swords & Sandals* loot stakes, Frontier Delves, Wilds Hunting/Fishing, Great Hall & Companions) are never stamina-locked to zero and directly reward passive progression (shaving build timers, forging gear, earning gold/relics).
* The Royal Compendium logs silently without spamming notifications every 10 minutes.

## Law 8 — Shared World (SP + MP) Command Architecture
* Every state change flows through serializable `GameCommand`s in pure TypeScript (`src/engine/`) behind `WorldTransport`, with unit tests verifying offline simulation, economy, and pathfinding.

## Law 9 — Everything Takes Real Time to Build & Upgrade (Zero Instant Builds)
* Every structure — Buildings, Orchards, Livestock Pens, and their Upgrades — MUST have a real construction timer with visible scaffolding on the map and live progress in the queue. Nothing finishes instantly.

## Law 10 — Non-Modal Side Drawers & Visual Picture Cards (No Text Walls)
* Estate menus (Build Menu, Inspectors) MUST open as clean side drawers so the valley map remains 100% visible and interactive underneath.
* Every buildable item and blueprint MUST display a **visual picture/thumbnail + short title + icon costs** — never text-only cards or walls of paragraphs.

## Law 11 — Visually Distinct, Alive Mini-Games & Self-Renewing World
* Mini-games (like Master's Forge) must visually reflect the exact item being crafted (distinct shapes, animated hammer swings, interactive barrels/vats, sparks/steam) — never stale generic rectangles.
* Cleared natural resources (trees, rocks, berry bushes) must naturally regrow over time on open valley tiles so the world stays eternally alive.

## Law 12 — Living World Visitors, Gear Progression & Illustrated NPCs (Zero Spam Menus)
* World events (Court Petitions, Traveling Merchant Caravans) MUST arrive organically on the valley map (a physical NPC walking up to the Keep, a physical Caravan Wagon parking on the road for a timed stay) — never infinite spammable menu tabs.
* Mini-games (Fishing, Hunting, Dice, Kitchen) MUST feature an illustrated NPC host (Croupier, Cook, Fisher, Hunter), smooth real animations, minimal text with real icons, and progression gear/consumables (upgradeable Rod & Bait for Fishing; upgradeable Bow & Arrows for Hunting) with rarity-scaled difficulty & glow.

## Law 13 — Mandatory Post-Change Verification Gate (All Auditors Before Handover)
* After **every** feature, rework, or meaningful change — BEFORE presenting it to the user — the agent MUST:
  1. Compare the changes against **this Rulebook (`DESIGN_BIBLE.md` Laws 1–13)**, the **Master Game Design Plan (`game_design_plan.md`)**, and the **reference games** (*Whiteout Survival*, *Pet City*, *Mano ūkis*, *Forge of Empires*, *Shop Titans*, *Swords & Sandals*).
  2. Dispatch the changes to **ALL 4 active specialist agents** in parallel:
     - **Design Standards Auditor** (Rulebook Laws 1–14, `game_design_plan.md`, and reference games)
     - **Gameplay QA Auditor** (bugs, physics, rAF loops, timers, hitboxes, exploits, save migrations)
     - **Economy Balance Auditor** (passive/active rates, costs, anti-arbitrage, long-term pacing)
     - **User Wishes & Request Verifier** (verifies 100% of the user's explicit requests were granted)
  3. Patch every issue flagged by the auditors and re-run `npm.cmd test` + `npm.cmd run build` until 100% green.

## Law 14 — Visual-First, Minimal Text (Mobile & Web Game Standard)
* Dvarholm is an interactive visual game inspired by mobile & web games (*Whiteout Survival*, *Pet City*, *Mano ūkis*, *Forge of Empires*, *Shop Titans*, *Crusader Kings* event staging).
* **Drawings, icons, animated NPC portraits, and visual feedback ALWAYS take priority over text.**
* Never write prose sentences or text-heavy buttons in modals, events, shops, or mini-games. Communicate costs, rewards, chances, and upgrade perks using **real icons, illustrated art, animated portraits, and compact numbers/1–3 word labels**.
* NPC events (Petitioners, Caravans) MUST use a **split-stage layout**: one side showcasing the animated illustrated NPC & scene, the other side presenting clean icon-driven choices/items.

## Law 15 — Art Generation & Sprite Post-Processing Standards
* **Style & Perspective:** Warm hand-painted medieval storybook 2.5D isometric (2:1 angle, top-left sunlight) for map sprites, oil-painted storybook busts for Crusader-Kings NPC portraits, and true bespoke seasonal valley paintings (never hue-shifted fake variants).
* **Zero White Holes / Ground Blending:** Request pure `#FFFFFF` studio backgrounds with NO painted ground patch/slab (building/object silhouette only), then run every sprite through our post-processing pipeline and visually verify before wiring.
* **Seasonal Architectural Consistency (SUVIENODINK VISKA):** Every building level's Summer sprite is its canonical base model. Autumn/Winter variants MUST keep the **exact same architecture** with seasonal snow/frost/leaves added on top — never morphing into a different building shape.
* **Unified Cost & Accessibility Consistency:** Across EVERY menu, modal, shop, and mini-game (Build Menu, Forge, Kitchen, Caravan, Wilds), costs MUST reuse the same icon + red-when-missing styling so the player always sees *which* material is lacking instead of a silent disabled button.
* **Quota-Smart Batching & Real Animation:** Pack cohesive sprites/portraits into 2×2 sheets, preserve articulated villager/critter/walk/portrait breathing animations, and never regenerate already-clean assets.
