# 🏰 Dvarholm — Medieval Living Realm

![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![PixiJS](https://img.shields.io/badge/PixiJS-v8-E91E63?style=for-the-badge&logo=pixijs&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-Tested-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)

> **A 2.5D isometric medieval village & realm builder** powered by **React 19**, **PixiJS v8**, and a deterministic TypeScript simulation engine — featuring animated villagers with BFS pathfinding, true seasonal progression, multi-level building evolution, active mini-loops, and hand-painted art assets.

---

## ✨ Key Features

- 🗺️ **2.5D Isometric Living Valley** — every building, farm plot, orchard, livestock pen, and decoration physically exists on the map with tight polygon hitboxes, drag-and-drop relocation, and live `zIndex` depth sorting.
- 🚶 **Animated Villagers & BFS Pathfinding** — villagers navigate around solid structures using BFS pathfinding, dynamically switch winter cloaks, and work directly beside trees, rocks, and crops.
- 🍂 **True Seasonal Progression** — spring, summer, autumn, and winter valley maps with seasonal mechanics (Hearth burn rate, crop growth speeds, and snow-covered building variants).
- 🏗️ **Real-Time Construction & Upgrades** — buildings, orchards, and livestock pens feature visible scaffolding timers and evolve across multiple visual tiers (*Lv.1 → Lv.2 → Lv.3*).
- ⚔️ **Active "While You Wait" Loops** — **Master's Forge**, **Royal Court & Tavern**, **Caravan Trading**, **Petitions**, **Wilds** (hunting & fishing), **Frontier Delves**, **Settler Arrivals**, and **World Map Expeditions** feed directly back into passive realm timers.
- 🛡️ **Heroes, Frontier Delves & Raid Defense** — recruit heroes, equip forged gear (rough → mythic quality), level up with XP, embark on timed World Map expeditions, and defend your estate against AI bandit raids.
- 🏹 **Army & Garrison** — train six soldier classes (footmen, pikemen, archers, crossbowmen, cavalry, siege) across five tiers, heal the wounded, and march them into battle.
- 👑 **15-Territory Conquest & Multi-City Realm** — conquer adjacent territories in timed 5–8h wars, clear ruins with villagers into fresh cities, switch between cities, transfer villagers, and share one Treasury.
- 🔥 **Defensive Big Wars & Siege Repairs** — after your first conquest, enemies launch warned sieges; defeats damage buildings that villagers must repair, all logged in a War Chronicle.
- 👥 **Settler Families** — welcome arriving families (with feasts or housing) to grow your realm's population toward your housing cap.
- 🔊 **Procedural Audio (SFX)** — lightweight Web Audio feedback for harvesting, building, upgrading, and UI interactions.
- 🧪 **Command-Based Engine & Unit Tests** — pure TypeScript simulation behind a serializable `WorldTransport` layer, tested with **Vitest**.

---

## 📁 Project Structure

```text
AgeGame/
├── DESIGN_BIBLE.md             # Core design laws & quality standards
├── PROJECT_STATE.md            # Milestone progress & development handoff guide
├── ART_BACKLOG.md              # Art production & asset tracking
├── public/assets/
│   ├── combat/                 # Delve fighters, raiders & bosses
│   ├── forge/                  # Master's Forge backdrop & props (anvil, bellows, hammer, quench barrel)
│   ├── hall/                   # Great Hall decor & wonders (cathedral, observatory)
│   ├── icons/                  # Hand-painted resource, recipe, tool & UI icons
│   ├── map/                    # Seasonal valley maps & frontier world map
│   ├── portraits/              # NPC portraits (blacksmith, cook, knight, merchant...)
│   ├── sprites/                # Isometric buildings, watchtower, crop plots, winter variants & villagers
│   ├── wilds/                  # Forest glade, river pier, hunters, wildlife & fish sprites
│   └── world/                  # World map biomes, expedition & battlefield scenes
├── scripts/                    # Sharp-based sprite cleaning, backlog processing & seasonal map generators
└── src/
    ├── engine/                 # Pure TS simulation, catalog, transport & BFS pathfinding
    │   ├── army.ts
    │   ├── conquest.ts
    │   ├── battleQuotes.ts
    │   ├── simulation.ts
    │   ├── simulation.test.ts
    │   ├── pathfinding.ts
    │   ├── pathfinding.test.ts
    │   ├── catalog.ts
    │   ├── transport.ts
    │   └── types.ts
    ├── audio/sfx.ts            # Procedural sound effects
    └── components/             # PixiJS IsometricEstate, BuildMenu, Army, Conquest, SiegeWar, Delves, WorldMap, Settler, Forge, Court, Wilds...
```

---

## 🚀 Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Start the development server
npm run dev

# 3. Run unit tests
npm test

# 4. Run full quality gate (standards check + tests + type-check)
npm run check

# 5. Build for production
npm run build
```

---

## 📜 Design Philosophy

See [DESIGN_BIBLE.md](./DESIGN_BIBLE.md) for the project's 9 core design laws covering world visibility, authentic medieval HUD craft, grounded physics, animations, seasonal progression, and command-based architecture.
